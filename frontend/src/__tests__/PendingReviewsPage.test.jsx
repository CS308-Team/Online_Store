import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { CartProvider } from "../cart/CartContext";
import Header from "../components/Header";
import PendingReviewsPage from "../pages/PendingReviewsPage";
import { REVIEWS_CHANGED } from "../reviews/usePendingReviewCount";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const pending = [
  { id: 11, product_id: 3, product_name: "Kind of Blue", user_name: "Ayşe", rating: 5, comment: "Beautiful.", created_at: "2026-12-01T10:00:00" },
  { id: 12, product_id: 1, product_name: "Classic Turntable", user_name: "Mert", rating: 2, comment: "Too loud.", created_at: "2026-12-02T10:00:00" },
];
const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

const pm = { token: "pm-token", role: "Product Manager" };
const renderPage = (logout = vi.fn()) => render(
  <AuthContext.Provider value={{ auth: pm, isLoggedIn: true, logout }}>
    <CartProvider>
      <MemoryRouter initialEntries={["/product-manager/reviews"]}>
        <Header />
        <Routes><Route path="/product-manager/reviews" element={<PendingReviewsPage />} /></Routes>
      </MemoryRouter>
    </CartProvider>
  </AuthContext.Provider>
);

// Keeps a small list on the "server" so approving really removes it from the next GET
function mockServer(list = pending) {
  let left = [...list];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith("/reviews/pending")) return ok(left);
    if (options.method === "PATCH") {
      const id = Number(u.split("/").pop());
      left = left.filter((r) => r.id !== id);
      return ok({ id, comment_status: JSON.parse(options.body).action === "approve" ? "approved" : "rejected" });
    }
    if (u.endsWith("/categories")) return ok([]);
    return ok({}, 404);
  });
}

describe("PendingReviewsPage (SHOP-188)", () => {
  it("lists the comments waiting for approval", async () => {
    mockServer();
    renderPage();
    expect(await screen.findByText("“Beautiful.”")).toBeTruthy();
    expect(screen.getByText("“Too loud.”")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kind of Blue" }).getAttribute("href")).toBe("/products/3");
    expect(screen.getByText("2 waiting")).toBeTruthy();
  });

  it("approves a comment: sends PATCH { action: approve } and removes it from the list", async () => {
    const spy = mockServer();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Approve comment by Ayşe on Kind of Blue" }));
    await vi.waitFor(() => expect(screen.queryByText("“Beautiful.”")).toBeNull());
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(url)).toBe("/api/reviews/11");
    expect(JSON.parse(options.body)).toEqual({ action: "approve" });
    expect(options.headers.Authorization).toBe("Bearer pm-token");
    expect(screen.getByText(/approved — it is now visible/)).toBeTruthy();
  });

  it("rejects a comment", async () => {
    const spy = mockServer();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reject comment by Mert on Classic Turntable" }));
    await vi.waitFor(() => expect(screen.queryByText("“Too loud.”")).toBeNull());
    const [, options] = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(JSON.parse(options.body)).toEqual({ action: "reject" });
  });

  it("tells the menu count to update after a decision (SHOP-189)", async () => {
    mockServer();
    const heard = vi.fn();
    window.addEventListener(REVIEWS_CHANGED, heard);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Approve comment by Ayşe on Kind of Blue" }));
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    window.removeEventListener(REVIEWS_CHANGED, heard);
  });

  it("keeps the comment and shows an error if saving fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) =>
      options.method === "PATCH" ? ok({ detail: "boom" }, 500) : ok(String(url).endsWith("/categories") ? [] : pending));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Approve comment by Ayşe on Kind of Blue" }));
    expect(await screen.findByText("Couldn't save. Please try again.")).toBeTruthy();
    expect(screen.getByText("“Beautiful.”")).toBeTruthy();
  });

  it("shows an empty state when nothing is waiting", async () => {
    mockServer([]);
    renderPage();
    expect(await screen.findByText("No comments are waiting for approval.")).toBeTruthy();
  });

  it("shows an error with Try again", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "boom" }, 500));
    renderPage();
    expect(await screen.findByText("Couldn't load the comments. Please try again.")).toBeTruthy();
    spy.mockImplementation(async (url) => ok(String(url).endsWith("/categories") ? [] : pending));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("“Beautiful.”")).toBeTruthy();
  });
});

describe("Pending comment count in the manager menu (SHOP-189)", () => {
  it("shows how many comments are waiting next to Comments", async () => {
    mockServer();
    renderPage();
    expect(await screen.findByRole("link", { name: "Comments, 2 waiting for approval" })).toBeTruthy();
  });

  it("counts down after approving one", async () => {
    mockServer();
    renderPage();
    await screen.findByRole("link", { name: "Comments, 2 waiting for approval" });
    fireEvent.click(screen.getByRole("button", { name: "Approve comment by Ayşe on Kind of Blue" }));
    expect(await screen.findByRole("link", { name: "Comments, 1 waiting for approval" })).toBeTruthy();
  });

  it("shows no number when nothing is waiting", async () => {
    mockServer([]);
    renderPage();
    await screen.findByText("No comments are waiting for approval.");
    expect(screen.getByRole("link", { name: "Comments" })).toBeTruthy();
  });
});
