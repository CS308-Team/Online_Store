import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import OrderHistoryPage from "../pages/OrderHistoryPage";
import { returnableQuantity, returnDeadline } from "../utils/refunds";

// SHOP-318, SHOP-319: the customer returns a delivered product within 30 days (requirement 16)

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 19);

// same shape as GET /orders in backend/main.py
const recent = {
  order_id: 102, created_at: daysAgo(10), status: "delivered", total_price: "79.98",
  items: [
    { order_item_id: 202, product_id: 9, product_name: "Thriller", quantity: 2, unit_price: "39.99", refunds: [] },
    { order_item_id: 203, product_id: 4, product_name: "Abbey Road", quantity: 1, unit_price: "29.99",
      refunds: [{ id: 3, quantity: 1, refund_amount: "29.99", status: "requested", created_at: daysAgo(2), decided_at: null }] },
    { order_item_id: 204, product_id: 5, product_name: "Nevermind", quantity: 1, unit_price: "24.99",
      refunds: [{ id: 4, quantity: 1, refund_amount: "24.99", status: "rejected", created_at: daysAgo(3), decided_at: daysAgo(1) }] },
  ],
};
const old = {
  order_id: 101, created_at: daysAgo(45), status: "delivered", total_price: "34.99",
  items: [{ order_item_id: 201, product_id: 3, product_name: "Kind of Blue", quantity: 1, unit_price: "34.99", refunds: [] }],
};
const processing = {
  order_id: 103, created_at: daysAgo(1), status: "processing", total_price: "89.00",
  items: [{ order_item_id: 205, product_id: 32, product_name: "Ukulele", quantity: 1, unit_price: "89.00", refunds: [] }],
};

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

