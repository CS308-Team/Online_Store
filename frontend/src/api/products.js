import { apiRequest } from "./client";

// GET /products?category_name=...&search=...&sort=...
// Empty parameters are not sent. sort: "price_asc" | "price_desc" | "popularity"
// (SHOP-97, backend SHOP-75). The backend answers 400 to any other sort value.
// includeInactive (SHOP-175): the product manager's list also asks for deactivated
// products with include_inactive=true (backend SHOP-228); the catalog never does.
// token: the backend only sends inactive products and cost to the product manager,
// so the manager's pages pass their login token.
export function listProducts({ categoryName, search, sort, includeInactive, token } = {}) {
  const params = new URLSearchParams();
  if (categoryName) params.set("category_name", categoryName);
  if (search) params.set("search", search);
  if (sort) params.set("sort", sort);
  if (includeInactive) params.set("include_inactive", "true");
  const qs = params.toString();
  return apiRequest(`/products${qs ? `?${qs}` : ""}`, { token });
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

// SHOP-192: Products for "On the shelf this week" on the home page: the newest ones.
// Asks GET /products?sort=newest&limit=N (backend SHOP-244). While the backend does
// not know that sort it answers 400; then every product is loaded and the newest
// (highest id) are picked here. Inactive products never come from GET /products.
export async function listShelfProducts(limit = 8) {
  let products;
  try {
    products = await apiRequest(`/products?sort=newest&limit=${limit}`);
  } catch (err) {
    if (err.status !== 400) throw err;
    products = await apiRequest("/products");
  }
  const list = Array.isArray(products) ? products : [];
  return [...list].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, limit);
}

// GET /products/{id} → product · 404 not found (SHOP-100)
// token: optional; with the product manager's token the answer includes cost (SHOP-227)
export function getProduct(id, token) {
  return apiRequest(`/products/${encodeURIComponent(id)}`, { token });
}

// PATCH /products/{id}/stock (product manager only) → { product_id, old_stock, new_stock }
export function updateStock(productId, stock, token) {
  return apiRequest(`/products/${encodeURIComponent(productId)}/stock`, { method: "PATCH", body: { stock }, token });
}
