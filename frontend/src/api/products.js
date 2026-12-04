import { apiRequest } from "./client";

// GET /products?category_name=...&search=...&sort=...
// Empty parameters are not sent. sort: "price_asc" | "price_desc" | "popularity"
// (SHOP-97, backend SHOP-75). The backend answers 400 to any other sort value.
// includeInactive (SHOP-175): the product manager's list also asks for deactivated
// products with include_inactive=true (backend SHOP-228); the catalog never does.
export function listProducts({ categoryName, search, sort, includeInactive } = {}) {
  const params = new URLSearchParams();
  if (categoryName) params.set("category_name", categoryName);
  if (search) params.set("search", search);
  if (sort) params.set("sort", sort);
  if (includeInactive) params.set("include_inactive", "true");
  const qs = params.toString();
  return apiRequest(`/products${qs ? `?${qs}` : ""}`);
}

// GET /products?search=...&sort=... (backend: SHOP-76). If the backend ignores
// the search parameter it returns every product, so results are also filtered
// here by name and description. Filtering keeps the backend's sort order.
export async function searchProducts(query, sort) {
  const q = query.trim();
  const products = await listProducts({ search: q, sort });
  const needle = q.toLowerCase();
  return products.filter((p) =>
    `${p.name} ${p.description ?? ""}`.toLowerCase().includes(needle)
  );
}

// SHOP-176: Product manager creates and edits products (backend SHOP-229).
// Body: { name, model, serial_number, description, quantity_in_stock, price,
//         warranty_status, distributor, category_id, cost }
// cost is null when left empty: the backend then uses 50% of the price (SHOP-227).
//   POST /products       → 201 product · 409 serial number already used · 422 invalid field
//   PUT  /products/{id}  → product · 404 gone · 409 · 422
export const createProduct = (product, token) =>
  apiRequest("/products", { method: "POST", body: product, token });

export const updateProduct = (id, product, token) =>
  apiRequest(`/products/${encodeURIComponent(id)}`, { method: "PUT", body: product, token });

// SHOP-178: DELETE /products/{id} deactivates the product (backend SHOP-230). It is a
// soft delete: the row stays with is_active = false, so orders and invoices keep it.
// → 204 or the product · 404 gone
export const deactivateProduct = (id, token) =>
  apiRequest(`/products/${encodeURIComponent(id)}`, { method: "DELETE", token });

// GET /products/{id} → product · 404 not found (SHOP-100)
export function getProduct(id) {
  return apiRequest(`/products/${encodeURIComponent(id)}`);
}

// PATCH /products/{id}/stock (product manager only) → { product_id, old_stock, new_stock }
export function updateStock(productId, stock, token) {
  return apiRequest(`/products/${encodeURIComponent(productId)}/stock`, { method: "PATCH", body: { stock }, token });
}
