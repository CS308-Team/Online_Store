import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductCard from "../components/ProductCard";
import CategoryPage from "../pages/CategoryPage";
import NotFoundPage from "../pages/NotFoundPage";
import OrderHistoryPage from "../pages/OrderHistoryPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

describe("Average rating on product cards (SHOP-187)", () => {
  const product = { id: 3, name: "Kind of Blue", price: "34.99", quantity_in_stock: 5, category: "Vinyl Records" };
  const renderCard = (p) => render(<MemoryRouter><ProductCard product={p} /></MemoryRouter>);

  it("shows the stars and the number of ratings", () => {
    renderCard({ ...product, average_rating: 4.5, review_count: 12 });
    expect(screen.getByLabelText("Rated 4.5 out of 5")).toBeTruthy();
    expect(screen.getByText("(12)")).toBeTruthy();
  });

  it("says when a product has no ratings yet", () => {
    renderCard({ ...product, average_rating: null, review_count: 0 });
    expect(screen.getByText("No ratings yet")).toBeTruthy();
  });
});

describe('"Write a review" in order history (SHOP-185)', () => {
  const orders = [
    { order_id: 2, created_at: "2026-11-20T10:00:00", status: "delivered", total_price: "34.99",
      items: [{ product_id: 3, product_name: "Kind of Blue", quantity: 1, unit_price: "34.99" }] },
    { order_id: 5, created_at: "2026-12-01T10:00:00", status: "processing", total_price: "249.99",
      items: [{ product_id: 1, product_name: "Classic Turntable", quantity: 1, unit_price: "249.99" }] },
  ];
  const renderOrders = () => render(
    <AuthContext.Provider value={{ auth: { token: "t", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
      <MemoryRouter initialEntries={["/orders"]}>
        <Routes><Route path="/orders" element={<OrderHistoryPage />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );

  it("links each product of a delivered order to its review form", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok(orders));
    renderOrders();
    const card = (await screen.findByRole("heading", { name: "Order #2" })).closest("li");
    const link = within(card).getByRole("link", { name: "Write a review for Kind of Blue" });
    expect(link.getAttribute("href")).toBe("/products/3#review");
  });

  it("has no review button while the order is not delivered", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok(orders));
    renderOrders();
    const card = (await screen.findByRole("heading", { name: "Order #5" })).closest("li");
    expect(within(card).queryByRole("link", { name: /Write a review/ })).toBeNull();
  });
});

describe("404 page (SHOP-195)", () => {
  it("names the missing address and links home", () => {
    render(
      <MemoryRouter initialEntries={["/no/such/page"]}>
        <Routes><Route path="*" element={<NotFoundPage />} /></Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Error 404")).toBeTruthy();
    expect(screen.getByText("/no/such/page")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  });
});

describe("Error states with Try again (SHOP-194)", () => {
  it("lets the user retry a category that failed to load", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "boom" }, 500));
    render(
      <MemoryRouter initialEntries={["/category/Turntables"]}>
        <Routes><Route path="/category/:name" element={<CategoryPage />} /></Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText("Couldn't load products. Please try again.")).toBeTruthy();
    spy.mockImplementation(async (url) => ok(String(url).endsWith("/categories")
      ? [{ id: 1, name: "Turntables" }]
      : [{ id: 1, name: "Classic Turntable", price: "249.99", quantity_in_stock: 5, category: "Turntables" }]));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Classic Turntable")).toBeTruthy();
  });
});
