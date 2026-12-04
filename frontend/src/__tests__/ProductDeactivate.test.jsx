import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthContext } from "../auth/context";
import ProductStockPage from "../pages/ProductStockPage";
import { deactivateErrorMessage } from "../utils/productStatus";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", price: "12500.00", quantity_in_stock: 12, category: "Turntables" },
  { id: 9, name: "Old Planar Lid", model: "PL-0", price: "300.00", quantity_in_stock: 8, category: "Turntables", is_active: false },
];
function mockApi(deleteReply = { ok: true, status: 204, json: async () => { throw new Error("no body"); } }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) =>
    options.method === "DELETE" ? deleteReply : json(200, products));
}
const deletes = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === "DELETE");
const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter><ProductStockPage /></MemoryRouter>
  </AuthContext.Provider>
);
const rowOf = (name) => screen.getByText(name).closest("tr");

describe("deactivateErrorMessage", () => {
  it("explains each problem", () => {
    expect(deactivateErrorMessage(new ApiError(405, "Method Not Allowed"))).toContain("not available yet");
    expect(deactivateErrorMessage(new ApiError(404, "Product not found"))).toBe("This product no longer exists.");
    expect(deactivateErrorMessage(new ApiError(500, null))).toContain("Couldn't deactivate");
  });
});

describe("Deactivate product (SHOP-178)", () => {
  it("only offers Deactivate for active products", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(screen.getByRole("button", { name: "Deactivate Rega Planar 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Deactivate Old Planar Lid" })).toBeNull();
  });

  it("asks first and explains it is not a delete", async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate Rega Planar 1" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Deactivate “Rega Planar 1”?");
    expect(dialog.textContent).toContain("stays in past orders and invoices");
    expect(deletes(fetchMock)).toHaveLength(0);
  });

  it("does nothing when cancelled", async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate Rega Planar 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deletes(fetchMock)).toHaveLength(0);
    expect(rowOf("Rega Planar 1").textContent).toContain("Active");
  });

  it("deactivates after confirming and keeps the product in the list as Inactive", async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate Rega Planar 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));

    await waitFor(() => expect(rowOf("Rega Planar 1").textContent).toContain("Inactive"));
    expect(rowOf("Rega Planar 1").className).toContain("product-row-inactive");
    expect(screen.getByText(/was deactivated/)).toBeTruthy();
    const [[url, options]] = deletes(fetchMock);
    expect(String(url)).toBe("/api/products/1");
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("keeps the product active and explains when it fails", async () => {
    mockApi(json(405, { detail: "Method Not Allowed" }));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate Rega Planar 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Deactivating products is not available yet");
    expect(rowOf("Rega Planar 1").textContent).not.toContain("Inactive");
  });
});
