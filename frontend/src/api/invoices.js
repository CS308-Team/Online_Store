import { apiRequest } from "./client";

// SHOP-173: GET /invoices (product manager only, backend SHOP-225), newest first.
// → [{ order_id, customer_name, created_at, total_price }]
export const listInvoices = (token) => apiRequest("/invoices", { token });
