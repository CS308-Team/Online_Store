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

// SHOP-177: Checks the product form before it is sent. Lengths follow the
// products table (database/01_schema.sql). Returns { field: message }.
const LIMITS = { name: 200, model: 100, serialNumber: 100, warrantyStatus: 100, distributor: 200 };
const LABELS = {
  name: "name", model: "model", serialNumber: "serial number", description: "description",
  warrantyStatus: "warranty status", distributor: "distributor",
};

export function validateProduct(values) {
  const errors = {};
  for (const field of ["name", "model", "serialNumber", "description", "warrantyStatus", "distributor"]) {
    const value = values[field].trim();
    if (!value) errors[field] = `Enter the ${LABELS[field]}.`;
    else if (LIMITS[field] && value.length > LIMITS[field]) errors[field] = `Can be at most ${LIMITS[field]} characters.`;
  }

  if (!values.categoryId) errors.categoryId = "Choose a category.";

  const price = values.price.trim();
  if (!price) errors.price = "Enter the price.";
  else if (!/^\d+(\.\d{1,2})?$/.test(price)) errors.price = "Enter a price like 249.99.";
  else if (Number(price) <= 0) errors.price = "Price must be more than 0.";

  const stock = values.stock.trim();
  if (!stock) errors.stock = "Enter the stock.";
  else if (!/^\d+$/.test(stock)) errors.stock = "Stock must be a whole number, 0 or more.";

  const cost = values.cost.trim();
  if (cost && !/^\d+(\.\d{1,2})?$/.test(cost)) errors.cost = "Enter a cost like 125.50, or leave it empty.";

  return errors;
}

// SHOP-177: Field names in FastAPI's 422 answer → form fields. The server's own
// message is shown next to the field.
const SERVER_FIELDS = {
  name: "name", model: "model", serial_number: "serialNumber", description: "description",
  quantity_in_stock: "stock", price: "price", warranty_status: "warrantyStatus",
  distributor: "distributor", category_id: "categoryId", cost: "cost",
};

export function mapProductServerErrors(detail) {
  const errors = {};
  if (!Array.isArray(detail)) return errors;
  for (const item of detail) {
    const field = SERVER_FIELDS[item?.loc?.[item.loc.length - 1]];
    if (field && !errors[field]) errors[field] = item.msg ? String(item.msg) : "The server did not accept this value.";
  }
  return errors;
}
