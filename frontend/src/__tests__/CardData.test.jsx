import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useParams } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { CartProvider } from "../cart/CartContext";
import { CART_STORAGE_KEY } from "../cart/cartStorage";
import CheckoutPage from "../pages/CheckoutPage";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

describe("Card data is not kept (SHOP-335)", () => {
  const catalog = [{ id: 1, name: "Classic Turntable", price: 249.99, quantity_in_stock: 5 }];
  const me = { id: 7, name: "Test Customer", email: "customer@example.com", home_address: "Tuzla, Istanbul" };
  const mockApi = (orderReply) => vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = String(url);
    if (path.endsWith("/orders")) return orderReply;
    if (path.endsWith("/me")) return json(200, me);
    if (path.includes("/products")) return json(200, catalog);
    return json(404, { detail: "Not Found" });
  });
  function Invoice() {
    return <p>invoice {useParams().orderId}</p>;
  }
  const renderCheckout = () => render(
    <AuthContext.Provider value={{ auth: { token: "t0k", role: "Customer" }, isLoggedIn: true, logout: () => {} }}>
      <CartProvider>
        <MemoryRouter initialEntries={["/checkout"]}>
          <Routes>
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/invoice/:orderId" element={<Invoice />} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </AuthContext.Provider>
  );
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const pay = async () => {
    type("Name on card", "Test Customer");
    type("Card number", "4111111111111111");
    type("Expiry date", "1230");
    type("Security code", "123");
    fireEvent.click(screen.getByRole("button", { name: /^Pay/ }));
  };
  const everythingStored = () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });

  it("stores no card number or security code anywhere after paying", async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ product_id: 1, quantity: 1 }]));
    mockApi(json(201, { order_id: 42, total_price: 249.99, status: "processing" }));
    renderCheckout();
    await screen.findByText("Classic Turntable × 1");
    await waitFor(() => expect(screen.getByLabelText("Delivery address").value).toBe("Tuzla, Istanbul"));
    await pay();
    expect(await screen.findByText("invoice 42")).toBeTruthy();
    expect(everythingStored()).not.toContain("4111");
    expect(everythingStored()).not.toMatch(/"123"/);
  });

  it("empties the security code after a refused payment", async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ product_id: 1, quantity: 1 }]));
    mockApi(json(409, { detail: "Not enough stock" }));
    renderCheckout();
    await screen.findByText("Classic Turntable × 1");
    await waitFor(() => expect(screen.getByLabelText("Delivery address").value).toBe("Tuzla, Istanbul"));
    await pay();
    await waitFor(() => expect(screen.getByLabelText("Security code").value).toBe(""));
    expect(everythingStored()).not.toContain("4111");
  });

  it("asks the browser not to save the card number or security code", async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ product_id: 1, quantity: 1 }]));
    mockApi(json(201, { order_id: 1 }));
    renderCheckout();
    await screen.findByText("Classic Turntable × 1");
    await waitFor(() => expect(screen.getByLabelText("Delivery address").value).toBe("Tuzla, Istanbul"));
    expect(screen.getByLabelText("Card number").getAttribute("autocomplete")).toBe("off");
    expect(screen.getByLabelText("Security code").getAttribute("autocomplete")).toBe("off");
  });
});
