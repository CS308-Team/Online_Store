import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import SalesRevenuePage from "../pages/SalesRevenuePage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const report = {
  start_date: "2026-11-01", end_date: "2026-11-03",
  revenue: "13400.00", cost: "6700.00", profit: "6700.00",
  days: [
    { date: "2026-11-01", revenue: "5000.00", cost: "2500.00", profit: "2500.00" },
    { date: "2026-11-02", revenue: "0.00", cost: "0.00", profit: "0.00" },
    { date: "2026-11-03", revenue: "8400.00", cost: "4200.00", profit: "4200.00" },
  ],
};

const mock = (body = report, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(json(status, body));

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Sales Manager" }, isLoggedIn: true, logout: () => {} }}>
    <MemoryRouter initialEntries={["/sales/revenue"]}>
      <Routes><Route path="/sales/revenue" element={<SalesRevenuePage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);

describe("SalesRevenuePage (SHOP-284)", () => {
  it("asks GET /sales/revenue for a date range with the login token", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("₺13,400");
    const [url, options] = spy.mock.calls[0];
    expect(String(url)).toMatch(/^\/api\/sales\/revenue\?start_date=\d{4}-\d{2}-\d{2}&end_date=\d{4}-\d{2}-\d{2}$/);
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("shows revenue, cost and profit totals", async () => {
    mock();
    renderPage();
    await screen.findByText("₺13,400");
    // cost and profit are both ₺6,700 here
    expect(screen.getAllByText("₺6,700").length).toBe(2);
    expect(screen.getByText("Profit")).toBeTruthy();
    expect(screen.queryByText("Loss")).toBeNull();
  });

  it("shows a loss when the profit is negative", async () => {
    mock({ ...report, revenue: "1000.00", cost: "1500.00", profit: "-500.00" });
    renderPage();
    await screen.findByText("Loss");
    const loss = screen.getByText("Loss").closest(".stat");
    expect(loss.classList.contains("is-loss")).toBe(true);
    expect(screen.getByText("₺500")).toBeTruthy();
  });

  it("draws the chart with a revenue and a cost line", async () => {
    mock();
    renderPage();
    const chart = await screen.findByRole("img", { name: /Revenue and cost per day/ });
    expect(chart.querySelector(".chart-line-revenue")).not.toBeNull();
    expect(chart.querySelector(".chart-line-cost")).not.toBeNull();
  });

  it("explains a range that is too long on a 400", async () => {
    mock({ detail: "The date range can be at most 366 days" }, 400);
    renderPage();
    expect(await screen.findByText("Please choose a date range of at most a year.")).toBeTruthy();
  });

  it("says there are no sales when every day is empty", async () => {
    mock({ ...report, revenue: "0.00", cost: "0.00", profit: "0.00", days: [] });
    renderPage();
    expect(await screen.findByText("No sales in this range.")).toBeTruthy();
  });

  it("refetches with the new range when Apply is clicked", async () => {
    const spy = mock();
    renderPage();
    await screen.findByText("₺13,400");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-02-28" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await vi.waitFor(() => {
      expect(String(spy.mock.calls.at(-1)[0])).toBe("/api/sales/revenue?start_date=2026-02-01&end_date=2026-02-28");
    });
  });
});
