import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { CartProvider } from "../cart/CartContext";
import Price from "../components/Price";
import ProductCard from "../components/ProductCard";
import ProductDetailPage from "../pages/ProductDetailPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const onSale = {
  id: 2, name: "Blue Train LP", model: "BN-1577", category: "Vinyl", quantity_in_stock: 10,
  price: "720.00", original_price: "900.00", discount_rate: "20.00", review_count: 0,
};
const regular = { ...onSale, id: 1, name: "Rega Planar 1", price: "12500.00", original_price: null, discount_rate: "0.00" };

describe("Price (SHOP-270)", () => {
  it("shows only the price when there is no discount", () => {
    const { container } = render(<Price product={regular} />);
    expect(container.textContent).toBe("₺12,500");
    expect(container.querySelector("s")).toBeNull();
  });

  it("shows the old price crossed out, the new price and the rate", () => {
    const { container } = render(<Price product={onSale} />);
    expect(container.querySelector(".price-now").textContent).toBe("₺720");
    expect(container.querySelector("s").textContent).toBe("₺900");
    expect(container.querySelector(".price-off").textContent).toBe("−20%");
  });

  it("reads well for screen readers", () => {
    render(<Price product={onSale} />);
    expect(screen.getByText("Now ₺720, 20% off, was ₺900")).toBeTruthy();
  });

  it("ignores an original price that is not higher than the price", () => {
    const { container } = render(<Price product={{ ...regular, original_price: "12500.00", discount_rate: "0.00" }} />);
    expect(container.querySelector("s")).toBeNull();
  });
});

describe("Discounted price on product cards and the product page", () => {
  it("is shown on the product card", () => {
    const { container } = render(<MemoryRouter><ProductCard product={onSale} /></MemoryRouter>);
    expect(container.querySelector(".product-card-price .price-now").textContent).toBe("₺720");
    expect(container.querySelector(".product-card-price s").textContent).toBe("₺900");
  });

  it("is shown on the product page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const path = String(url).replace("/api", "").split("?")[0];
      if (path === "/products/2") return json(200, onSale);
      if (path === "/categories") return json(200, [{ id: 1, name: "Vinyl" }]);
      if (path === "/products/2/reviews") return json(200, []);
      return json(404, { detail: "Not Found" });
    });
    render(
      <AuthContext.Provider value={{ auth: null, isLoggedIn: false, logout: () => {} }}>
        <CartProvider>
          <MemoryRouter initialEntries={["/products/2"]}>
            <Routes><Route path="/products/:id" element={<ProductDetailPage />} /></Routes>
          </MemoryRouter>
        </CartProvider>
      </AuthContext.Provider>
    );
    expect(await screen.findByText("Now ₺720, 20% off, was ₺900")).toBeTruthy();
    expect(document.querySelector(".product-detail-price s").textContent).toBe("₺900");
  });
});
