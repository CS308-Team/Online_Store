import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getDeliveries, updateOrderStatus } from "../api/orders";
import { listProducts } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";

const STATUS_LABEL = { processing: "Processing", "in-transit": "In transit", delivered: "Delivered" };
// each status can only move one step forward
const NEXT_STATUS = { processing: "in-transit", "in-transit": "delivered" };
const ACTION_LABEL = { "in-transit": "Mark in transit", delivered: "Mark delivered" };

const FILTERS = [
  { value: "all", label: "All" },
  { value: "processing", label: "Processing" },
  { value: "in-transit", label: "In transit" },
  { value: "delivered", label: "Delivered" },
];

const statusErrorMessage = (err) => {
  if (err.status === 0) return err.message;
  if (err.status === 400) return "This order already has a different status. Refresh the page to see the latest list.";
  if (err.status === 404) return "This order no longer exists.";
  return "Couldn't update the order status. Please try again.";
};

export default function DeliveryListPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, deliveries: [], names: {}, error: null });
  const [reload, setReload] = useState(0); // SHOP-194: "Try again"
  const [busyOrder, setBusyOrder] = useState(null);
  const [confirming, setConfirming] = useState(null); // order waiting for "delivered" confirmation
  const [actionError, setActionError] = useState(null);
  // kept in the URL so a refresh or a shared link keeps the filter
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some((f) => f.value === params.get("status")) ? params.get("status") : "all";
  const setFilter = (value) => setParams(value === "all" ? {} : { status: value }, { replace: true });

  useEffect(() => {
    let active = true;
    // deliveries only carry product ids; names come from the product list (the page still works without them)
    Promise.all([getDeliveries(auth.token), listProducts().catch(() => [])])
      .then(([deliveries, products]) => {
        if (!active) return;
        const names = Object.fromEntries(products.map((p) => [p.id, p.name]));
        setState({ loading: false, deliveries, names, error: null });
      })
      .catch((error) => active && setState({ loading: false, deliveries: [], names: {}, error }));
    return () => { active = false; };
  }, [auth.token, reload]);

  // the status belongs to the order, so every row of that order changes together
  const changeStatus = async (orderId, status) => {
    setBusyOrder(orderId);
    setActionError(null);
    try {
      await updateOrderStatus(orderId, status, auth.token);
      setState((st) => ({
        ...st,
        deliveries: st.deliveries.map((d) => (d.order_id === orderId ? { ...d, status } : d)),
      }));
    } catch (err) {
      setActionError({ orderId, message: statusErrorMessage(err) });
    } finally {
      setBusyOrder(null);
    }
  };

  // marking delivered can't be undone, so it asks first
  const onAction = (orderId, status) =>
    status === "delivered" ? setConfirming(orderId) : changeStatus(orderId, status);

  if (state.loading) return <VinylLoader label="Loading deliveries…" />;

  if (state.error) {
    return (
      <ErrorState
        message={state.error.status === 0 ? state.error.message : "Couldn't load the delivery list. Please try again."}
        onRetry={() => { setState((st) => ({ ...st, loading: true })); setReload((n) => n + 1); }}
      />
    );
  }

  const { deliveries, names } = state;
  const countFor = (value) => (value === "all" ? deliveries.length : deliveries.filter((d) => d.status === value).length);
  const shown = filter === "all" ? deliveries : deliveries.filter((d) => d.status === filter);
  const filterLabel = FILTERS.find((f) => f.value === filter).label.toLowerCase();
  const open = deliveries.filter((d) => d.status !== "delivered").length;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Deliveries</h1>
        <span className="mono-xs" role="status">{open} to deliver · {deliveries.length} total</span>
      </div>

      {deliveries.length > 0 && (
        <div className="delivery-filters" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={filter === f.value}
              className={"filter-chip mono" + (filter === f.value ? " active" : "")}
              onClick={() => setFilter(f.value)}>
              {f.label} <span className="filter-count">{countFor(f.value)}</span>
            </button>
          ))}
        </div>
      )}

      {actionError && (
        <p className="delivery-error" role="alert">Order #{actionError.orderId}: {actionError.message}</p>
      )}

      {deliveries.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">Nothing to deliver</span>
          <h3>No orders to deliver yet.</h3>
          <p className="muted">New orders appear here as soon as a customer pays.</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No matches</span>
          <h3>No {filterLabel} orders right now.</h3>
          <button type="button" className="link" onClick={() => setFilter("all")}>Show all deliveries</button>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Delivery</th><th>Customer</th><th>Product</th><th>Qty</th>
                <th>Total</th><th>Address</th><th>Status</th><th>Completed</th><th><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id}>
                  <td className="mono-xs">#{d.id}<div>Order #{d.order_id}</div></td>
                  <td className="mono-xs">#{d.customer_id}</td>
                  <td>{names[d.product_id] ?? `Product #${d.product_id}`}<div className="mono-xs">ID {d.product_id}</div></td>
                  <td>{d.quantity}</td>
                  <td>{formatPrice(d.total_price)}</td>
                  <td className="delivery-address">{d.delivery_address}</td>
                  <td><span className={"tag" + (d.status === "delivered" ? " tag-accent" : "")}>{STATUS_LABEL[d.status] ?? d.status}</span></td>
                  <td>{d.status === "delivered" ? "Yes" : "No"}</td>
                  <td>
                    {NEXT_STATUS[d.status] && (
                      <button type="button" className="btn btn-sm btn-ghost delivery-action"
                        disabled={busyOrder === d.order_id}
                        onClick={() => onAction(d.order_id, NEXT_STATUS[d.status])}>
                        {busyOrder === d.order_id ? "Saving…" : ACTION_LABEL[NEXT_STATUS[d.status]]}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming !== null && (
        <ConfirmDialog
          title={`Mark order #${confirming} as delivered?`}
          message="The customer will see this order as delivered. This can't be undone."
          confirmLabel="Mark delivered"
          onCancel={() => setConfirming(null)}
          onConfirm={() => { const id = confirming; setConfirming(null); changeStatus(id, "delivered"); }}
        />
      )}
    </section>
  );
}
