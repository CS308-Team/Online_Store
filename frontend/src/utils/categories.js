import { isMissingEndpoint } from "./apiErrors";

// The five store categories (SHOP-161). Used by the home page category strip
// until it is connected to GET /categories (SHOP-191).
export const STORE_CATEGORIES = ["Vinyl", "Turntables", "Cassettes", "CDs", "Instruments"];

export const categoryPath = (name) => `/category/${encodeURIComponent(name)}`;

// SHOP-179: A category name is required, at most 100 characters (categories.name
// is VARCHAR(100) UNIQUE) and not already used by another category, case ignored.
export function validateCategoryName(name, categories, exceptId = null) {
  const value = String(name ?? "").trim();
  if (!value) return "Enter a category name.";
  if (value.length > 100) return "Category name can be at most 100 characters.";
  const taken = categories.some((c) => c.id !== exceptId && String(c.name).trim().toLowerCase() === value.toLowerCase());
  return taken ? "There is already a category with this name." : "";
}

// SHOP-179: What to tell the product manager when a category change fails.
// action: "add" | "rename" | "delete"
export function categoryErrorMessage(err, action) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) {
    return {
      add: "Adding categories is not available yet. Please try again later.",
      rename: "Renaming categories is not available yet. Please try again later.",
      delete: "Deleting categories is not available yet. Please try again later.",
    }[action];
  }
  if (err?.status === 409) {
    return action === "delete"
      ? "This category still has products, so it cannot be deleted. Move or deactivate its products first."
      : "There is already a category with this name.";
  }
  if (err?.status === 404) return "This category no longer exists. The list has been refreshed.";
  if (err?.status === 422) return "Check the category name.";
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to change categories. Please log in again.";
  return "Couldn't save the change. Please try again.";
}
