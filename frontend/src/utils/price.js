import { isMissingEndpoint } from "./apiErrors";

// Highest price the products table can hold: DECIMAL(10,2)
export const MAX_PRICE = 99999999.99;

const MONEY = /^\d+(\.\d{1,2})?$/;

// SHOP-267: checked before PATCH /products/{id}/price, same rules as the backend
// (more than 0, at most two decimals). Returns an error message or "".
export function validatePrice(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter a price.";
  if (!MONEY.test(text)) return "Enter a price like 249.99.";
  if (Number(text) <= 0) return "Price must be more than 0.";
  if (Number(text) > MAX_PRICE) return "Price is too high.";
  return "";
}

// What to show next to the price field when saving fails
export function priceErrorMessage(err) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) return "Setting prices is not available yet. Please try again later.";
  if (err?.status === 404) return "This product no longer exists.";
  if (err?.status === 422) {
    const first = Array.isArray(err.detail) ? err.detail[0]?.msg : null;
    return first ? String(first) : "Enter a price above 0 with at most two decimals.";
  }
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to change prices. Please log in again.";
  return "Couldn't save the price. Please try again.";
}

// A product is on discount while the backend keeps its price from before the discount
export function isDiscounted(product) {
  return product?.original_price != null && Number(product?.discount_rate) > 0
    && Number(product.original_price) > Number(product.price);
}

// "20" for 20.00, "12.5" for 12.50
export function formatRate(rate) {
  return String(Number(rate));
}
