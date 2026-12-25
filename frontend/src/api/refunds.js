import { apiRequest } from "./client";

// SHOP-323: GET /refunds?status= (sales manager only, backend SHOP-324). Default: the
// requests still waiting for a decision.
// → [{ id, order_id, customer_name, product_name, quantity, refund_amount, status, created_at }]
export const listRefundRequests = (token, status = "requested") =>
  apiRequest(`/refunds?status=${encodeURIComponent(status)}`, { token });

// PATCH /refunds/{id}/approve (backend SHOP-325): the product goes back to stock and the
// customer is refunded, in one transaction. Only a requested refund can be approved (400 otherwise).
export const approveRefund = (refundId, token) =>
  apiRequest(`/refunds/${encodeURIComponent(refundId)}/approve`, { method: "PATCH", token });

// PATCH /refunds/{id}/reject (backend SHOP-326): the request is closed without a refund.
export const rejectRefund = (refundId, token) =>
  apiRequest(`/refunds/${encodeURIComponent(refundId)}/reject`, { method: "PATCH", token });
