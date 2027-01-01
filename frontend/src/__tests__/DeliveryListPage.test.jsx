import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import DeliveryListPage from "../pages/DeliveryListPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// same shape as GET /deliveries/orders in backend/main.py
const orders = [
  { order_id: 5, status: "processing", created_at: "2026-12-01T10:00:00", delivered_at: null, total_price: "13400.00",
    customer_id: 3, customer_name: "Ayse Demir", address: "Kadikoy, Istanbul", completed: 0,
    items: [
      { product_id: 1, product_name: "Rega Planar 1", quantity: 1, total_price: "12500.00" },
      { product_id: 7, product_name: "Blue Train LP", quantity: 1, total_price: "900.00" },
    ] },
  { order_id: 6, status: "delivered", created_at: "2026-11-28T09:30:00", delivered_at: "2026-11-30T14:00:00", total_price: "1800.00",
    customer_id: 4, customer_name: "Mert Kaya", address: "Cankaya, Ankara", completed: 1,
    items: [{ product_id: 7, product_name: "Blue Train LP", quantity: 2, total_price: "1800.00" }] },
  { order_id: 8, status: "processing", created_at: "2026-12-03T16:20:00", delivered_at: null, total_price: "450.00",
    customer_id: 3, customer_name: "Ayse Demir", address: "Kadikoy, Istanbul", completed: 0,
    items: [{ product_id: 2, product_name: "Kind of Blue LP", quantity: 1, total_price: "450.00" }] },
];
const inTransit = orders.map((o) => ({ ...o, status: o.status === "processing" ? "in-transit" : o.status }));

function mockApi({ ordersBody = orders, status = 200, patch = { status: 200, body: {} } } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    if (options.method === "PATCH") {
      return { ok: patch.status < 400, status: patch.status, json: async () => patch.body };
    }
    return { ok: status < 400, status, json: async () => ordersBody };
  });
}

const renderPage = (path = "/product-manager/deliveries") => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={[path]}><DeliveryListPage /></MemoryRouter>
  </AuthContext.Provider>
);
const chip = (name) => screen.getByRole("button", { name: new RegExp(`^${name} \\d+$`) });

