import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductStockPage from "../pages/ProductStockPage";
import { stockLevel } from "../utils/stock";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", price: "12500.00", quantity_in_stock: 12, category: "Turntables" },
  { id: 7, name: "Blue Train LP", model: "BN-1577", price: "900.00", quantity_in_stock: 3, category: "Vinyl Records" },
  { id: 9, name: "Sony WH-1000XM5", model: "XM5", price: "11990.00", quantity_in_stock: 0, category: "Headphones" },
];

function mockApi({ patch = (body) => ({ status: 200, body: { product_id: 1, old_stock: 12, new_stock: body.stock } }), listStatus = 200 } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    if (options.method === "PATCH") {
      const res = patch(JSON.parse(options.body));
      return { ok: res.status < 400, status: res.status, json: async () => res.body };
    }
    return { ok: listStatus < 400, status: listStatus, json: async () => (listStatus < 400 ? products : {}) };
  });
}

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter><ProductStockPage /></MemoryRouter>
  </AuthContext.Provider>
);

const stockInput = (name) => screen.getByLabelText(`Stock for ${name}`);

describe("ProductStockPage", () => {
  it("shows the spinning record while loading", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    const { container } = renderPage();
    expect(container.querySelector(".vinyl")).not.toBeNull();
  });
  it("lists every product with its stock in an input", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("Rega Planar 1")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("3 products");
    expect(stockInput("Rega Planar 1").value).toBe("12");
    expect(stockInput("Sony WH-1000XM5").value).toBe("0");
  });
  it("shows Save only after the number changes", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(screen.queryByText("Save")).toBeNull();
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "20" } });
    expect(screen.getByText("Save")).toBeTruthy();
  });
  it("sends PATCH /products/{id}/stock with the token and shows Saved", async () => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "20" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Saved")).toBeTruthy();
    const call = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(call[0])).toContain("/products/1/stock");
    expect(JSON.parse(call[1].body)).toEqual({ stock: 20 });
    expect(call[1].headers.Authorization).toBe("Bearer t0k");
    expect(screen.queryByText("Save")).toBeNull();
  });
  it("saves with Enter", async () => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Blue Train LP"), { target: { value: "8" } });
    fireEvent.keyDown(stockInput("Blue Train LP"), { key: "Enter" });
    await screen.findByText("Saved");
    expect(spy.mock.calls.some(([u, o]) => o?.method === "PATCH" && String(u).includes("/products/7/stock"))).toBe(true);
  });
  it("puts the old value back with Escape", async () => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "99" } });
    fireEvent.keyDown(stockInput("Rega Planar 1"), { key: "Escape" });
    expect(stockInput("Rega Planar 1").value).toBe("12");
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  });
  it.each([["-1"], ["2.5"], [""]])("rejects %j without calling the API", async (bad) => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: bad } });
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("alert").textContent).toBe("Enter a whole number, 0 or more.");
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  });
  it("shows the API error and keeps the edited value", async () => {
    mockApi({ patch: () => ({ status: 500, body: {} }) });
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "20" } });
    fireEvent.click(screen.getByText("Save"));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't save. Please try again.");
    expect(stockInput("Rega Planar 1").value).toBe("20");
    expect(stockInput("Rega Planar 1").className).toContain("invalid");
  });
  it("shows an error state when the list can't load", async () => {
    mockApi({ listStatus: 500 });
    renderPage();
    expect(await screen.findByText("Try again")).toBeTruthy();
  });
  it("disables the input while saving", async () => {
    mockApi();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, o = {}) =>
      o.method === "PATCH" ? new Promise(() => {}) : { ok: true, status: 200, json: async () => products });
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "20" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(stockInput("Rega Planar 1").disabled).toBe(true));
    expect(screen.getByText("Saving…")).toBeTruthy();
  });

});

describe("stockLevel", () => {
  it.each([[0, "out"], [-1, "out"], [null, "out"], [1, "low"], [5, "low"], [6, "ok"], ["12", "ok"]])(
    "%j is %s", (n, level) => expect(stockLevel(n)).toBe(level));
});

describe("stock highlighting", () => {
  const rowOf = (name) => screen.getByText(name).closest("tr");

  it("highlights low and out of stock rows", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(rowOf("Rega Planar 1").className).toBe("");
    expect(rowOf("Blue Train LP").className).toBe("stock-row-low");
    expect(rowOf("Sony WH-1000XM5").className).toBe("stock-row-out");
  });
  it("labels each row with its stock level", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(rowOf("Rega Planar 1").textContent).toContain("In stock");
    expect(rowOf("Blue Train LP").textContent).toContain("Low stock");
    const outTag = screen.getByText("Out of stock", { selector: ".tag" });
    expect(outTag.className).toContain("tag-danger");
  });
  it("counts low and out of stock products", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(screen.getByRole("status").textContent).toBe("3 products · 1 low · 1 out of stock");
  });
  it("updates the highlight after the stock is saved", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.change(stockInput("Rega Planar 1"), { target: { value: "2" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(rowOf("Rega Planar 1").className).toBe("stock-row-low"));
    fireEvent.change(stockInput("Sony WH-1000XM5"), { target: { value: "40" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(rowOf("Sony WH-1000XM5").className).toBe(""));
    expect(document.querySelector(".section-head [role=status]").textContent).toBe("3 products · 2 low · 0 out of stock");
  });
});