function renderPage({ orders = [recent, old, processing], post = json(201, { refund_id: 77, order_item_id: 202, quantity: 1, refund_amount: "39.99", status: "requested" }) } = {}) {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) =>
    options.method === "POST" ? post : json(200, orders));
  render(
    <AuthContext.Provider value={{ auth: { token: "cust0", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
      <MemoryRouter initialEntries={["/orders"]}>
        <Routes><Route path="/orders" element={<OrderHistoryPage />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
  return spy;
}
const card = (orderNo) => screen.getByRole("heading", { name: `Order #${orderNo}` }).closest("li");
const itemLine = (orderNo, product) => within(card(orderNo)).getByRole("link", { name: product }).closest("li");
const returnButton = (product) => screen.queryByRole("button", { name: `Return ${product}` });

describe("return helpers (SHOP-318)", () => {
  it("counts what can still be returned; a rejected request gives its items back", () => {
    expect(returnableQuantity(recent.items[0])).toBe(2);
    expect(returnableQuantity(recent.items[1])).toBe(0);
    expect(returnableQuantity(recent.items[2])).toBe(1);
    expect(returnableQuantity({ quantity: 3, refunds: [
      { quantity: 1, refund_amount: "1", status: "approved" },
      { quantity: 1, refund_amount: "1", status: "requested" },
    ] })).toBe(1);
  });

  it("ends the return period 30 days after the purchase", () => {
    expect(returnDeadline({ created_at: "2026-12-01T10:00:00" }).getTime())
      .toBe(Date.parse("2026-12-01T10:00:00") + 30 * DAY);
    expect(returnDeadline({ created_at: "soon" })).toBeNull();
  });
});

describe("Returning a product from the order history (SHOP-318, SHOP-319)", () => {
  it("shows Return only for delivered products bought in the last 30 days", async () => {
    renderPage();
    await screen.findByText("Order #102");
    expect(returnButton("Thriller")).not.toBeNull();
    expect(returnButton("Nevermind")).not.toBeNull(); // its earlier request was rejected
    expect(returnButton("Abbey Road")).toBeNull(); // already asked for
    expect(returnButton("Ukulele")).toBeNull(); // processing: not delivered yet
    expect(returnButton("Kind of Blue")).toBeNull(); // bought 45 days ago
    expect(within(itemLine(101, "Kind of Blue")).getByText("Return period ended")).toBeTruthy();
  });

  it("asks how many, shows the money that comes back and the last day", async () => {
    renderPage();
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Thriller"));
    const dialog = screen.getByRole("dialog", { name: "Return Thriller?" });
    expect(within(dialog).getByTestId("return-amount").textContent).toBe("₺39.99");
    const select = within(dialog).getByLabelText("How many?");
    expect([...select.options].map((o) => o.textContent)).toEqual(["1 of 2", "2 of 2"]);
    fireEvent.change(select, { target: { value: "2" } });
    expect(within(dialog).getByTestId("return-amount").textContent).toBe("₺79.98");
    expect(within(dialog).getByText(/You can return products from this order until/)).toBeTruthy();
  });

  it("has no quantity choice when only one can be returned", async () => {
    renderPage();
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Nevermind"));
    const dialog = screen.getByRole("dialog", { name: "Return Nevermind?" });
    expect(within(dialog).queryByLabelText("How many?")).toBeNull();
    expect(within(dialog).getByTestId("return-amount").textContent).toBe("₺24.99");
  });

  it("sends the request with the token and shows it as requested", async () => {
    const spy = renderPage();
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Thriller"));
    fireEvent.click(screen.getByRole("button", { name: "Request return" }));
    const refunds = await screen.findByRole("list", { name: "Refunds for Thriller" });
    expect(refunds.textContent).toContain("Refund requested");
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(url)).toBe("/api/orders/102/refunds");
    expect(JSON.parse(options.body)).toEqual({ order_item_id: 202, quantity: 1 });
    expect(options.headers.Authorization).toBe("Bearer cust0");
    expect(screen.queryByRole("dialog")).toBeNull();
    // one of the two is still returnable
    expect(returnButton("Thriller")).not.toBeNull();
  });

  it("hides Return once everything has been asked for", async () => {
    renderPage({ post: json(201, { refund_id: 78, order_item_id: 204, quantity: 1, refund_amount: "24.99", status: "requested" }) });
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Nevermind"));
    fireEvent.click(screen.getByRole("button", { name: "Request return" }));
    await waitFor(() => expect(returnButton("Nevermind")).toBeNull());
    expect(within(itemLine(102, "Nevermind")).getByText("Refund requested")).toBeTruthy();
  });

  it("shows the backend's refusal in plain words", async () => {
    renderPage({ post: json(400, { detail: "Refund window of 30 days has passed" }) });
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Thriller"));
    fireEvent.click(screen.getByRole("button", { name: "Request return" }));
    const alert = await within(itemLine(102, "Thriller")).findByRole("alert");
    expect(alert.textContent).toBe("The 30-day return period for this order has ended.");
    expect(within(itemLine(102, "Thriller")).queryByText("Refund requested")).toBeNull();
  });

  it("closes the form without a request when the customer cancels", async () => {
    const spy = renderPage();
    await screen.findByText("Order #102");
    fireEvent.click(returnButton("Thriller"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(spy.mock.calls.some(([, o]) => o?.method === "POST")).toBe(false);
  });
});

// Final demo step 1.4: the customer downloads the invoice PDF from the order history
describe("Invoice PDF in the order history", () => {
  it("downloads the order's invoice with the customer's login", async () => {
    URL.createObjectURL = vi.fn(() => "blob:invoice-102");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/invoice/pdf")
        ? { ok: true, status: 200, blob: async () => new Blob(["%PDF-1.4"], { type: "application/pdf" }) }
        : json(200, [recent, old]));
    render(
      <AuthContext.Provider value={{ auth: { token: "cust0", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
        <MemoryRouter initialEntries={["/orders"]}><Routes><Route path="/orders" element={<OrderHistoryPage />} /></Routes></MemoryRouter>
      </AuthContext.Provider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "Download invoice PDF for order #102" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const [url, options] = spy.mock.calls.find(([u]) => String(u).endsWith("/invoice/pdf"));
    expect(String(url)).toBe("/api/orders/102/invoice/pdf");
    expect(options.headers.Authorization).toBe("Bearer cust0");
    expect(click.mock.instances[0].download).toBe("invoice_102.pdf");
    expect(click.mock.instances[0].href).toBe("blob:invoice-102");
  });

  it("says when the invoice can't be found", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/invoice/pdf") ? json(404, { detail: "Invoice not found" }) : json(200, [recent]));
    render(
      <AuthContext.Provider value={{ auth: { token: "cust0", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
        <MemoryRouter initialEntries={["/orders"]}><Routes><Route path="/orders" element={<OrderHistoryPage />} /></Routes></MemoryRouter>
      </AuthContext.Provider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "Download invoice PDF for order #102" }));
    expect((await within(card(102)).findByRole("alert")).textContent).toBe("This invoice could not be found.");
  });
});
