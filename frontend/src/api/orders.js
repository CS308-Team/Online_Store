import { apiRequest } from "./client";

// SHOP-365: GET /deliveries/orders (product manager only, backend SHOP-364). One entry per order:
// { order_id, status, created_at, delivered_at, total_price, customer_id, customer_name,
//   address, completed, items: [{ product_id, product_name, quantity, total_price }] }
export const getDeliveryOrders = (token) => apiRequest("/deliveries/orders", { token });

// GET /orders/{id}/invoice (only the customer who placed the order):
// { order_id, created_at, status, total_price, card_last4, delivery_address,
//   customer: { name, email, tax_id, home_address },
//   items: [{ product_id, product_name, quantity, unit_price }],
//   email_sent }   ← SHOP-124: true / false once the PDF e-mail exists (SHOP-153, SHOP-155)
export const getInvoice = (orderId, token) =>
  apiRequest(`/orders/${encodeURIComponent(orderId)}/invoice`, { token });

// SHOP-125: GET /orders (backend SHOP-90 / SHOP-157, only the logged-in customer's own orders):
// [{ order_id, created_at, status, total_price,
//    items: [{ product_id, product_name, quantity, unit_price }] }]
// status (SHOP-156): "processing" | "in-transit" | "delivered".
// Same field names as the invoice above, so one order shape serves both pages.
export const getMyOrders = (token) => apiRequest("/orders", { token });

// PATCH /orders/{id}/status (product manager only). Only the next step is allowed:
// processing → in-transit → delivered. Anything else answers 400.
export const updateOrderStatus = (orderId, status, token) =>
  apiRequest(`/orders/${encodeURIComponent(orderId)}/status`, { method: "PATCH", body: { status }, token });

// SHOP-287: PATCH /orders/{id}/cancel (backend SHOP-288, the customer's own order).
// Only a "processing" order can be cancelled; anything else answers 400, and an order
// that is not the customer's answers 404. The products go back to the stock.
// → { order_id, status: "cancelled", returned_items }
export const cancelOrder = (orderId, token) =>
  apiRequest(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "PATCH", token });
