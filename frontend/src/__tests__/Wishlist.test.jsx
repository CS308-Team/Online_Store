import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { CartProvider } from "../cart/CartContext";
import { useCart } from "../cart/useCart";
import { WishlistProvider } from "../wishlist/WishlistContext";
import Header from "../components/Header";
import ProductCard from "../components/ProductCard";
import WishlistButton from "../components/WishlistButton";
import WishlistPage from "../pages/WishlistPage";

// SHOP-303 (wish list part): SHOP-273 heart button, SHOP-274 wish list page, header count.
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const blue = { id: 3, name: "Kind of Blue", price: "34.99", quantity_in_stock: 20, category: "Vinyl" };
const rumours = { id: 6, name: "Rumours", price: "14.99", quantity_in_stock: 0, category: "Cassettes" };
const customer = { token: "c-token", role: "Customer" };

// A small fake backend: GET /wishlist, POST /wishlist, DELETE /wishlist/{id}
function mockServer(start = [], { failWrites = false } = {}) {
  let saved = [...start];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const u = String(url);
    const method = options.method ?? "GET";
    if (u.endsWith("/wishlist") && method === "GET") return ok(saved);
    if (failWrites && u.includes("/wishlist")) return ok({ detail: "boom" }, 500);
    if (u.endsWith("/wishlist") && method === "POST") {
      const id = JSON.parse(options.body).product_id;
      saved = [blue, rumours].filter((p) => p.id === id).concat(saved.filter((p) => p.id !== id));
      return ok({ product_id: id, in_wishlist: true }, 201);
    }
    if (u.includes("/wishlist/") && method === "DELETE") {
      const id = Number(u.split("/").pop());
      saved = saved.filter((p) => p.id !== id);
      return { ok: true, status: 204, json: async () => { throw new Error("no body"); } };
    }
    if (u.includes("/notifications")) return ok(u.endsWith("/count") ? { unread: 0 } : []);
    if (u.endsWith("/categories")) return ok([]);
    return ok({}, 404);
  });
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="where">{location.pathname}</span>;
}

function CartCount() {
  const cart = useCart();
  return <span data-testid="cart-count">{cart.count}</span>;
}

const renderWith = (ui, { auth = customer, logout = vi.fn(), path = "/" } = {}) => render(
  <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), logout }}>
    <CartProvider>
      <WishlistProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="*" element={<>{ui}<LocationProbe /><CartCount /></>} />
          </Routes>
        </MemoryRouter>
      </WishlistProvider>
    </CartProvider>
  </AuthContext.Provider>
);

describe("Wish list heart button (SHOP-273)", () => {
  it("sends a guest to the login page", async () => {
    mockServer();
    renderWith(<ProductCard product={blue} />, { auth: null, path: "/category/Vinyl" });
    fireEvent.click(screen.getByRole("button", { name: "Wish list: Kind of Blue" }));
    expect(screen.getByTestId("where").textContent).toBe("/login");
  });

  it("is not shown to staff roles", () => {
    mockServer();
    renderWith(<ProductCard product={blue} />, { auth: { token: "pm", role: "Product Manager" } });
    expect(screen.queryByRole("button", { name: /Wish list/ })).toBeNull();
  });

  it("adds the product with POST /wishlist and shows it as saved", async () => {
    const spy = mockServer();
    renderWith(<ProductCard product={blue} />);
    const heart = await screen.findByRole("button", { name: "Wish list: Kind of Blue" });
    await vi.waitFor(() => expect(heart.disabled).toBe(false));
    expect(heart.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(heart);
    await vi.waitFor(() => expect(heart.getAttribute("aria-pressed")).toBe("true"));
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(url)).toBe("/api/wishlist");
    expect(JSON.parse(options.body)).toEqual({ product_id: 3 });
    expect(options.headers.Authorization).toBe("Bearer c-token");
  });

  it("clicking the heart does not open the product page", async () => {
    mockServer();
    renderWith(<ProductCard product={blue} />, { path: "/category/Vinyl" });
    const heart = await screen.findByRole("button", { name: "Wish list: Kind of Blue" });
    await vi.waitFor(() => expect(heart.disabled).toBe(false));
    fireEvent.click(heart);
    expect(screen.getByTestId("where").textContent).toBe("/category/Vinyl");
  });

  it("removes a saved product with DELETE /wishlist/{id}", async () => {
    const spy = mockServer([blue]);
    renderWith(<WishlistButton product={blue} />);
    const button = await screen.findByRole("button", { name: "In your wish list" });
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(button.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button);
    expect(await screen.findByRole("button", { name: "Add to wish list" })).toBeTruthy();
    const [url] = spy.mock.calls.find(([, o]) => o?.method === "DELETE");
    expect(String(url)).toBe("/api/wishlist/3");
  });

  it("undoes the change and shows an error if saving fails", async () => {
    mockServer([], { failWrites: true });
    renderWith(<WishlistButton product={blue} />);
    const button = await screen.findByRole("button", { name: "Add to wish list" });
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    expect(await screen.findByText("Couldn't update your wish list. Please try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to wish list" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("logs out when the token is refused", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "Invalid token" }, 401));
    const logout = vi.fn();
    renderWith(<WishlistButton product={blue} />, { logout });
    await vi.waitFor(() => expect(logout).toHaveBeenCalled());
  });
});

