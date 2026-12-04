import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../api/client";
import { fetchInvoicePdf } from "../api/invoices";
import { AuthContext } from "../auth/context";
import InvoiceListPage from "../pages/InvoiceListPage";
import { invoiceFileName, invoicePdfErrorMessage } from "../utils/invoicePdf";

const invoices = [{ order_id: 12, customer_name: "Egemen Eser", created_at: "2026-12-03T10:15:00", total_price: 249.99 }];
const json = (status, body) => ({ ok: status < 400, status, json: async () => body, blob: async () => new Blob([]) });
const pdfReply = () => ({ ok: true, status: 200, blob: async () => new Blob(["%PDF-1.4"], { type: "application/pdf" }) });

let tab;
beforeEach(() => {
  tab = { location: { href: "" }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab);
  URL.createObjectURL = vi.fn(() => "blob:invoice-12");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function mockApi(pdf = pdfReply()) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).endsWith("/invoice/pdf") ? pdf : json(200, invoices));
}
const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter><InvoiceListPage /></MemoryRouter>
  </AuthContext.Provider>
);
const pdfCalls = (fetchMock) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/invoice/pdf"));

describe("fetchInvoicePdf", () => {
  it("asks for the PDF with the login token", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(pdfReply());
    const blob = await fetchInvoicePdf(12, "t0k");
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("/api/orders/12/invoice/pdf");
    expect(options.headers.Authorization).toBe("Bearer t0k");
    expect(blob.type).toBe("application/pdf");
  });
  it("turns an error answer into an ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(404, { detail: "Invoice not found" }));
    await expect(fetchInvoicePdf(99, "t0k")).rejects.toMatchObject({ status: 404, detail: "Invoice not found" });
  });
});

describe("invoice PDF helpers", () => {
  it("names the file after the order", () => {
    expect(invoiceFileName(12)).toBe("invoice_12.pdf");
  });
  it("explains each problem", () => {
    expect(invoicePdfErrorMessage(new ApiError(404, "Not Found"))).toContain("not available yet");
    expect(invoicePdfErrorMessage(new ApiError(404, "Invoice not found"))).toBe("This invoice could not be found.");
    expect(invoicePdfErrorMessage(new ApiError(403, "Forbidden"))).toContain("not allowed");
    expect(invoicePdfErrorMessage(new ApiError(0, "Could not reach the server."))).toBe("Could not reach the server.");
  });
});

describe("InvoiceListPage PDF buttons", () => {
  it("opens the PDF in a new tab", async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Open invoice #12 as PDF" }));
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(tab.location.href).toBe("blob:invoice-12"));
    expect(pdfCalls(fetchMock)).toHaveLength(1);
  });

  it("downloads the PDF as invoice_12.pdf", async () => {
    mockApi();
    const clicks = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { clicks.push(this.download); });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download invoice #12 as PDF" }));
    await waitFor(() => expect(clicks).toEqual(["invoice_12.pdf"]));
    expect(window.open).not.toHaveBeenCalled();
  });

  it("closes the empty tab and explains when the PDF cannot be loaded", async () => {
    mockApi(json(404, { detail: "Invoice not found" }));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Open invoice #12 as PDF" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This invoice could not be found.");
    expect(tab.close).toHaveBeenCalled();
  });

  it("disables the buttons while the PDF is loading", async () => {
    let finish;
    vi.spyOn(globalThis, "fetch").mockImplementation((url) =>
      String(url).endsWith("/invoice/pdf") ? new Promise((r) => { finish = r; }) : Promise.resolve(json(200, invoices)));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download invoice #12 as PDF" }));
    expect(screen.getByRole("button", { name: "Download invoice #12 as PDF" }).textContent).toBe("Downloading…");
    expect(screen.getByRole("button", { name: "Open invoice #12 as PDF" }).disabled).toBe(true);
    finish(pdfReply());
    await waitFor(() => expect(screen.getByRole("button", { name: "Download invoice #12 as PDF" }).textContent).toBe("Download"));
  });
});
