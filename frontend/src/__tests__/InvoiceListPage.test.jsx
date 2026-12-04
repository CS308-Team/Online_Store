import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ManagerLayout from "../components/ManagerLayout";
import InvoiceListPage from "../pages/InvoiceListPage";
import { isMissingEndpoint } from "../utils/apiErrors";
import { ApiError } from "../api/client";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const invoices = [
  { order_id: 12, customer_name: "Egemen Eser", created_at: "2026-12-03T10:15:00", total_price: "1250.50" },
  { order_id: 9, customer_name: "Nehir Kazanci", created_at: "2026-11-28T18:40:00", total_price: 249.99 },
];

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true, logout: () => {} }}>
    <MemoryRouter initialEntries={["/product-manager/invoices"]}>
      <Routes>
        <Route element={<ManagerLayout />}>
          <Route path="/product-manager/invoices" element={<InvoiceListPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);

describe("isMissingEndpoint", () => {
  it("treats 405, 501 and FastAPI's plain 404 as a missing endpoint", () => {
    expect(isMissingEndpoint(new ApiError(405, "Method Not Allowed"))).toBe(true);
    expect(isMissingEndpoint(new ApiError(501, null))).toBe(true);
    expect(isMissingEndpoint(new ApiError(404, "Not Found"))).toBe(true);
  });
  it("keeps real not found answers and other errors apart", () => {
    expect(isMissingEndpoint(new ApiError(404, "Category not found"))).toBe(false);
    expect(isMissingEndpoint(new ApiError(500, null))).toBe(false);
    expect(isMissingEndpoint(null)).toBe(false);
  });
});

describe("InvoiceListPage", () => {
  it("lists every invoice with order no, customer, date and total", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, invoices));
    renderPage();

    expect(await screen.findByText("#12")).toBeTruthy();
    const [, first, second] = screen.getAllByRole("row");
    expect(within(first).getByText("Egemen Eser")).toBeTruthy();
    expect(within(first).getByText("3 Dec 2026")).toBeTruthy();
    expect(within(first).getByText("₺1,250.50")).toBeTruthy();
    expect(within(second).getByText("#9")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 invoices");

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("/api/invoices");
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("is linked from the manager sidebar", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, invoices));
    renderPage();
    await screen.findByText("#12");
    const link = screen.getByRole("link", { name: "Invoices" });
    expect(link.getAttribute("href")).toBe("/product-manager/invoices");
    expect(link.getAttribute("aria-current")).toBe("page");
  });

  it("says when there are no invoices", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, []));
    renderPage();
    expect(await screen.findByText("There are no orders yet.")).toBeTruthy();
  });

  it("explains when the backend has no invoice list yet", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(404, { detail: "Not Found" }));
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toContain("not available yet");
  });

  it("lets the manager try again after an error", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(500, null))
      .mockResolvedValueOnce(json(200, invoices));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("#12")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