describe("Wish list page (SHOP-274)", () => {
  it("lists the saved products with price and stock", async () => {
    mockServer([blue, rumours]);
    renderWith(<WishlistPage />, { path: "/wishlist" });
    expect(await screen.findByRole("link", { name: "Kind of Blue" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rumours" }).getAttribute("href")).toBe("/products/6");
    expect(screen.getByText("2 products")).toBeTruthy();
    expect(screen.getByText(/^In stock/)).toBeTruthy(); // "In stock" or "In stock: 20" (SHOP-366)
    expect(screen.getByText("Out of stock")).toBeTruthy();
  });

  it("adds a product to the cart, but not one that is out of stock", async () => {
    mockServer([blue, rumours]);
    renderWith(<WishlistPage />, { path: "/wishlist" });
    fireEvent.click(await screen.findByRole("button", { name: "Add to cart, Kind of Blue" }));
    expect(screen.getByTestId("cart-count").textContent).toBe("1");
    expect(screen.getByText("Added to your cart.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to cart, Rumours" }).disabled).toBe(true);
  });

  it("removes a product from the list", async () => {
    mockServer([blue, rumours]);
    renderWith(<WishlistPage />, { path: "/wishlist" });
    fireEvent.click(await screen.findByRole("button", { name: "Remove Rumours from wish list" }));
    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Rumours" })).toBeNull());
    expect(screen.getByText("1 product")).toBeTruthy();
  });

  it("shows an empty state", async () => {
    mockServer([]);
    renderWith(<WishlistPage />, { path: "/wishlist" });
    expect(await screen.findByText("Your wish list is empty.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse products" }).getAttribute("href")).toBe("/");
  });

  it("shows an error with Try again", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "boom" }, 500));
    renderWith(<WishlistPage />, { path: "/wishlist" });
    expect(await screen.findByText("Couldn't load your wish list. Please try again.")).toBeTruthy();
    spy.mockResolvedValue(ok([blue]));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Kind of Blue" })).toBeTruthy();
  });
});

describe("Wish list in the header (SHOP-274)", () => {
  it("shows how many products are saved and links to the page", async () => {
    mockServer([blue, rumours]);
    renderWith(<Header />);
    const link = await screen.findByRole("link", { name: "Wish list, 2 products" });
    expect(link.getAttribute("href")).toBe("/wishlist");
  });

  it("updates the number when a product is saved on a card", async () => {
    mockServer([]);
    renderWith(<><Header /><ProductCard product={blue} /></>);
    expect(await screen.findByRole("link", { name: "Wish list" })).toBeTruthy();
    const card = screen.getByRole("link", { name: /Kind of Blue/ }).parentElement;
    const heart = within(card).getByRole("button", { name: "Wish list: Kind of Blue" });
    await vi.waitFor(() => expect(heart.disabled).toBe(false));
    fireEvent.click(heart);
    expect(await screen.findByRole("link", { name: "Wish list, 1 product" })).toBeTruthy();
  });

  it("is not in the header for guests", () => {
    mockServer();
    renderWith(<Header />, { auth: null });
    expect(screen.queryByRole("link", { name: /Wish list/ })).toBeNull();
  });
});
