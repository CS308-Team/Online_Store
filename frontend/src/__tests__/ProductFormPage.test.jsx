import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthContext } from "../auth/context";
import ProductFormPage from "../pages/ProductFormPage";
import ProductStockPage from "../pages/ProductStockPage";
import { fromProduct, productSaveErrorMessage, toProductPayload } from "../utils/productForm";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const categories = [{ id: 1, name: "Vinyl" }, { id: 2, name: "Turntables" }];
const rega = {
  id: 5, name: "Rega Planar 1", model: "P1", serial_number: "RG-001", description: "Belt-drive turntable",
  quantity_in_stock: 12, price: "12500.00", warranty_status: "2 years", distributor: "Rega UK", category_id: 2, cost: "6250.00",
};

// replies: { "POST /products": response, "PUT /products/5": response }
function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return replies[key];
    if (key === "GET /categories") return json(200, categories);
    if (key === "GET /products/5") return json(200, rega);
    if (key === "GET /products") return json(200, [{ ...rega, category: "Turntables" }]);
    return json(404, { detail: "Not Found" });
  });
}
const bodyOf = (fetchMock, method) => JSON.parse(fetchMock.mock.calls.find(([, o]) => o?.method === method)[1].body);

const renderAt = (path) => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-manager/products" element={<ProductStockPage />} />
        <Route path="/product-manager/products/new" element={<ProductFormPage />} />
        <Route path="/product-manager/products/:id/edit" element={<ProductFormPage />} />
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillAll() {
  type("Name", "Blue Train LP");
  type("Model", "BN-1577");
  type("Serial number", "BN-1577-01");
  type("Description", "John Coltrane, Blue Note 1957");
  type("Category", "1");
  type("Stock", "4");
  type("Warranty status", "No warranty");
  type("Distributor", "Blue Note");
}

describe("product form helpers", () => {
  it("turns a product into form values and back", () => {
    const values = fromProduct(rega);
    expect(values).toMatchObject({ serialNumber: "RG-001", stock: "12", categoryId: "2", cost: "6250.00" });
    expect(toProductPayload(values)).toEqual({
      name: "Rega Planar 1", model: "P1", serial_number: "RG-001", description: "Belt-drive turntable",
      quantity_in_stock: 12, warranty_status: "2 years", distributor: "Rega UK", category_id: 2, cost: 6250,
    });
  });
  it("never sends a price, because the sales manager sets it (SHOP-255)", () => {
    expect(toProductPayload(fromProduct(rega))).not.toHaveProperty("price");
  });
  it("sends no cost when it is left empty, so the backend uses 50% of the first price", () => {
    expect(toProductPayload({ ...fromProduct(rega), cost: "  " }).cost).toBeNull();
  });
  it("explains save problems", () => {
    expect(productSaveErrorMessage(new ApiError(405, "Method Not Allowed"), false)).toContain("Adding products is not available yet");
    expect(productSaveErrorMessage(new ApiError(405, "Method Not Allowed"), true)).toContain("Editing products is not available yet");
    expect(productSaveErrorMessage(new ApiError(409, "Serial number exists"), false)).toContain("serial number");
  });
});

describe("ProductFormPage", () => {
  it("has every requirement 9 field plus cost, but no price", async () => {
    mockApi();
    renderAt("/product-manager/products/new");
    await screen.findByRole("heading", { name: "New product" });
    for (const label of ["Name", "Model", "Serial number", "Description", "Stock",
      "Warranty status", "Distributor", "Category", "Cost (₺)"]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.queryByLabelText("Price (₺)")).toBeNull();
    expect(screen.getByText("The price is set by the sales manager.")).toBeTruthy();
    expect(screen.getByText("Defaults to 50% of the first price set by the sales manager.")).toBeTruthy();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a category", "Vinyl", "Turntables"]);
  });

  it("adds a product and goes back to the list with a message", async () => {
    const fetchMock = mockApi({ "POST /products": json(201, { id: 6, name: "Blue Train LP" }) });
    renderAt("/product-manager/products/new");
    await screen.findByRole("heading", { name: "New product" });
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));

    expect(await screen.findByText("“Blue Train LP” was added.")).toBeTruthy();
    expect(bodyOf(fetchMock, "POST")).toEqual({
      name: "Blue Train LP", model: "BN-1577", serial_number: "BN-1577-01", description: "John Coltrane, Blue Note 1957",
      quantity_in_stock: 4, warranty_status: "No warranty", distributor: "Blue Note", category_id: 1, cost: null,
    });
    expect(fetchMock.mock.calls.find(([, o]) => o?.method === "POST")[1].headers.Authorization).toBe("Bearer t0k");
  });

  it("fills the form when editing and saves with PUT", async () => {
    const fetchMock = mockApi({ "PUT /products/5": json(200, { ...rega, quantity_in_stock: 7 }) });
    renderAt("/product-manager/products/5/edit");
    await screen.findByRole("heading", { name: "Edit product" });
    await waitFor(() => expect(screen.getByLabelText("Name").value).toBe("Rega Planar 1"));
    expect(screen.getByLabelText("Category").value).toBe("2");
    expect(screen.getByLabelText("Cost (₺)").value).toBe("6250.00");

    type("Stock", "7");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("“Rega Planar 1” was saved.")).toBeTruthy();
    const body = bodyOf(fetchMock, "PUT");
    expect(body).toMatchObject({ quantity_in_stock: 7, serial_number: "RG-001", cost: 6250 });
    expect(body).not.toHaveProperty("price");
  });

  it("loads the product with the manager's token so the saved cost is kept", async () => {
    const fetchMock = mockApi();
    renderAt("/product-manager/products/5/edit");
    await waitFor(() => expect(screen.getByLabelText("Cost (₺)").value).toBe("6250.00"));
    const [, options] = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/products/5"));
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("stays on the form and explains when saving is not possible yet", async () => {
    mockApi({ "POST /products": json(405, { detail: "Method Not Allowed" }) });
    renderAt("/product-manager/products/new");
    await screen.findByRole("heading", { name: "New product" });
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Adding products is not available yet");
    expect(screen.getByLabelText("Name").value).toBe("Blue Train LP");
  });

  it("says when the product to edit does not exist", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/categories") ? json(200, categories) : json(404, { detail: "Product not found" }));
    renderAt("/product-manager/products/99/edit");
    expect((await screen.findByRole("alert")).textContent).toContain("This product could not be found.");
  });

  it("is reached from the product list", async () => {
    mockApi();
    renderAt("/product-manager/products");
    await screen.findByText("Rega Planar 1");
    expect(screen.getByRole("link", { name: "Add product" }).getAttribute("href")).toBe("/product-manager/products/new");
    expect(screen.getByRole("link", { name: "Edit Rega Planar 1" }).getAttribute("href")).toBe("/product-manager/products/5/edit");
  });
});
