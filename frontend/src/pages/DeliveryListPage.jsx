import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { deliveryIds, getDeliveries, getDeliveryOrders, updateOrderStatus } from "../api/orders";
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

// Adds each product's delivery id (requirement 12: a delivery list shows the delivery ID)
const withDeliveryIds = (orders, ids) => orders.map((o) => ({
  ...o,
  items: o.items.map((item) => ({ ...item, delivery_id: item.delivery_id ?? ids.get(`${o.order_id}:${item.product_id}`) })),
}));

const statusErrorMessage = (err) => {
  if (err.status === 0) return err.message;
  if (err.status === 400) return "This order already has a different status. Refresh the page to see the latest list.";
  if (err.status === 404) return "This order no longer exists.";
  return "Couldn't update the order status. Please try again.";
};

export default function DeliveryListPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, orders: [], error: null });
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
    // the delivery ids come from a second list; if it fails, the page still works without them
    const ids = getDeliveries(auth.token).then(deliveryIds).catch(() => new Map());
    Promise.all([getDeliveryOrders(auth.token), ids])
      .then(([orders, idMap]) => active && setState({ loading: false, orders: withDeliveryIds(orders, idMap), error: null }))
      .catch((error) => active && setState({ loading: false, orders: [], error }));
    return () => { active = false; };
  }, [auth.token, reload]);

  const changeStatus = async (orderId, status) => {
    setBusyOrder(orderId);
    setActionError(null);
    try {
      await updateOrderStatus(orderId, status, auth.token);
      setState((st) => ({
        ...st,
        orders: st.orders.map((o) => (o.order_id === orderId ? { ...o, status } : o)),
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

  const { orders } = state;
  const countFor = (value) => (value === "all" ? orders.length : orders.filter((o) => o.status === value).length);
  const shown = filter === "all" ? orders : orders.filter((o) => o.status === filter);
  const filterLabel = FILTERS.find((f) => f.value === filter).label.toLowerCase();
  const open = orders.filter((o) => o.status !== "delivered").length;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Deliveries</h1>
        <span className="mono-xs" role="status">{open} to deliver · {orders.length} total</span>
      </div>

      {orders.length > 0 && (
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

      {orders.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">Nothing to deliver</span>
          <h2>No orders to deliver yet.</h2>
          <p className="muted">New orders appear here as soon as a customer pays.</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No matches</span>
          <h2>No {filterLabel} orders right now.</h2>
          <button type="button" className="link" onClick={() => setFilter("all")}>Show all deliveries</button>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th><th>Customer</th><th>Products</th>
                <th>Total</th><th>Address</th><th>Status</th><th>Completed</th><th><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.order_id}>
                  <td className="mono-xs">#{o.order_id}</td>
                  <td><span>{o.customer_name}</span><div className="mono-xs">ID {o.customer_id}</div></td>
                  <td>
                    <ul className="delivery-items">
                      {o.items.map((item) => (
                        <li key={item.product_id}>
                          <span>{item.product_name}</span>{" "}
                          <span className="mono-xs nowrap">× {item.quantity}{o.items.length > 1 && ` · ${formatPrice(item.total_price)}`}</span>
                          {item.delivery_id != null && <div className="mono-xs">Delivery ID {item.delivery_id}</div>}
                          <div className="mono-xs">Product ID {item.product_id}</div>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td>{formatPrice(o.total_price)}</td>
                  <td className="delivery-address">{o.address}</td>
                  <td><span className={"tag" + (o.status === "delivered" ? " tag-accent" : "")}>{STATUS_LABEL[o.status] ?? o.status}</span></td>
                  <td>{o.status === "delivered" ? "Yes" : "No"}</td>
                  <td>
                    {NEXT_STATUS[o.status] && (
                      <button type="button" className="btn btn-sm btn-ghost delivery-action"
                        disabled={busyOrder === o.order_id}
                        onClick={() => onAction(o.order_id, NEXT_STATUS[o.status])}>
                        {busyOrder === o.order_id ? "Saving…" : ACTION_LABEL[NEXT_STATUS[o.status]]}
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
