export const LOW_STOCK = 5;

// "out" at 0, "low" from 1 to LOW_STOCK, otherwise "ok"
export function stockLevel(quantity) {
  const n = Number(quantity ?? 0);
  if (n <= 0) return "out";
  if (n <= LOW_STOCK) return "low";
  return "ok";
}
