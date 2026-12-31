import { formatPrice } from "../utils/format";
import { REFUND_STATUS, refundsOf } from "../utils/refunds";

const items = (n) => `${n} ${Number(n) === 1 ? "item" : "items"}`;

const dateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const shortDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateFormatter.format(date);
};

// One line per refund request: what happened, for how many items and how much.
function describe(refund) {
  const amount = formatPrice(refund.refund_amount);
  const count = items(refund.quantity);
  if (refund.status === "approved") return `${amount} back for ${count}`;
  if (refund.status === "rejected") return `${count}, ${amount}`;
  return `${count}, ${amount} · waiting for the sales manager`;
}

// SHOP-327: the refund requests of one item in the order history
export default function RefundStatus({ item }) {
  const refunds = refundsOf(item);
  if (refunds.length === 0) return null;
  return (
    <ul className="refund-status" aria-label={`Refunds for ${item.product_name ?? `product #${item.product_id}`}`}>
      {refunds.map((refund, i) => {
        const info = REFUND_STATUS[refund.status];
        const when = shortDate(refund.status === "requested" ? refund.created_at : refund.decided_at ?? refund.created_at);
        return (
          <li key={refund.id ?? i} className={`refund-status-line refund-${info.tone}`}>
            <span className="tag refund-tag mono-xs">{info.label}</span>
            <span>{describe(refund)}</span>
            {when && <span className="mono-xs muted">{when}</span>}
          </li>
        );
      })}
    </ul>
  );
}
