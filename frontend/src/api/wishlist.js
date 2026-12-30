import { apiRequest } from "./client";

// SHOP-273, SHOP-274 (backend SHOP-276): the customer's wish list.
// GET /wishlist → products, newest first, with the same fields as the catalog
export const getWishlist = (token) => apiRequest("/wishlist", { token });

// POST /wishlist { product_id } → 201 { product_id, in_wishlist: true }; adding twice changes nothing
export const addToWishlist = (productId, token) =>
  apiRequest("/wishlist", { method: "POST", body: { product_id: Number(productId) }, token });

// DELETE /wishlist/{id} → 204
export const removeFromWishlist = (productId, token) =>
  apiRequest(`/wishlist/${encodeURIComponent(productId)}`, { method: "DELETE", token });
