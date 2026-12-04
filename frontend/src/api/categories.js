import { apiRequest } from "./client";

// SHOP-179: Category management for the product manager (backend SHOP-231, SHOP-232).
//   GET    /categories                     → [{ id, name }]
//   POST   /categories       { name }      → 201 { id, name } · 409 name already used
//   PATCH  /categories/{id}  { name }      → { id, name } · 404 gone · 409 name already used
//   DELETE /categories/{id}                → 204 · 404 gone · 409 the category still has products
export const listCategories = () => apiRequest("/categories");

export const createCategory = (name, token) =>
  apiRequest("/categories", { method: "POST", body: { name }, token });

export const renameCategory = (id, name, token) =>
  apiRequest(`/categories/${encodeURIComponent(id)}`, { method: "PATCH", body: { name }, token });

export const deleteCategory = (id, token) =>
  apiRequest(`/categories/${encodeURIComponent(id)}`, { method: "DELETE", token });
