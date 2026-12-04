import { useEffect, useState } from "react";
import { getDeliveries } from "../api/orders";
import { listProducts } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";

const STATUS_LABEL = { processing: "Processing", "in-transit": "In transit", delivered: "Delivered" };

export default function DeliveryListPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, deliveries: [], names: {}, error: null });
  const [reload, setReload] = useState(0); // SHOP-194: "Try again"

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
  const open = deliveries.filter((d) => d.status !== "delivered").length;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Deliveries</h1>
        <span className="mono-xs" role="status">{open} to deliver · {deliveries.length} total</span>
      </div>

      {deliveries.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">Nothing to deliver</span>
          <h3>No orders to deliver yet.</h3>
          <p className="muted">New orders appear here as soon as a customer pays.</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Delivery</th><th>Customer</th><th>Product</th><th>Qty</th>
                <th>Total</th><th>Address</th><th>Status</th><th>Completed</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id}>
                  <td className="mono-xs">#{d.id}</td>
                  <td className="mono-xs">#{d.customer_id}</td>
                  <td>{names[d.product_id] ?? `Product #${d.product_id}`}<div className="mono-xs">ID {d.product_id}</div></td>
                  <td>{d.quantity}</td>
                  <td>{formatPrice(d.total_price)}</td>
                  <td className="delivery-address">{d.delivery_address}</td>
                  <td><span className={"tag" + (d.status === "delivered" ? " tag-accent" : "")}>{STATUS_LABEL[d.status] ?? d.status}</span></td>
                  <td>{d.status === "delivered" ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
