import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import RefundRequestsPage from "../pages/RefundRequestsPage";

// SHOP-350: more cases for the sales manager's refund approval page (SHOP-323):
// loading errors, failed decisions, the busy state and what each dialog says.

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const refunds = [
  { id: 1, order_id: 5, customer_name: "Ayse Demir", product_name: "Rega Planar 1", quantity: 1,
    refund_amount: "12500.00", status: "requested", created_at: "2026-12-10T10:00:00" },
  // bought during a 20% discount: the refund is the discounted price (requirement 16)
  { id: 2, order_id: 6, customer_name: "Mert Kaya", product_name: "Blue Train LP", quantity: 2,
    refund_amount: "1250.50", status: "requested", created_at: "2026-12-11T12:00:00" },
];

// replies: { "PATCH /refunds/1/approve": response or (() => Promise) }
function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return typeof replies[key] === "function" ? replies[key]() : replies[key];
    if (key === "GET /refunds") return json(200, refunds);
    return json(200, { status: "approved" });
  });
}
const patchCalls = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === "PATCH");

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "s4les", role: "Sales Manager" }, isLoggedIn: true, logout: () => {} }}>
    <MemoryRouter initialEntries={["/sales/refunds"]}>
      <Routes><Route path="/sales/refunds" element={<RefundRequestsPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const row = (orderNo) => screen.getByText(`#${orderNo}`).closest("tr");
const decide = (orderNo, button) => fireEvent.click(within(row(orderNo)).getByRole("button", { name: button }));
const confirm = (label) => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: label }));

describe("Loading the refund requests (SHOP-350)", () => {
  it("asks only for requests that are still waiting", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Ayse Demir");
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/refunds?status=requested");
  });

  it("shows the refund amount the customer paid, with cents", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Mert Kaya");
    expect(row(6).textContent).toContain("₺1,250.50");
    expect(row(5).textContent).toContain("₺12,500");
  });

  it("offers a retry when the list cannot be loaded, and loads again", async () => {
    let fail = true;
    mockApi({ "GET /refunds": () => (fail ? json(500, { detail: "boom" }) : json(200, refunds)) });
    renderPage();
    expect(await screen.findByText("Couldn't load the refund requests. Please try again.")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ayse Demir")).toBeTruthy();
  });

  it("explains when the server cannot be reached", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("Couldn't load the refund requests. Please try again.")).toBeNull();
  });
});

describe("Deciding on a refund (SHOP-350)", () => {
  it("says what approving does before doing it", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(5, "Approve");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Approve refund #1?")).toBeTruthy();
    expect(dialog.textContent).toContain("The product goes back to the store and the customer is refunded.");
  });

  it("says what rejecting does before doing it", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(6, "Reject");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Reject refund #2?")).toBeTruthy();
    expect(dialog.textContent).toContain("The customer is not refunded and the product stays sold.");
  });

  it("sends the reject with the sales manager's token and updates the count", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Mert Kaya");
    expect(screen.getByRole("status").textContent).toBe("2 pending");
    decide(6, "Reject");
    confirm("Reject refund");
    await waitFor(() => expect(screen.queryByText("Mert Kaya")).toBeNull());
    const [url, options] = patchCalls(fetchMock)[0];
    expect(String(url)).toBe("/api/refunds/2/reject");
    expect(options.headers.Authorization).toBe("Bearer s4les");
    expect(screen.getByRole("status").textContent).toBe("1 pending");
  });

  it("locks the row while saving so a refund cannot be sent twice", async () => {
    let finish;
    const fetchMock = mockApi({ "PATCH /refunds/1/approve": () => new Promise((resolve) => { finish = resolve; }) });
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(5, "Approve");
    confirm("Approve refund");
    const saving = within(row(5)).getByRole("button", { name: "Saving…" });
    expect(saving.disabled).toBe(true);
    expect(within(row(5)).getByRole("button", { name: "Reject" }).disabled).toBe(true);
    expect(within(row(6)).getByRole("button", { name: "Approve" }).disabled).toBe(false);
    fireEvent.click(saving);
    expect(patchCalls(fetchMock)).toHaveLength(1);
    finish(json(200, { status: "approved" }));
    await waitFor(() => expect(screen.queryByText("Ayse Demir")).toBeNull());
  });

  it("tells the sales manager when the request was already decided", async () => {
    mockApi({ "PATCH /refunds/1/approve": json(400, { detail: "Refund request is not pending" }) });
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(5, "Approve");
    confirm("Approve refund");
    expect((await within(row(5)).findByRole("alert")).textContent).toContain("already been decided");
  });

  it("tells the sales manager when the request no longer exists", async () => {
    mockApi({ "PATCH /refunds/2/reject": json(404, { detail: "Refund request not found" }) });
    renderPage();
    await screen.findByText("Mert Kaya");
    decide(6, "Reject");
    confirm("Reject refund");
    expect((await within(row(6)).findByRole("alert")).textContent).toBe("This request no longer exists.");
  });

  it("shows a failed decision only on its own row and clears it when the retry works", async () => {
    let fail = true;
    mockApi({ "PATCH /refunds/1/approve": () => (fail ? json(500, { detail: "boom" }) : json(200, { status: "approved" })) });
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(5, "Approve");
    confirm("Approve refund");
    expect((await within(row(5)).findByRole("alert")).textContent).toBe("Couldn't update the request. Please try again.");
    expect(within(row(6)).queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("2 pending");

    fail = false;
    decide(5, "Approve");
    confirm("Approve refund");
    await waitFor(() => expect(screen.queryByText("Ayse Demir")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the empty state after the last request is decided", async () => {
    mockApi({ "GET /refunds": json(200, [refunds[0]]) });
    renderPage();
    await screen.findByText("Ayse Demir");
    decide(5, "Approve");
    confirm("Approve refund");
    expect(await screen.findByText("No refund requests waiting.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("0 pending");
  });
});
