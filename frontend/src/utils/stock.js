export const LOW_STOCK = 5;

// "out" at 0, "low" from 1 to LOW_STOCK, otherwise "ok"
export function stockLevel(quantity) {
  const n = Number(quantity ?? 0);
  if (n <= 0) return "out";
  if (n <= LOW_STOCK) return "low";
  return "ok";
}

// SHOP-366: what customers see about stock (the teacher's demo products A, B, C):
//   A: out of stock    → "Out of stock" (Add to cart is disabled on the product page)
//   B: only a few left → "Only 3 left" (the same "low" as the product manager's page)
//   C: plenty in stock → the exact number, "In stock: 20" (requirement 3)
export function stockLabel(quantity) {
  const level = stockLevel(quantity);
  if (level === "out") return { text: "Out of stock", className: "text-danger" };
  if (level === "low") return { text: `Only ${Number(quantity)} left`, className: "text-low" };
  return { text: `In stock: ${Number(quantity)}`, className: "text-ok" };
}
