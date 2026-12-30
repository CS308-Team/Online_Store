import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductStockPage from "../pages/ProductStockPage";
import { isActive } from "../utils/productStatus";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", price: "12500.00", quantity_in_stock: 12, category: "Turntables", is_active: true },
  { id: 7, name: "Blue Train LP", model: "BN-1577", price: "900.00", quantity_in_stock: 3, category: "Vinyl" },
  { id: 9, name: "Old Planar Lid", model: "PL-0", price: "300.00", quantity_in_stock: 8, category: "Turntables", is_active: false },
  { id: 11, name: "Kind of Blue LP", model: "CL-1355", price: null, quantity_in_stock: 5, category: "Vinyl", is_active: true },
];

function mockApi() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => products });
}

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter><ProductStockPage /></MemoryRouter>
  </AuthContext.Provider>
);

const rowOf = (name) => screen.getByText(name).closest("tr");
const search = (value) => fireEvent.change(screen.getByLabelText("Search products by name"), { target: { value } });

describe("isActive", () => {
  it("treats a missing is_active as active", () => {
    expect(isActive({})).toBe(true);
    expect(isActive({ is_active: true })).toBe(true);
    expect(isActive({ is_active: 1 })).toBe(true);
    expect(isActive({ is_active: false })).toBe(false);
    expect(isActive({ is_active: 0 })).toBe(false);
  });
});

describe("Product list for the product manager (SHOP-175)", () => {
  it("says a new product has no price yet instead of showing ₺0 (SHOP-255)", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Kind of Blue LP");
    expect(rowOf("Kind of Blue LP").textContent).toContain("No price yet");
    expect(rowOf("Kind of Blue LP").textContent).not.toContain("₺0");
  });

  it("asks for deactivated products too", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/products?include_inactive=true");
  });

  it("shows name, model, category, price, stock and active state", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent))
      .toEqual(["ID", "Product", "Category", "Price", "Stock", "Level", "Status", "Actions"]);
    const row = rowOf("Rega Planar 1");
    expect(row.textContent).toContain("P1");
    expect(row.textContent).toContain("Turntables");
    expect(row.textContent).toContain("₺12,500");
    expect(row.textContent).toContain("Active");
    expect(rowOf("Blue Train LP").textContent).toContain("Active");
  });

  it("marks deactivated products", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Old Planar Lid");
    expect(rowOf("Old Planar Lid").textContent).toContain("Inactive");
    expect(rowOf("Old Planar Lid").className).toContain("product-row-inactive");
  });

  it("searches by name without caring about case", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    search("PLANAR");
    expect(screen.getByText("Rega Planar 1")).toBeTruthy();
    expect(screen.getByText("Old Planar Lid")).toBeTruthy();
    expect(screen.queryByText("Blue Train LP")).toBeNull();
    expect(screen.getByText("Showing 2 of 4")).toBeTruthy();
  });

  it("does not match the model or category", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    search("BN-1577");
    expect(screen.getByText(/No product name contains/)).toBeTruthy();
  });

  it("clears the search from the empty result", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    search("zzz");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Blue Train LP")).toBeTruthy();
    expect(screen.getByLabelText("Search products by name").value).toBe("");
  });
});

describe("Product manager token (SHOP-160)", () => {
  it("sends the manager's token so inactive products and cost come back", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer t0k");
  });
});
