import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import SalesInvoicesPage from "../pages/SalesInvoicesPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const invoices = [
  { order_id: 12, customer_name: "Egemen Eser", created_at: "2026-12-03T10:15:00", total_price: "1250.50", status: "delivered" },
  { order_id: 9, customer_name: "Nehir Kazanci", created_at: "2026-11-28T18:40:00", total_price: 249.99, status: "processing" },
];

const mock = (body = invoices, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(json(status, body));

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Sales Manager" }, isLoggedIn: true, logout: () => {} }}>
    <MemoryRouter initialEntries={["/sales/invoices"]}>
      <Routes><Route path="/sales/invoices" element={<SalesInvoicesPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);

describe("SalesInvoicesPage (SHOP-280)", () => {
  it("asks GET /sales/invoices for a date range with the login token", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("#12");
    const [url, options] = spy.mock.calls[0];
    expect(String(url)).toMatch(/^\/api\/sales\/invoices\?start_date=\d{4}-\d{2}-\d{2}&end_date=\d{4}-\d{2}-\d{2}$/);
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("lists every invoice with order no, customer, date, total and status", async () => {
    mock();
    renderPage();
    await screen.findByText("#12");
    const row = screen.getByText("#12").closest("tr");
    expect(within(row).getByText("Egemen Eser")).toBeTruthy();
    expect(within(row).getByText("3 Dec 2026")).toBeTruthy();
    expect(within(row).getByText("₺1,250.50")).toBeTruthy();
    expect(within(row).getByText("Delivered", { selector: ".tag" })).toBeTruthy();
    expect(screen.getByText("2 invoices")).toBeTruthy();
  });

  it("refetches with the new range when Apply is clicked", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("#12");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await vi.waitFor(() => {
      const last = String(spy.mock.calls.at(-1)[0]);
      expect(last).toBe("/api/sales/invoices?start_date=2026-01-01&end_date=2026-06-30");
    });
  });

  it("refuses a start after the end without calling the API", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("#12");
    const callsBefore = spy.mock.calls.length;
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-06-30" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText("The start date must be on or before the end date.")).toBeTruthy();
    expect(spy.mock.calls.length).toBe(callsBefore);
  });

  it("shows a date-range message on a 400", async () => {
    mock({ detail: "start_date must not be after end_date" }, 400);
    renderPage();
    expect(await screen.findByText("Please choose a valid date range.")).toBeTruthy();
  });

  it("shows an empty state when there are no invoices in the range", async () => {
    mock([]);
    renderPage();
    expect(await screen.findByText("No orders in this date range.")).toBeTruthy();
  });

  it("offers Open and Download PDF buttons for each invoice (SHOP-281)", async () => {
    mock();
    renderPage();
    await screen.findByText("#12");
    const row = screen.getByText("#12").closest("tr");
    expect(within(row).getByRole("button", { name: "Open invoice #12 as PDF" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Download invoice #12 as PDF" })).toBeTruthy();
  });
});
