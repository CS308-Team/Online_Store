import { useEffect, useState } from "react";
import { listInvoices } from "../api/invoices";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { isMissingEndpoint } from "../utils/apiErrors";
import { formatPrice } from "../utils/format";

// SHOP-173 (story SHOP-159): Every invoice for the product manager, so orders
// can be checked before delivery. Order no, customer, date and total.
const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

export default function InvoiceListPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, invoices: [], error: null });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    listInvoices(auth.token)
      .then((invoices) => active && setState({ loading: false, invoices: Array.isArray(invoices) ? invoices : [], error: null }))
      .catch((error) => active && setState({ loading: false, invoices: [], error }));
    return () => { active = false; };
  }, [auth.token, reload]);

  if (state.loading) return <VinylLoader label="Loading invoices…" />;

  if (state.error) {
    const { error } = state;
    const message = error.status === 0 ? error.message
      : isMissingEndpoint(error) ? "The invoice list is not available yet. Please try again later."
      : "Couldn't load the invoices. Please try again.";
    return <ErrorState message={message} onRetry={() => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); }} />;
  }

  const { invoices } = state;
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Invoices</h1>
        <span className="mono-xs" role="status">{invoices.length} {invoices.length === 1 ? "invoice" : "invoices"}</span>
      </div>

      {invoices.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No invoices</span>
          <h3>There are no orders yet.</h3>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table invoice-table">
            <thead>
              <tr><th>Order no</th><th>Customer</th><th>Date</th><th>Total</th></tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.order_id}>
                  <td className="mono-xs">#{inv.order_id}</td>
                  <td>{inv.customer_name}</td>
                  <td className="muted">{formatDate(inv.created_at)}</td>
                  <td>{formatPrice(inv.total_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
