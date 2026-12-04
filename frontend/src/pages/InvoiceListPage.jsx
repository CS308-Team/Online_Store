import { useEffect, useState } from "react";
import { fetchInvoicePdf, listInvoices } from "../api/invoices";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { isMissingEndpoint } from "../utils/apiErrors";
import { formatPrice } from "../utils/format";
import { downloadPdf, invoiceFileName, invoicePdfErrorMessage, openPdfInNewTab } from "../utils/invoicePdf";

// SHOP-173 (story SHOP-159): Every invoice for the product manager, so orders
// can be checked before delivery. Order no, customer, date and total.
// SHOP-174: each invoice can be opened as a PDF in a new tab or downloaded.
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
  // { [orderId]: { busy: "open" | "download" | null, error } } for the PDF buttons
  const [pdf, setPdf] = useState({});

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

  const runPdf = async (orderId, action) => {
    if (pdf[orderId]?.busy) return;
    setPdf((p) => ({ ...p, [orderId]: { busy: action, error: "" } }));
    const load = () => fetchInvoicePdf(orderId, auth.token);
    try {
      if (action === "open") await openPdfInNewTab(load);
      else await downloadPdf(load, invoiceFileName(orderId));
      setPdf((p) => ({ ...p, [orderId]: { busy: null, error: "" } }));
    } catch (err) {
      setPdf((p) => ({ ...p, [orderId]: { busy: null, error: invoicePdfErrorMessage(err) } }));
    }
  };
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
              <tr><th>Order no</th><th>Customer</th><th>Date</th><th>Total</th><th>PDF</th></tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const row = pdf[inv.order_id] ?? {};
                return (
                  <tr key={inv.order_id}>
                    <td className="mono-xs">#{inv.order_id}</td>
                    <td>{inv.customer_name}</td>
                    <td className="muted">{formatDate(inv.created_at)}</td>
                    <td>{formatPrice(inv.total_price)}</td>
                    <td className="invoice-pdf">
                      <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(row.busy)}
                              aria-label={`Open invoice #${inv.order_id} as PDF`} onClick={() => runPdf(inv.order_id, "open")}>
                        {row.busy === "open" ? "Opening…" : "Open"}
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(row.busy)}
                              aria-label={`Download invoice #${inv.order_id} as PDF`} onClick={() => runPdf(inv.order_id, "download")}>
                        {row.busy === "download" ? "Downloading…" : "Download"}
                      </button>
                      {row.error && <span className="field-error" role="alert">{row.error}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
