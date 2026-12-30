import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import RefundRequestsPage from "../pages/RefundRequestsPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const refunds = [
  { id: 1, order_id: 5, customer_name: "Ayse Demir", product_name: "Rega Planar 1", quantity: 1, refund_amount: "12500.00", status: "requested", created_at: "2026-12-10T10:00:00" },
  { id: 2, order_id: 6, customer_name: "Mert Kaya", product_name: "Blue Train", quantity: 2, refund_amount: "1800.00", status: "requested", created_at: "2026-12-11T12:00:00" },
];

function mock({ list = refunds, patchStatus = 200 } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    if (options?.method === "PATCH") return json(patchStatus, { refund_id: 1, status: "approved" });
    return json(200, list);
  });
}

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Sales Manager" }, isLoggedIn: true, logout: () => {} }}>
    <MemoryRouter initialEntries={["/sales/refunds"]}>
      <Routes><Route path="/sales/refunds" element={<RefundRequestsPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);

const row = (orderNo) => screen.getByText(`#${orderNo}`).closest("tr");

describe("RefundRequestsPage (SHOP-323)", () => {
  it("asks GET /refunds for the pending requests with the login token", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("Rega Planar 1");
    const [url, options] = spy.mock.calls[0];
    expect(String(url)).toBe("/api/refunds?status=requested");
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("lists each request with order, customer, product, qty and amount", async () => {
    mock();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(within(row(5)).getByText("Ayse Demir")).toBeTruthy();
    expect(within(row(5)).getByText("₺12,500")).toBeTruthy();
    expect(screen.getByText("2 pending")).toBeTruthy();
  });

  it("approves after the dialog is confirmed and drops the request", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.click(within(row(5)).getByRole("button", { name: "Approve" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" }));

    await vi.waitFor(() => expect(screen.queryByText("Rega Planar 1")).toBeNull());
    const call = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(call[0])).toBe("/api/refunds/1/approve");
    expect(screen.getByText("1 pending")).toBeTruthy();
  });

  it("rejects after the dialog is confirmed", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("Blue Train");
    fireEvent.click(within(row(6)).getByRole("button", { name: "Reject" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject refund" }));

    await vi.waitFor(() => expect(screen.queryByText("Blue Train")).toBeNull());
    expect(String(spy.mock.calls.find(([, o]) => o?.method === "PATCH")[0])).toBe("/api/refunds/2/reject");
  });

  it("does nothing when the dialog is dismissed", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.click(within(row(5)).getByRole("button", { name: "Approve" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
    expect(screen.getByText("Rega Planar 1")).toBeTruthy();
  });

  it("keeps the request and shows an error when the decision fails", async () => {
    mock({ patchStatus: 400 });
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.click(within(row(5)).getByRole("button", { name: "Approve" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" }));
    expect(await within(row(5)).findByText(/already been decided/)).toBeTruthy();
    expect(screen.getByText("Rega Planar 1")).toBeTruthy();
  });

  it("shows an empty state when nothing is pending", async () => {
    mock({ list: [] });
    renderPage();
    expect(await screen.findByText("No refund requests waiting.")).toBeTruthy();
  });
});
