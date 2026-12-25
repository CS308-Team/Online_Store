import { isMissingEndpoint } from "./apiErrors";

const RATE = /^\d+(\.\d{1,2})?$/;

// SHOP-269: same rules as the backend. 0 ends a discount, 100 is not allowed
// because a product is never free. Returns an error message or "".
export function validateRate(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter a discount rate.";
  if (!RATE.test(text)) return "Enter a rate like 15 or 12.5.";
  if (Number(text) >= 100) return "The rate must be less than 100.";
  return "";
}

// The backend always starts from the price before any discount, so 20% and then
// 10% means 10% off, not 28%. Rounded to cents, half up, like the backend.
export function basePrice(product) {
  return Number(product.original_price ?? product.price);
}

export function discountedPrice(product, rate) {
  const cents = Math.round(basePrice(product) * (100 - Number(rate)) + 1e-9);
  return cents / 100;
}

// What to show when the discount cannot be saved
export function discountErrorMessage(err) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) return "Discounts are not available yet. Please try again later.";
  if (err?.status === 404) return "Some of these products no longer exist. Reload the page and try again.";
  if (err?.status === 400 && typeof err.detail === "string") {
    if (err.detail.startsWith("Products without a price")) return "Products without a price cannot be discounted. Set their price first.";
    if (err.detail.includes("would cost 0")) return "This rate would make a product free. Choose a smaller rate.";
    return err.detail;
  }
  if (err?.status === 422) {
    const first = Array.isArray(err.detail) ? err.detail[0]?.msg : null;
    return first ? String(first) : "Check the discount rate.";
  }
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to set discounts. Please log in again.";
  return "Couldn't save the discount. Please try again.";
}
