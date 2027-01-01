import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { fetchInvoicePdf } from "../api/invoices";
import { cancelOrder, getMyOrders } from "../api/orders";
import { requestRefund } from "../api/refunds";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import OrderStatusBadge from "../components/OrderStatusBadge";
import RefundStatus from "../components/RefundStatus";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";
import { downloadPdf, invoiceFileName, invoicePdfErrorMessage } from "../utils/invoicePdf";
import { normalizeStatus, statusInfo } from "../utils/orderStatus";
import { refundedTotal, returnableQuantity, returnDeadline } from "../utils/refunds";

// SHOP-287: an order can only be cancelled while it is still processing.
const cancelErrorMessage = (error) => {
  if (error.status === 0) return error.message;
  if (error.status === 400) return "This order can no longer be cancelled.";
  if (error.status === 404) return "This order no longer exists.";
  return "Couldn't cancel the order. Please try again.";
};

// SHOP-318, SHOP-319: the backend's reason, in the customer's words
const returnErrorMessage = (error) => {
  if (error.status === 0) return error.message;
  const detail = typeof error.detail === "string" ? error.detail : "";
  if (/30 days/i.test(detail)) return "The 30-day return period for this order has ended.";
  if (/exceeds/i.test(detail)) return "You have already asked to return this product.";
  if (/delivered/i.test(detail)) return "Only delivered products can be returned.";
  if (error.status === 404) return "This product is no longer in your order.";
  return "Couldn't send your return request. Please try again.";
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
  // loadedAt: when the list arrived, to check the 30-day return period (SHOP-318)
  const [state, setState] = useState({ token: null, orders: null, error: null, loadedAt: 0 });
  const [reload, setReload] = useState(0);
  const latestRequest = useRef(0);
  // SHOP-287: order cancellation. confirming holds the order_id waiting for the dialog.
  const [confirming, setConfirming] = useState(null);
  const [cancelState, setCancelState] = useState({ busyId: null, errors: {} });
  // SHOP-318, SHOP-319: returns. returning holds { order, item } while the form is open;
  // busy and errors are kept per order item.
  const [returning, setReturning] = useState(null);
  const [returnState, setReturnState] = useState({ busyId: null, errors: {} });
  // Invoice PDF download per order (final demo step 1.4; GET /orders/{id}/invoice/pdf, SHOP-226)
  const [pdfState, setPdfState] = useState({ busyId: null, errors: {} });

  useEffect(() => {
    const request = ++latestRequest.current;
    getMyOrders(auth.token)
      .then((data) => latestRequest.current === request
        && setState({ token: auth.token, orders: normalizeOrders(data), error: null, loadedAt: Date.now() }))
      .catch((error) => {
        if (latestRequest.current !== request) return;
        // token refused: log out; the route guard sends the user to the login page
        if (error.status === 401) logout();
        else setState({ token: auth.token, orders: null, error, loadedAt: 0 });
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

  // SHOP-319: after the request, the item shows "Refund requested" (SHOP-327) right away
  const runReturn = (orderId, item, quantity) => {
    const itemId = item.order_item_id;
    setReturning(null);
    setReturnState((r) => ({ busyId: itemId, errors: { ...r.errors, [itemId]: "" } }));
    requestRefund(orderId, itemId, quantity, auth.token)
      .then((created) => {
        const refund = {
          id: created?.refund_id, quantity, status: "requested",
          refund_amount: created?.refund_amount ?? Number(item.unit_price) * quantity,
          created_at: new Date().toISOString(), decided_at: null,
        };
        setState((s) => ({
          ...s,
          orders: s.orders.map((o) => (o.order_id !== orderId ? o : {
            ...o,
            items: o.items.map((it) => (it.order_item_id === itemId ? { ...it, refunds: [...(it.refunds ?? []), refund] } : it)),
          })),
        }));
      })
      .catch((error) => setReturnState((r) => ({ ...r, errors: { ...r.errors, [itemId]: returnErrorMessage(error) } })))
      .finally(() => setReturnState((r) => ({ ...r, busyId: null })));
  };

  const runDownload = (orderId) => {
    setPdfState((p) => ({ busyId: orderId, errors: { ...p.errors, [orderId]: "" } }));
    downloadPdf(() => fetchInvoicePdf(orderId, auth.token), invoiceFileName(orderId))
      .catch((err) => setPdfState((p) => ({ ...p, errors: { ...p.errors, [orderId]: invoicePdfErrorMessage(err) } })))
      .finally(() => setPdfState((p) => ({ ...p, busyId: null })));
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
              onRequestCancel={() => setConfirming(order.order_id)}
              returnState={returnState} now={state.loadedAt}
              pdfBusy={pdfState.busyId === order.order_id}
              pdfError={pdfState.errors[order.order_id]}
              onDownloadInvoice={() => runDownload(order.order_id)}
              onRequestReturn={(item) => setReturning({ order, item })} />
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

      {returning && (
        <ReturnDialog order={returning.order} item={returning.item}
          onConfirm={(quantity) => runReturn(returning.order.order_id, returning.item, quantity)}
          onCancel={() => setReturning(null)} />
      )}
    </section>
  );
}

const STEPS = ["Processing", "In transit", "Delivered"];

// SHOP-319: choose how many to return and see the money that comes back
// (the price paid, so a discount at purchase stays applied: SHOP-322)
function ReturnDialog({ order, item, onConfirm, onCancel }) {
  const max = returnableQuantity(item);
  const [quantity, setQuantity] = useState(1);
  const name = item.product_name ?? `Product #${item.product_id}`;
  const deadline = formatDate(returnDeadline(order));
  const selectId = `return-quantity-${item.order_item_id}`;
  return (
    <ConfirmDialog
      title={`Return ${name}?`}
      message="The sales manager checks your request. When it is approved, the money goes back to your card and the product goes back to the store."
      confirmLabel="Request return"
      onConfirm={() => onConfirm(quantity)}
      onCancel={onCancel}>
      {max > 1 && (
        <div className="sort-select return-quantity">
          <label htmlFor={selectId} className="mono-xs">How many?</label>
          <span className="sort-select-control">
            <select id={selectId} className="select" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
              {Array.from({ length: max }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} of {max}</option>)}
            </select>
          </span>
        </div>
      )}
      <p className="return-amount">
        <span className="mono-xs">You get back</span> <strong data-testid="return-amount">{formatPrice(Number(item.unit_price) * quantity)}</strong>
      </p>
      {deadline && <p className="mono-xs muted return-deadline">You can return products from this order until {deadline}.</p>}
    </ConfirmDialog>
  );
}

function OrderCard({ order, busy, error, onRequestCancel, returnState, onRequestReturn, now, pdfBusy, pdfError, onDownloadInvoice }) {
  const { step } = statusInfo(order.status);
  // SHOP-185: products can be reviewed once the order is delivered
  const delivered = normalizeStatus(order.status) === "delivered";
  // SHOP-287: only a processing order can still be cancelled
  const canCancel = normalizeStatus(order.status) === "processing";
  const date = formatDate(order.created_at);
  const refunded = refundedTotal(order); // SHOP-327
  // SHOP-318: delivered products can be returned for 30 days after the purchase
  const deadline = returnDeadline(order);
  const returnOpen = delivered && deadline !== null && now <= deadline.getTime();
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
              {delivered && item.order_item_id != null && returnableQuantity(item) > 0 && (
                returnOpen ? (
                  <button type="button" className="btn btn-sm btn-ghost order-item-return"
                    disabled={returnState.busyId === item.order_item_id}
                    aria-label={`Return ${item.product_name ?? `product #${item.product_id}`}`}
                    onClick={() => onRequestReturn(item)}>
                    {returnState.busyId === item.order_item_id ? "Sending…" : "Return"}
                  </button>
                ) : (
                  <span className="mono-xs muted order-item-return-closed">Return period ended</span>
                )
              )}
              <RefundStatus item={item} />
              {returnState.errors[item.order_item_id] && (
                <p className="field-error order-item-return-error" role="alert">{returnState.errors[item.order_item_id]}</p>
              )}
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
          <button type="button" className="btn btn-sm btn-ghost order-invoice-pdf" disabled={pdfBusy}
            aria-label={`Download invoice PDF for order #${order.order_id}`} onClick={onDownloadInvoice}>
            {pdfBusy ? "Downloading…" : "Download PDF"}
          </button>
        </div>
      </footer>
      {error && <p className="field-error order-cancel-error" role="alert">{error}</p>}
      {pdfError && <p className="field-error order-cancel-error" role="alert">{pdfError}</p>}
    </li>
  );
}
