import { isMissingEndpoint } from "./apiErrors";

// SHOP-175: products without is_active (before backend SHOP-228) count as active
export const isActive = (product) => product?.is_active !== false && product?.is_active !== 0;

// SHOP-178: What to tell the product manager when deactivating fails.
export function deactivateErrorMessage(err) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) {
    return "Deactivating products is not available yet. Please try again later.";
  }
  if (err?.status === 404) return "This product no longer exists.";
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to change products. Please log in again.";
  return "Couldn't deactivate the product. Please try again.";
}
