import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductFormPage from "../pages/ProductFormPage";
import { EMPTY_PRODUCT, mapProductServerErrors, validateProduct } from "../utils/productForm";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const valid = {
  name: "Blue Train LP", model: "BN-1577", serialNumber: "BN-1577-01", description: "John Coltrane",
  stock: "4", price: "900", warrantyStatus: "No warranty", distributor: "Blue Note", categoryId: "1", cost: "",
};
const errorsFor = (changes) => validateProduct({ ...valid, ...changes });

describe("validateProduct", () => {
  it("accepts a complete product", () => {
    expect(validateProduct(valid)).toEqual({});
  });
  it("needs every field except cost", () => {
    expect(Object.keys(validateProduct(EMPTY_PRODUCT)).sort()).toEqual(
      ["categoryId", "description", "distributor", "model", "name", "price", "serialNumber", "stock", "warrantyStatus"]);
    expect(errorsFor({ name: "   " }).name).toBe("Enter the name.");
    expect(errorsFor({ categoryId: "" }).categoryId).toBe("Choose a category.");
  });
  it("needs a price above 0 with at most two decimals", () => {
    expect(errorsFor({ price: "0" }).price).toBe("Price must be more than 0.");
    expect(errorsFor({ price: "-5" }).price).toBe("Enter a price like 249.99.");
    expect(errorsFor({ price: "9.999" }).price).toBe("Enter a price like 249.99.");
    expect(errorsFor({ price: "0.50" }).price).toBeUndefined();
  });
  it("needs a whole stock of 0 or more", () => {
    expect(errorsFor({ stock: "0" }).stock).toBeUndefined();
    expect(errorsFor({ stock: "-1" }).stock).toBe("Stock must be a whole number, 0 or more.");
    expect(errorsFor({ stock: "2.5" }).stock).toBe("Stock must be a whole number, 0 or more.");
  });
  it("accepts an empty cost but not a wrong one", () => {
    expect(errorsFor({ cost: "" }).cost).toBeUndefined();
    expect(errorsFor({ cost: "450.25" }).cost).toBeUndefined();
    expect(errorsFor({ cost: "abc" }).cost).toBe("Enter a cost like 125.50, or leave it empty.");
  });
  it("keeps to the column lengths", () => {
    expect(errorsFor({ name: "x".repeat(201) }).name).toBe("Can be at most 200 characters.");
    expect(errorsFor({ serialNumber: "x".repeat(101) }).serialNumber).toBe("Can be at most 100 characters.");
  });
});

describe("mapProductServerErrors", () => {
  it("puts FastAPI's messages on the matching fields", () => {
    expect(mapProductServerErrors([
      { loc: ["body", "price"], msg: "Input should be greater than 0" },
      { loc: ["body", "quantity_in_stock"], msg: "Input should be greater than or equal to 0" },
      { loc: ["body", "serial_number"], msg: "Field required" },
      { loc: ["body", "unknown"], msg: "ignored" },
    ])).toEqual({
      price: "Input should be greater than 0",
      stock: "Input should be greater than or equal to 0",
      serialNumber: "Field required",
    });
    expect(mapProductServerErrors("not a list")).toEqual({});
  });
});

// ---- On the page ----

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
function mockApi(postReply = json(201, { id: 6, name: "Blue Train LP" })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    if (options.method === "POST") return postReply;
    if (String(url).endsWith("/categories")) return json(200, [{ id: 1, name: "Vinyl" }]);
    return json(200, []);
  });
}
const renderForm = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={["/product-manager/products/new"]}>
      <Routes>
        <Route path="/product-manager/products/new" element={<ProductFormPage />} />
        <Route path="/product-manager/products" element={<p>product list</p>} />
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const errorOf = (label) => document.getElementById(`${screen.getByLabelText(label).id}-error`)?.textContent;
const posts = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === "POST");

function fillValid() {
  type("Name", valid.name); type("Model", valid.model); type("Serial number", valid.serialNumber);
  type("Description", valid.description); type("Category", "1"); type("Price (₺)", valid.price);
  type("Stock", valid.stock); type("Warranty status", valid.warrantyStatus); type("Distributor", valid.distributor);
}

describe("ProductFormPage validation", () => {
  it("shows every problem and sends nothing", async () => {
    const fetchMock = mockApi();
    renderForm();
    await screen.findByRole("heading", { name: "New product" });
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));

    expect(screen.getByRole("alert").textContent).toBe("Some fields need attention.");
    expect(errorOf("Name")).toBe("Enter the name.");
    expect(errorOf("Price (₺)")).toBe("Enter the price.");
    expect(errorOf("Category")).toBe("Choose a category.");
    expect(document.activeElement.id).toBe("name");
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("checks a field when the manager leaves it and clears the error once fixed", async () => {
    mockApi();
    renderForm();
    await screen.findByRole("heading", { name: "New product" });
    type("Price (₺)", "0");
    fireEvent.blur(screen.getByLabelText("Price (₺)"));
    expect(errorOf("Price (₺)")).toBe("Price must be more than 0.");
    type("Price (₺)", "12");
    expect(errorOf("Price (₺)")).toBeUndefined();
  });

  it("shows the API's validation errors next to the fields", async () => {
    mockApi(json(422, { detail: [{ loc: ["body", "price"], msg: "Input should be less than 1000000" }] }));
    renderForm();
    await screen.findByRole("heading", { name: "New product" });
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Check the highlighted fields");
    expect(errorOf("Price (₺)")).toBe("Input should be less than 1000000");
  });

  it("marks the serial number when another product uses it", async () => {
    mockApi(json(409, { detail: "Serial number already exists" }));
    renderForm();
    await screen.findByRole("heading", { name: "New product" });
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    await screen.findByRole("alert");
    expect(errorOf("Serial number")).toBe("Another product already uses this serial number.");
  });

  it("sends a valid form", async () => {
    const fetchMock = mockApi();
    renderForm();
    await screen.findByRole("heading", { name: "New product" });
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    expect(await screen.findByText("product list")).toBeTruthy();
    expect(posts(fetchMock)).toHaveLength(1);
  });
});
