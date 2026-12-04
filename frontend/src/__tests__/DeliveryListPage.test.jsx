import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import DeliveryListPage from "../pages/DeliveryListPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// same shape as GET /deliveries in backend/main.py
const deliveries = [
  { id: 11, order_id: 5, user_id: 3, product_id: 1, quantity: 1, total_price: "12500.00",
    address: "Kadikoy, Istanbul", completed: 0, status: "processing" },
  { id: 12, order_id: 6, user_id: 4, product_id: 7, quantity: 2, total_price: "1800.00",
    address: "Cankaya, Ankara", completed: 1, status: "delivered" },
];
const products = [{ id: 1, name: "Rega Planar 1" }, { id: 7, name: "Blue Train LP" }];

function mockApi({ deliveriesBody = deliveries, status = 200, productsFail = false } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url).includes("/products")) {
      return productsFail ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => products };
    }
    return { ok: status < 400, status, json: async () => deliveriesBody };
  });
}

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter><DeliveryListPage /></MemoryRouter>
  </AuthContext.Provider>
);

describe("DeliveryListPage", () => {
  it("shows the spinning record while loading", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    const { container } = renderPage();
    expect(container.querySelector(".vinyl")).not.toBeNull();
  });
  it("sends the token to GET /deliveries", async () => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const call = spy.mock.calls.find(([url]) => String(url).includes("/deliveries"));
    expect(call[1].headers.Authorization).toBe("Bearer t0k");
  });
  it("shows every field of the delivery list from the API's field names", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("Rega Planar 1")).toBeTruthy();
    expect(screen.getByText("#11")).toBeTruthy();
    expect(screen.getByText("#3")).toBeTruthy();
    expect(screen.getByText("ID 1")).toBeTruthy();
    expect(screen.getByText("₺12,500")).toBeTruthy();
    expect(screen.getByText("Kadikoy, Istanbul")).toBeTruthy();
  });
  it("still shows the list when product names can't be loaded", async () => {
    mockApi({ productsFail: true });
    renderPage();
    expect(await screen.findByText("Product #1")).toBeTruthy();
  });
  it("marks delivered orders as completed", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Blue Train LP");
    const rows = screen.getAllByRole("row");
    expect(rows[1].textContent).toContain("Processing");
    expect(rows[2].textContent).toContain("Delivered");
    expect(rows[2].textContent).toContain("Yes");
  });
  it("counts the orders still to deliver", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("1 to deliver · 2 total")).toBeTruthy();
  });
  it("shows a message when there are no deliveries", async () => {
    mockApi({ deliveriesBody: [] });
    renderPage();
    expect(await screen.findByText("No orders to deliver yet.")).toBeTruthy();
  });
  it("shows an error when the request fails", async () => {
    mockApi({ deliveriesBody: { detail: "boom" }, status: 500 });
    renderPage();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
