import { API_URL, ApiError, apiRequest } from "./client";

// SHOP-173: GET /invoices (product manager only, backend SHOP-225), newest first.
// → [{ order_id, customer_name, created_at, total_price }]
export const listInvoices = (token) => apiRequest("/invoices", { token });

// SHOP-280: GET /sales/invoices?start_date=&end_date= (sales manager only, backend SHOP-282).
// Both dates are included. Newest first. A start after the end answers 400.
// → [{ order_id, customer_name, created_at, total_price, status }]
export const listInvoicesInRange = (startDate, endDate, token) =>
  apiRequest(`/sales/invoices?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`, { token });

// SHOP-174: GET /orders/{id}/invoice/pdf (backend SHOP-226) needs the login token,
// so the PDF is fetched here and handed to the browser as a Blob.
export async function fetchInvoicePdf(orderId, token) {
  let response;
  try {
    response = await fetch(`${API_URL}/orders/${encodeURIComponent(orderId)}/invoice/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your internet connection.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.detail ?? null);
  }
  const blob = await response.blob();
  return blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
}
