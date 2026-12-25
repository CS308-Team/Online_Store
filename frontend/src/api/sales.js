import { apiRequest } from "./client";

// SHOP-267 (backend SHOP-268): the sales manager sets a product's price.
// A new price also ends a running discount (the backend clears original_price).
export const setProductPrice = (id, price, token) =>
  apiRequest(`/products/${encodeURIComponent(id)}/price`, { method: "PATCH", body: { price }, token });
