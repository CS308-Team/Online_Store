import { isMissingEndpoint } from "./apiErrors";

// SHOP-176: The product form. Requirement 9 fields plus cost (requirement 11).
export const PRODUCT_FIELDS = [
  "name", "model", "serialNumber", "description", "stock", "price",
  "warrantyStatus", "distributor", "categoryId", "cost",
];

export const EMPTY_PRODUCT = Object.fromEntries(PRODUCT_FIELDS.map((f) => [f, ""]));

const text = (v) => (v == null ? "" : String(v));

// Product from the API → form values (every value a string, as inputs need)
export function fromProduct(p) {
  return {
    name: text(p.name),
    model: text(p.model),
    serialNumber: text(p.serial_number),
    description: text(p.description),
    stock: text(p.quantity_in_stock),
    price: text(p.price),
    warrantyStatus: text(p.warranty_status),
    distributor: text(p.distributor),
    categoryId: text(p.category_id),
    cost: text(p.cost),
  };
}

// Form values → request body for POST /products and PUT /products/{id}
export function toProductPayload(v) {
  const cost = v.cost.trim();
  return {
    name: v.name.trim(),
    model: v.model.trim(),
    serial_number: v.serialNumber.trim(),
    description: v.description.trim(),
    quantity_in_stock: Number(v.stock),
    price: Number(v.price),
    warranty_status: v.warrantyStatus.trim(),
    distributor: v.distributor.trim(),
    category_id: Number(v.categoryId),
    cost: cost === "" ? null : Number(cost),
  };
}

// What to tell the product manager when saving fails. editing: true for an existing product.
export function productSaveErrorMessage(err, editing) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) {
    return editing
      ? "Editing products is not available yet. Please try again later."
      : "Adding products is not available yet. Please try again later.";
  }
  if (err?.status === 404) return "This product no longer exists.";
  if (err?.status === 409) return "Another product already uses this serial number.";
  if (err?.status === 422) return "Some details were not accepted. Check the highlighted fields.";
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to change products. Please log in again.";
  return "Couldn't save the product. Please try again.";
}
