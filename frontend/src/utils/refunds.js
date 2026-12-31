// SHOP-327 (story SHOP-310): refunds shown in the customer's order history.
// GET /orders lists each item's refund requests as item.refunds:
//   [{ id, quantity, refund_amount, status: "requested" | "approved" | "rejected", created_at, decided_at }]
// (the columns of the refund_requests table). Without that list nothing is shown.

export const REFUND_STATUS = {
  requested: { label: "Refund requested", tone: "pending" },
  approved: { label: "Refunded", tone: "ok" },
  rejected: { label: "Refund not approved", tone: "rejected" },
};

const KNOWN = new Set(Object.keys(REFUND_STATUS));

// The item's refund requests, oldest first; rows the page cannot show are dropped
export function refundsOf(item) {
  const rows = Array.isArray(item?.refunds) ? item.refunds : [];
  return rows
    .map((r) => ({ ...r, status: String(r?.status ?? "").toLowerCase() }))
    .filter((r) => KNOWN.has(r.status) && Number(r.quantity) > 0)
    .sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0) || (a.id ?? 0) - (b.id ?? 0));
}

// Money already given back for the whole order (approved refunds only)
export function refundedTotal(order) {
  const cents = (order?.items ?? [])
    .flatMap(refundsOf)
    .filter((r) => r.status === "approved")
    .reduce((sum, r) => sum + Math.round(Number(r.refund_amount) * 100), 0);
  return cents / 100;
}
