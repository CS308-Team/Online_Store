import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import OrderHistoryPage from "../pages/OrderHistoryPage";
import { refundedTotal, refundsOf } from "../utils/refunds";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

const deliveredOrder = {
  order_id: 31, created_at: "2026-12-01T10:00:00", status: "delivered", total_price: "3420.00",
  items: [
    { order_item_id: 70, product_id: 2, product_name: "Blue Train LP", quantity: 3, unit_price: "720.00",
      refunds: [
        { id: 4, quantity: 1, refund_amount: "720.00", status: "approved", created_at: "2026-12-05T09:00:00", decided_at: "2026-12-06T15:00:00" },
        { id: 9, quantity: 1, refund_amount: "720.00", status: "requested", created_at: "2026-12-20T11:00:00", decided_at: null },
      ] },
    { order_item_id: 71, product_id: 7, product_name: "Audio-Technica AT-LP60X", quantity: 1, unit_price: "1260.00",
      refunds: [
        { id: 5, quantity: 1, refund_amount: "1260.00", status: "rejected", created_at: "2026-12-05T09:30:00", decided_at: "2026-12-07T10:00:00" },
      ] },
  ],
};
const plainOrder = {
  order_id: 30, created_at: "2026-11-20T10:00:00", status: "delivered", total_price: "650.00",
  items: [{ product_id: 3, product_name: "Kind of Blue LP", quantity: 1, unit_price: "650.00" }],
};

function renderPage(orders) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, orders));
  return render(
    <AuthContext.Provider value={{ auth: { token: "cust0", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
      <MemoryRouter initialEntries={["/orders"]}>
        <Routes><Route path="/orders" element={<OrderHistoryPage />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}
const card = (orderNo) => screen.getByRole("heading", { name: `Order #${orderNo}` }).closest("li");
const refundList = (product) => screen.getByRole("list", { name: `Refunds for ${product}` });

describe("refund helpers (SHOP-327)", () => {
  it("lists an item's refunds oldest first and drops rows it cannot show", () => {
    const rows = refundsOf({ refunds: [
      { id: 2, quantity: 1, refund_amount: "10", status: "REQUESTED", created_at: "2026-12-02T00:00:00" },
      { id: 1, quantity: 1, refund_amount: "10", status: "approved", created_at: "2026-12-01T00:00:00" },
      { id: 3, quantity: 1, refund_amount: "10", status: "lost", created_at: "2026-12-03T00:00:00" },
      { id: 4, quantity: 0, refund_amount: "10", status: "approved", created_at: "2026-12-04T00:00:00" },
    ] });
    expect(rows.map((r) => [r.id, r.status])).toEqual([[1, "approved"], [2, "requested"]]);
    expect(refundsOf({})).toEqual([]);
    expect(refundsOf({ refunds: "none" })).toEqual([]);
  });

  it("adds up only the approved refunds of an order, to the cent", () => {
    expect(refundedTotal(deliveredOrder)).toBe(720);
    expect(refundedTotal({ items: [{ refunds: [
      { quantity: 1, refund_amount: "0.10", status: "approved" },
      { quantity: 1, refund_amount: "0.20", status: "approved" },
    ] }] })).toBe(0.3);
    expect(refundedTotal(plainOrder)).toBe(0);
  });
});

describe("Refunds in the order history (SHOP-327)", () => {
  it("shows an approved refund with the amount given back", async () => {
    renderPage([deliveredOrder]);
    await screen.findByText("Order #31");
    const line = within(refundList("Blue Train LP")).getAllByRole("listitem")[0];
    expect(line.textContent).toContain("Refunded");
    expect(line.textContent).toContain("₺720 back for 1 item");
    expect(line.textContent).toContain("6 Dec");
  });

  it("shows a refund that is still waiting for the sales manager", async () => {
    renderPage([deliveredOrder]);
    await screen.findByText("Order #31");
    const line = within(refundList("Blue Train LP")).getAllByRole("listitem")[1];
    expect(line.textContent).toContain("Refund requested");
    expect(line.textContent).toContain("1 item, ₺720 · waiting for the sales manager");
    expect(line.textContent).toContain("20 Dec");
  });

  it("shows a refund that was not approved", async () => {
    renderPage([deliveredOrder]);
    await screen.findByText("Order #31");
    const line = within(refundList("Audio-Technica AT-LP60X")).getByRole("listitem");
    expect(line.textContent).toContain("Refund not approved");
    expect(line.textContent).toContain("1 item, ₺1,260");
  });

  it("shows how much of the order has been refunded under the total", async () => {
    renderPage([deliveredOrder, plainOrder]);
    await screen.findByText("Order #31");
    expect(card(31).querySelector(".order-refunded").textContent).toBe("Refunded ₺720");
    expect(card(30).querySelector(".order-refunded")).toBeNull();
  });

  it("shows nothing extra for orders without refunds, or when the backend sends no refund list", async () => {
    renderPage([plainOrder]);
    await screen.findByText("Order #30");
    expect(screen.queryByRole("list", { name: /Refunds for/ })).toBeNull();
    expect(screen.queryByText(/Refund/)).toBeNull();
  });
});
