import { apiRequest } from "./client";

// SHOP-267 (backend SHOP-268): the sales manager sets a product's price.
// A new price also ends a running discount (the backend clears original_price).
export const setProductPrice = (id, price, token) =>
  apiRequest(`/products/${encodeURIComponent(id)}/price`, { method: "PATCH", body: { price }, token });

// SHOP-269 (backend SHOP-271): one discount rate for the selected products.
// rate 0 ends their discount. Answers one row per product with the new price.
export const applyDiscount = (productIds, rate, token) =>
  apiRequest("/products/discount", { method: "POST", body: { product_ids: productIds, rate }, token });

// SHOP-284: GET /sales/revenue?start_date=&end_date= (sales manager only, backend SHOP-285/286).
// Cancelled orders are not income. A product's cost defaults to 50% of its price, so profit
// can be negative (a loss). A range longer than a year answers 400.
// → { start_date, end_date, revenue, cost, profit,
//     days: [{ date, revenue, cost, profit }] }   one row per day, days without sales are zeros
export const getRevenue = (startDate, endDate, token) =>
  apiRequest(`/sales/revenue?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`, { token });