describe("DeliveryListPage", () => {
  it("shows the spinning record while loading", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    const { container } = renderPage();
    expect(container.querySelector(".vinyl")).not.toBeNull();
  });
  it("sends the token to GET /deliveries/orders", async () => {
    const spy = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const call = spy.mock.calls.find(([url]) => String(url).includes("/deliveries/orders"));
    expect(call[1].headers.Authorization).toBe("Bearer t0k");
  });
  it("shows every field of the delivery list from the API's field names", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("Rega Planar 1")).toBeTruthy();
    expect(screen.getByText("#5")).toBeTruthy();
    expect(screen.getAllByText("Ayse Demir").length).toBe(2);
    expect(screen.getAllByText("ID 3").length).toBe(2);
    expect(screen.getByText("Product ID 1")).toBeTruthy();
    expect(screen.getByText("× 2")).toBeTruthy();
    expect(screen.getByText("₺13,400")).toBeTruthy();
    expect(screen.getAllByText("Kadikoy, Istanbul").length).toBe(2);
  });
  it("shows each order once with all of its products", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBe(4);
    expect(rows[1].textContent).toContain("Rega Planar 1");
    expect(rows[1].textContent).toContain("Blue Train LP");
    expect(within(rows[1]).getAllByRole("listitem").length).toBe(2);
  });
  it("marks delivered orders as completed", async () => {
    mockApi();
    renderPage();
    await screen.findAllByText("Blue Train LP");
    const rows = screen.getAllByRole("row");
    expect(rows[1].textContent).toContain("Processing");
    expect(rows[2].textContent).toContain("Delivered");
    expect(rows[2].textContent).toContain("Yes");
  });

  it("offers only the next status on each row", async () => {
    mockApi();
    renderPage();
    await screen.findAllByText("Blue Train LP");
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByRole("button").textContent).toBe("Mark in transit");
    expect(within(rows[2]).queryByRole("button")).toBeNull();
  });
  it("sends PATCH /orders/{id}/status with the next status", async () => {
    const spy = mockApi();
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    await waitFor(() => expect(screen.getAllByText("In transit", { selector: ".tag" }).length).toBe(1));
    const call = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(call[0])).toContain("/orders/5/status");
    expect(JSON.parse(call[1].body)).toEqual({ status: "in-transit" });
    expect(call[1].headers.Authorization).toBe("Bearer t0k");
  });
  it("offers the next step after a successful change", async () => {
    mockApi();
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    await waitFor(() => expect(screen.getAllByText("Mark delivered").length).toBe(1));
    expect(screen.getAllByText("Mark in transit").length).toBe(1);
  });
  it("counts the orders still to deliver", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("2 to deliver · 3 total")).toBeTruthy();
  });
  it("shows a message when there are no deliveries", async () => {
    mockApi({ ordersBody: [] });
    renderPage();
    expect(await screen.findByText("No orders to deliver yet.")).toBeTruthy();
  });
  it("shows an error when the request fails", async () => {
    mockApi({ ordersBody: { detail: "boom" }, status: 500 });
    renderPage();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("changes to in transit without asking", async () => {
    mockApi();
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("asks before marking an order delivered", async () => {
    const spy = mockApi({ ordersBody: inTransit });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark delivered"))[0]);
    expect(screen.getByRole("dialog").textContent).toContain("Mark order #5 as delivered?");
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  });
  it("does nothing when the confirmation is cancelled", async () => {
    const spy = mockApi({ ordersBody: inTransit });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark delivered"))[0]);
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  });
  it("closes the confirmation with Escape", async () => {
    mockApi({ ordersBody: inTransit });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark delivered"))[0]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("marks the order delivered after confirming", async () => {
    const spy = mockApi({ ordersBody: inTransit });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark delivered"))[0]);
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Mark delivered"));
    await waitFor(() => expect(screen.getAllByText("Delivered", { selector: ".tag" }).length).toBe(2));
    const call = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(JSON.parse(call[1].body)).toEqual({ status: "delivered" });
  });
  it("shows the API error in red and keeps the old status", async () => {
    mockApi({ patch: { status: 400, body: { detail: "Transition is not possible" } } });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Order #5");
    expect(alert.textContent).toContain("already has a different status");
    expect(alert.className).toContain("delivery-error");
    expect(screen.getAllByText("Processing", { selector: ".tag" }).length).toBe(2);
  });
  it("shows a general message for server errors", async () => {
    mockApi({ patch: { status: 500, body: {} } });
    renderPage();
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't update the order status");
  });

  it("shows a filter for every status with counts", async () => {
    mockApi();
    renderPage();
    await screen.findAllByText("Blue Train LP");
    expect(chip("All").textContent).toBe("All 3");
    expect(chip("Processing").textContent).toBe("Processing 2");
    expect(chip("In transit").textContent).toBe("In transit 0");
    expect(chip("Delivered").textContent).toBe("Delivered 1");
    expect(chip("All").getAttribute("aria-pressed")).toBe("true");
  });
  it("shows only the rows with the chosen status", async () => {
    mockApi();
    renderPage();
    await screen.findAllByText("Blue Train LP");
    fireEvent.click(chip("Delivered"));
    expect(screen.getAllByRole("row").length).toBe(2);
    expect(screen.getByText("#6")).toBeTruthy();
    expect(screen.queryByText("#5")).toBeNull();
    expect(chip("Delivered").getAttribute("aria-pressed")).toBe("true");
  });
  it("reads the filter from the URL", async () => {
    mockApi();
    renderPage("/product-manager/deliveries?status=processing");
    await screen.findAllByText("Rega Planar 1");
    expect(screen.getAllByRole("row").length).toBe(3);
    expect(screen.queryByText("#6")).toBeNull();
  });
  it("ignores an unknown filter in the URL", async () => {
    mockApi();
    renderPage("/product-manager/deliveries?status=lost");
    await screen.findAllByText("Rega Planar 1");
    expect(screen.getAllByRole("row").length).toBe(4);
  });
  it("shows an empty state when nothing matches and can go back to all", async () => {
    mockApi();
    renderPage();
    await screen.findAllByText("Blue Train LP");
    fireEvent.click(chip("In transit"));
    expect(screen.getByText("No in transit orders right now.")).toBeTruthy();
    fireEvent.click(screen.getByText("Show all deliveries"));
    expect(screen.getAllByRole("row").length).toBe(4);
  });
  it("moves a row to its new filter after a status change", async () => {
    mockApi();
    renderPage("/product-manager/deliveries?status=processing");
    fireEvent.click((await screen.findAllByText("Mark in transit"))[0]);
    await waitFor(() => expect(screen.getAllByRole("row").length).toBe(2));
    expect(screen.queryByText("#5")).toBeNull();
    expect(chip("In transit").textContent).toBe("In transit 1");
  });
});

// GET /deliveries: one row per delivery, with its own id (the grouped list has none)
const deliveryRows = [
  { id: 11, order_id: 5, user_id: 3, product_id: 1, quantity: 1, total_price: "12500.00", address: "Kadikoy, Istanbul", completed: 0, status: "processing" },
  { id: 12, order_id: 5, user_id: 3, product_id: 7, quantity: 1, total_price: "900.00", address: "Kadikoy, Istanbul", completed: 0, status: "processing" },
  { id: 14, order_id: 6, user_id: 4, product_id: 7, quantity: 2, total_price: "1800.00", address: "Cankaya, Ankara", completed: 1, status: "delivered" },
  { id: 19, order_id: 8, user_id: 3, product_id: 2, quantity: 1, total_price: "450.00", address: "Kadikoy, Istanbul", completed: 0, status: "processing" },
];

function mockBoth({ rowsStatus = 200 } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url).endsWith("/deliveries")) {
      return { ok: rowsStatus < 400, status: rowsStatus, json: async () => (rowsStatus < 400 ? deliveryRows : { detail: "boom" }) };
    }
    return { ok: true, status: 200, json: async () => orders };
  });
}
const productLine = (row, name) => within(row).getByText(name).closest("li");

describe("DeliveryListPage delivery IDs", () => {
  it("shows the delivery ID of every product, taken from GET /deliveries", async () => {
    const spy = mockBoth();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const call = spy.mock.calls.find(([url]) => String(url).endsWith("/deliveries"));
    expect(call[1].headers.Authorization).toBe("Bearer t0k");
    const order5 = screen.getByText("#5").closest("tr");
    expect(within(productLine(order5, "Rega Planar 1")).getByText("Delivery ID 11")).toBeTruthy();
    expect(within(productLine(order5, "Blue Train LP")).getByText("Delivery ID 12")).toBeTruthy();
    const order6 = screen.getByText("#6").closest("tr");
    expect(within(order6).getByText("Delivery ID 14")).toBeTruthy();
  });

  it("shows each product's price when an order has several products", async () => {
    mockBoth();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const order5 = screen.getByText("#5").closest("tr");
    expect(productLine(order5, "Rega Planar 1").textContent).toContain("· ₺12,500");
    expect(productLine(order5, "Blue Train LP").textContent).toContain("· ₺900");
  });

  it("still shows the list when GET /deliveries fails", async () => {
    mockBoth({ rowsStatus: 500 });
    renderPage();
    expect(await screen.findByText("Rega Planar 1")).toBeTruthy();
    expect(screen.queryByText(/Delivery ID/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
