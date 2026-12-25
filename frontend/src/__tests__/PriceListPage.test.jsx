import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthContext } from "../auth/context";
import PriceListPage from "../pages/PriceListPage";
import RoleHomePage from "../pages/RoleHomePage";
import { isDiscounted, priceErrorMessage, validatePrice } from "../utils/price";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", category: "Turntables", price: "12500.00", original_price: null, discount_rate: "0.00" },
  { id: 2, name: "Blue Train LP", model: "BN-1577", category: "Vinyl", price: "720.00", original_price: "900.00", discount_rate: "20.00" },
  { id: 3, name: "Kind of Blue LP", model: "CL-1355", category: "Vinyl", price: null, original_price: null, discount_rate: "0.00" },
];

// replies: { "PATCH /products/3/price": response }
function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return typeof replies[key] === "function" ? replies[key](options) : replies[key];
    if (key === "GET /products") return json(200, products);
    return json(404, { detail: "Not Found" });
  });
}
const patchCalls = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === "PATCH");

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "s4les", role: "Sales Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={["/sales/prices"]}>
      <Routes><Route path="/sales/prices" element={<PriceListPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const rowOf = (name) => screen.getByText(name).closest("tr");
const priceInput = (name) => screen.getByLabelText(`Price for ${name}`);
const typePrice = (name, value) => fireEvent.change(priceInput(name), { target: { value } });

describe("validatePrice", () => {
  it("needs a price above 0 with at most two decimals", () => {
    expect(validatePrice("")).toBe("Enter a price.");
    expect(validatePrice("abc")).toBe("Enter a price like 249.99.");
    expect(validatePrice("-5")).toBe("Enter a price like 249.99.");
    expect(validatePrice("9.999")).toBe("Enter a price like 249.99.");
    expect(validatePrice("0")).toBe("Price must be more than 0.");
    expect(validatePrice("100000000")).toBe("Price is too high.");
    expect(validatePrice("0.50")).toBe("");
    expect(validatePrice(" 1250 ")).toBe("");
  });
});

describe("priceErrorMessage", () => {
  it("explains what went wrong", () => {
    expect(priceErrorMessage(new ApiError(404, "Product not found"))).toBe("This product no longer exists.");
    expect(priceErrorMessage(new ApiError(405, "Method Not Allowed"))).toContain("not available yet");
    expect(priceErrorMessage(new ApiError(403, "Forbidden"))).toContain("not allowed");
    expect(priceErrorMessage(new ApiError(422, [{ loc: ["body", "price"], msg: "Input should be greater than 0" }])))
      .toBe("Input should be greater than 0");
  });
});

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
    expect(priceInput("Kind of Blue LP").value).toBe("");
    expect(priceInput("Rega Planar 1").value).toBe("12500");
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

describe("Editing a price in place (SHOP-267)", () => {
  it("sets the first price of a new product with PATCH and the token", async () => {
    const fetchMock = mockApi({ "PATCH /products/3/price": json(200, { product_id: 3, old_price: null, new_price: "650.00" }) });
    renderPage();
    await screen.findByText("Kind of Blue LP");
    typePrice("Kind of Blue LP", "650");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved")).toBeTruthy();
    const [url, options] = patchCalls(fetchMock)[0];
    expect(String(url)).toBe("/api/products/3/price");
    expect(JSON.parse(options.body)).toEqual({ price: 650 });
    expect(options.headers.Authorization).toBe("Bearer s4les");
    expect(rowOf("Kind of Blue LP").textContent).not.toContain("No price yet");
  });

  it("keeps a product in view after it gets its price under the No price yet filter", async () => {
    mockApi({ "PATCH /products/3/price": json(200, { product_id: 3, old_price: null, new_price: "650.00" }) });
    renderPage();
    await screen.findByText("Kind of Blue LP");
    fireEvent.click(screen.getByRole("button", { name: /No price yet/ }));
    typePrice("Kind of Blue LP", "650");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.getByText("“Kind of Blue LP” now costs ₺650.")).toBeTruthy();
    expect(rowOf("Kind of Blue LP").textContent).toContain("On sale");
    fireEvent.click(screen.getByRole("button", { name: /No price yet/ }));
    expect(screen.queryByText("Kind of Blue LP")).toBeNull();
    expect(screen.queryByText(/now costs/)).toBeNull();
  });

  it("checks the price before sending it", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    typePrice("Rega Planar 1", "0");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Price must be more than 0.");
    expect(priceInput("Rega Planar 1").getAttribute("aria-invalid")).toBe("true");
    typePrice("Rega Planar 1", "12.345");
    fireEvent.keyDown(priceInput("Rega Planar 1"), { key: "Enter" });
    expect(screen.getByRole("alert").textContent).toBe("Enter a price like 249.99.");
    expect(patchCalls(fetchMock)).toHaveLength(0);
  });

  it("saves with Enter and puts the old price back with Escape", async () => {
    const fetchMock = mockApi({ "PATCH /products/1/price": json(200, { product_id: 1, new_price: "11900.00" }) });
    renderPage();
    await screen.findByText("Rega Planar 1");
    typePrice("Rega Planar 1", "999");
    fireEvent.keyDown(priceInput("Rega Planar 1"), { key: "Escape" });
    expect(priceInput("Rega Planar 1").value).toBe("12500");
    typePrice("Rega Planar 1", "11900");
    fireEvent.keyDown(priceInput("Rega Planar 1"), { key: "Enter" });
    await screen.findByText("Saved");
    expect(patchCalls(fetchMock)).toHaveLength(1);
  });

  it("warns that a new price ends the discount, then shows the product without it", async () => {
    mockApi({ "PATCH /products/2/price": json(200, { product_id: 2, new_price: "850.00" }) });
    renderPage();
    await screen.findByText("Blue Train LP");
    typePrice("Blue Train LP", "850");
    expect(rowOf("Blue Train LP").textContent).toContain("Saving a new price ends the discount.");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved");
    expect(rowOf("Blue Train LP").textContent).not.toContain("% off");
    expect(rowOf("Blue Train LP").textContent).toContain("On sale");
  });

  it("shows the backend's error next to the price", async () => {
    mockApi({ "PATCH /products/1/price": json(404, { detail: "Product not found" }) });
    renderPage();
    await screen.findByText("Rega Planar 1");
    typePrice("Rega Planar 1", "100");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("This product no longer exists."));
    expect(priceInput("Rega Planar 1").value).toBe("100");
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
