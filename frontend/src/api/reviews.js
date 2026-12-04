import { apiRequest } from "./client";

// Reviews (story SHOP-163/164/165, backend by Yasin).
// A rating (1–5) is public right away. A comment waits for a product manager:
// comment_status is null (no comment) | "pending" | "approved" | "rejected".

// GET /products/{id}/reviews → { average_rating, rating_count,
//   reviews: [{ id, user_name, rating, comment, created_at }] }   (only approved comments)
export const getProductReviews = (productId) =>
  apiRequest(`/products/${encodeURIComponent(productId)}/reviews`);

// GET /products/{id}/my-review (customer) → { delivered, review: { id, rating, comment, comment_status } | null }
// delivered = this customer received the product, so they may review it once.
export const getMyReview = (productId, token) =>
  apiRequest(`/products/${encodeURIComponent(productId)}/my-review`, { token });

// POST /products/{id}/reviews { rating, comment? } → 201 { id, rating, comment_status }
// 403 not delivered to this customer · 409 already reviewed
export const createReview = (productId, { rating, comment }, token) =>
  apiRequest(`/products/${encodeURIComponent(productId)}/reviews`, {
    method: "POST",
    body: { rating, comment: comment?.trim() || null },
    token,
  });

// GET /reviews/pending (product manager) →
//   [{ id, product_id, product_name, user_name, rating, comment, created_at }]
export const getPendingReviews = (token) => apiRequest("/reviews/pending", { token });

// PATCH /reviews/{id} { action: "approve" | "reject" } → { id, comment_status }
export const moderateReview = (reviewId, action, token) =>
  apiRequest(`/reviews/${encodeURIComponent(reviewId)}`, { method: "PATCH", body: { action }, token });
