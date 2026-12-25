import { apiRequest } from "./client";

// SHOP-267 (backend SHOP-268): the sales manager sets a product's price.
// A new price also ends a running discount (the backend clears original_price).
export const setProductPrice = (id, price, token) =>
  apiRequest(`/products/${encodeURIComponent(id)}/price`, { method: "PATCH", body: { price }, token });

// SHOP-269 (backend SHOP-271): one discount rate for the selected products.
// rate 0 ends their discount. Answers one row per product with the new price.
export const applyDiscount = (productIds, rate, token) =>
  apiRequest("/products/discount", { method: "POST", body: { product_ids: productIds, rate }, token });
