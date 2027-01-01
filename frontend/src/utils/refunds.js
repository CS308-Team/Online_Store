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

// SHOP-318: a delivered product can be returned within 30 days of the purchase (requirement 16).
// The backend checks the same rule with its own clock, so this only decides what to show.
export const RETURN_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// The last moment a return can be asked for, or null when the order date is unknown
export function returnDeadline(order) {
  const bought = Date.parse(order?.created_at);
  return Number.isNaN(bought) ? null : new Date(bought + RETURN_DAYS * DAY);
}

// How many of the item can still be returned. A rejected request gives its items back.
export function returnableQuantity(item) {
  const asked = refundsOf(item)
    .filter((r) => r.status !== "rejected")
    .reduce((sum, r) => sum + Number(r.quantity), 0);
  return Math.max(0, Number(item?.quantity ?? 0) - asked);
}
