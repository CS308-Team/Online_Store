import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cancelOrder, getMyOrders } from "../api/orders";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import OrderStatusBadge from "../components/OrderStatusBadge";
import RefundStatus from "../components/RefundStatus";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";
import { normalizeStatus, statusInfo } from "../utils/orderStatus";
import { refundedTotal } from "../utils/refunds";

// SHOP-287: an order can only be cancelled while it is still processing.
const cancelErrorMessage = (error) => {
  if (error.status === 0) return error.message;
  if (error.status === 400) return "This order can no longer be cancelled.";
  if (error.status === 404) return "This order no longer exists.";
  return "Couldn't cancel the order. Please try again.";
};

// SHOP-125 (story SHOP-90): The customer sees their past orders and the status of each one.
// Newest first. Each order links to its invoice.
const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

// Accepts the backend's list as [...] or { orders: [...] }; drops rows without an id.
function normalizeOrders(data) {
  const rows = Array.isArray(data) ? data : Array.isArray(data?.orders) ? data.orders : [];
  return rows
    .map((o) => ({ ...o, order_id: o?.order_id ?? o?.id, items: Array.isArray(o?.items) ? o.items : [] }))
    .filter((o) => o.order_id != null)
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || b.order_id - a.order_id);
}

export default function OrderHistoryPage() {
  const { auth, logout } = useAuth();
  const [state, setState] = useState({ token: null, orders: null, error: null });
  const [reload, setReload] = useState(0);
  const latestRequest = useRef(0);
  // SHOP-287: order cancellation. confirming holds the order_id waiting for the dialog.
  const [confirming, setConfirming] = useState(null);
  const [cancelState, setCancelState] = useState({ busyId: null, errors: {} });

  useEffect(() => {
    const request = ++latestRequest.current;
    getMyOrders(auth.token)
      .then((data) => latestRequest.current === request && setState({ token: auth.token, orders: normalizeOrders(data), error: null }))
      .catch((error) => {
        if (latestRequest.current !== request) return;
        // token refused: log out; the route guard sends the user to the login page
        if (error.status === 401) logout();
        else setState({ token: auth.token, orders: null, error });
      });
  }, [auth.token, reload, logout]);

  if (state.token !== auth.token) return <VinylLoader label="Loading your orders…" />;

  if (state.error) {
    return (
      <section className="page page-message error" role="alert">
        <p>{state.error.status === 0 ? state.error.message : "Couldn't load your orders. Please try again."}</p>
        <button type="button" className="link" onClick={() => setReload((n) => n + 1)}>Try again</button>
      </section>
    );
  }

  const { orders } = state;

  // the dialog confirms first, so the order is never cancelled by a single click
  const runCancel = (orderId) => {
    setConfirming(null);
    setCancelState((c) => ({ busyId: orderId, errors: { ...c.errors, [orderId]: "" } }));
    cancelOrder(orderId, auth.token)
      .then(() => setState((s) => ({
        ...s,
        orders: s.orders.map((o) => (o.order_id === orderId ? { ...o, status: "cancelled" } : o)),
      })))
      .catch((error) => setCancelState((c) => ({ ...c, errors: { ...c.errors, [orderId]: cancelErrorMessage(error) } })))
      .finally(() => setCancelState((c) => ({ ...c, busyId: null })));
  };

  const confirmingOrder = confirming == null ? null : orders.find((o) => o.order_id === confirming);

  return (
    <section className="page orders-page">
      <div className="section-head">
        <h1 className="page-title">Your orders</h1>
        <span className="mono-xs" role="status">{orders.length} {orders.length === 1 ? "order" : "orders"}</span>
      </div>

      {orders.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No orders yet</span>
          <h2>You haven’t ordered anything yet.</h2>
          <p className="muted">When you place an order, you can follow its delivery here.</p>
          <Link to="/" className="btn btn-ghost">Browse products</Link>
        </div>
      ) : (
        <ol className="order-list">
          {orders.map((order) => (
            <OrderCard key={order.order_id} order={order}
              busy={cancelState.busyId === order.order_id}
              error={cancelState.errors[order.order_id]}
              onRequestCancel={() => setConfirming(order.order_id)} />
          ))}
        </ol>
      )}

      {confirmingOrder && (
        <ConfirmDialog
          title={`Cancel order #${confirmingOrder.order_id}?`}
          message="The products go back to the store and the order is cancelled. This can't be undone."
          confirmLabel="Cancel order"
          onConfirm={() => runCancel(confirmingOrder.order_id)}
          onCancel={() => setConfirming(null)} />
      )}
    </section>
  );
}

const STEPS = ["Processing", "In transit", "Delivered"];

function OrderCard({ order, busy, error, onRequestCancel }) {
  const { step } = statusInfo(order.status);
  // SHOP-185: products can be reviewed once the order is delivered
  const delivered = normalizeStatus(order.status) === "delivered";
  // SHOP-287: only a processing order can still be cancelled
  const canCancel = normalizeStatus(order.status) === "processing";
  const date = formatDate(order.created_at);
  const refunded = refundedTotal(order); // SHOP-327
  return (
    <li className="card order-card">
      <header className="order-card-head">
        <div>
          <h2 className="order-card-title">Order #{order.order_id}</h2>
          {date && <span className="mono-xs">Ordered {date}</span>}
        </div>
        <OrderStatusBadge status={order.status} />
      </header>

      {step > 0 && (
        <ol className="order-steps" aria-label="Delivery progress">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? "is-done" : ""} aria-current={i === step - 1 ? "step" : undefined}>
              <span className="mono-xs">{label}</span>
            </li>
          ))}
        </ol>
      )}

      {order.items.length > 0 && (
        <ul className="order-items">
          {order.items.map((item) => (
            <li key={item.product_id}>
              <Link to={`/products/${item.product_id}`} className="order-item-name">
                {item.product_name ?? `Product #${item.product_id}`}
              </Link>
              <span className="muted"> × {item.quantity}</span>
              {item.unit_price != null && (
                <span className="order-item-price">{formatPrice(Number(item.unit_price) * item.quantity)}</span>
              )}
              {delivered && (
                <Link to={`/products/${item.product_id}#review`} className="btn btn-sm btn-ghost order-item-review"
                  aria-label={`Write a review for ${item.product_name ?? `product #${item.product_id}`}`}>
                  Write a review
                </Link>
              )}
              <RefundStatus item={item} />
            </li>
          ))}
        </ul>
      )}

      <footer className="order-card-foot">
        <span className="order-total">
          <span className="mono-xs">Total</span> {formatPrice(order.total_price)}
          {refunded > 0 && <span className="order-refunded"><span className="mono-xs">Refunded</span> {formatPrice(refunded)}</span>}
        </span>
        <div className="order-card-actions">
          {canCancel && (
            <button type="button" className="btn btn-sm btn-ghost order-cancel" disabled={busy}
              onClick={onRequestCancel}>
              {busy ? "Cancelling…" : "Cancel order"}
            </button>
          )}
          <Link to={`/invoice/${order.order_id}`} className="link">View invoice</Link>
        </div>
      </footer>
      {error && <p className="field-error order-cancel-error" role="alert">{error}</p>}
    </li>
  );
}
