import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import PriceListPage from "../pages/PriceListPage";
import RoleHomePage from "../pages/RoleHomePage";
import { isDiscounted } from "../utils/price";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", category: "Turntables", price: "12500.00", original_price: null, discount_rate: "0.00" },
  { id: 2, name: "Blue Train LP", model: "BN-1577", category: "Vinyl", price: "720.00", original_price: "900.00", discount_rate: "20.00" },
  { id: 3, name: "Kind of Blue LP", model: "CL-1355", category: "Vinyl", price: null, original_price: null, discount_rate: "0.00" },
];

// replies: { "GET /products": response }
function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return typeof replies[key] === "function" ? replies[key](options) : replies[key];
    if (key === "GET /products") return json(200, products);
    return json(404, { detail: "Not Found" });
  });
}

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "s4les", role: "Sales Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={["/sales/prices"]}>
      <Routes><Route path="/sales/prices" element={<PriceListPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const rowOf = (name) => screen.getByText(name).closest("tr");

describe("isDiscounted", () => {
  it("is true only while the price is below the price from before the discount", () => {
    expect(isDiscounted(products[1])).toBe(true);
    expect(isDiscounted(products[0])).toBe(false);
    expect(isDiscounted(products[2])).toBe(false);
  });
});

describe("Price list for the sales manager (SHOP-266)", () => {
  it("loads the products with the sales manager's token so unpriced ones are included", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Kind of Blue LP");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer s4les");
  });

  it("lists products without a price first and marks them", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Kind of Blue LP");
    const names = [...document.querySelectorAll("tbody tr td:nth-child(2)")].map((td) => td.firstChild.textContent);
    expect(names).toEqual(["Kind of Blue LP", "Blue Train LP", "Rega Planar 1"]);
    expect(rowOf("Kind of Blue LP").textContent).toContain("No price yet");
    expect(rowOf("Rega Planar 1").textContent).toContain("₺12,500");
  });

  it("shows a running discount with the price from before it", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Blue Train LP");
    expect(rowOf("Blue Train LP").textContent).toContain("20% off · was ₺900");
  });

  it("filters by missing price, discount and name", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Kind of Blue LP");
    fireEvent.click(screen.getByRole("button", { name: /No price yet/ }));
    expect(screen.queryByText("Rega Planar 1")).toBeNull();
    expect(screen.getByText("Showing 1 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /On discount/ }));
    expect(screen.getByText("Blue Train LP")).toBeTruthy();
    expect(screen.queryByText("Kind of Blue LP")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /All/ }));
    fireEvent.change(screen.getByLabelText("Search products by name"), { target: { value: "rega" } });
    expect(screen.getByText("Rega Planar 1")).toBeTruthy();
    expect(screen.queryByText("Blue Train LP")).toBeNull();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(500, { detail: "boom" }));
    renderPage();
    expect(await screen.findByText("Couldn't load the products. Please try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
  });
});

describe("Sales dashboard links", () => {
  it("links to the pages that exist", () => {
    render(
      <AuthContext.Provider value={{ auth: { token: "s4les", role: "Sales Manager" }, isLoggedIn: true }}>
        <MemoryRouter>
          <RoleHomePage title="Sales dashboard" description="…" links={[{ to: "/sales/prices", label: "Prices" }]} />
        </MemoryRouter>
      </AuthContext.Provider>
    );
    expect(screen.getByRole("link", { name: "Prices" }).getAttribute("href")).toBe("/sales/prices");
  });
});
