import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProductCard from "../components/ProductCard";
import { stockLabel } from "../utils/stock";

afterEach(cleanup);

// SHOP-366: the teacher's demo products A (out of stock), B (few left), C (plenty)
describe("stockLabel (SHOP-366)", () => {
  it("says Out of stock at 0", () => {
    expect(stockLabel(0)).toEqual({ text: "Out of stock", className: "text-danger" });
  });

  it("shows the number when few are left (1 to 5, the same as the product manager's 'low')", () => {
    expect(stockLabel(1).text).toBe("Only 1 left");
    expect(stockLabel(3).text).toBe("Only 3 left");
    expect(stockLabel(5).text).toBe("Only 5 left");
  });

  it("hides the number when there are plenty", () => {
    expect(stockLabel(6)).toEqual({ text: "In stock", className: "text-ok" });
    expect(stockLabel(120).text).toBe("In stock");
  });

  it("treats a missing stock as out of stock", () => {
    expect(stockLabel(undefined).text).toBe("Out of stock");
  });
});

describe("Stock on product cards (SHOP-366)", () => {
  const card = (stock) => render(
    <MemoryRouter>
      <ProductCard product={{ id: 1, name: "Kind of Blue", price: "34.99", quantity_in_stock: stock, category: "Vinyl" }} />
    </MemoryRouter>
  );

  it("product A: Out of stock", () => {
    card(0);
    expect(screen.getByText("Out of stock")).toBeTruthy();
  });

  it("product B: Only 2 left", () => {
    card(2);
    expect(screen.getByText("Only 2 left")).toBeTruthy();
  });

  it("product C: In stock, no number", () => {
    card(40);
    expect(screen.getByText("In stock")).toBeTruthy();
    expect(screen.queryByText(/40/)).toBeNull();
  });
});
