import { useEffect, useState } from "react";
import { fetchInvoicePdf, listInvoicesInRange } from "../api/invoices";
import { useAuth } from "../auth/useAuth";
import DateRangeForm from "../components/DateRangeForm";
import ErrorState from "../components/ErrorState";
import OrderStatusBadge from "../components/OrderStatusBadge";
import VinylLoader from "../components/VinylLoader";
import { formatDay, lastNDays } from "../utils/dateRange";
import { formatPrice } from "../utils/format";
import { downloadPdf, invoiceFileName, invoicePdfErrorMessage, openPdfInNewTab } from "../utils/invoicePdf";

// SHOP-280 (story SHOP-259): the sales manager lists every invoice in a date range,
// so sales records can be kept. The range starts on the last 30 days and the manager
// can change it. Both ends are included.
export default function SalesInvoicesPage() {
  const { auth } = useAuth();
  const [range, setRange] = useState(() => lastNDays(30));
  const [reload, setReload] = useState(0);
  const [state, setState] = useState({ loading: true, invoices: [], error: null });
  // SHOP-281: per-row PDF buttons → { [orderId]: { busy: "open" | "download" | null, error } }
  const [pdf, setPdf] = useState({});

  useEffect(() => {
    let active = true;
    listInvoicesInRange(range.start, range.end, auth.token)
      .then((invoices) => active && setState({ loading: false, invoices: Array.isArray(invoices) ? invoices : [], error: null }))
      .catch((error) => active && setState({ loading: false, invoices: [], error }));
    return () => { active = false; };
  }, [auth.token, range.start, range.end, reload]);

  // show the loader again when the range or a retry starts a new request
  const applyRange = (next) => { setState((s) => ({ ...s, loading: true })); setRange(next); };
  const retry = () => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); };

  // SHOP-281: open the invoice PDF in a new tab (to view or print) or download it.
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

  const { loading, invoices, error } = state;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Invoices</h1>
        <span className="mono-xs">Sales manager</span>
      </div>

      <DateRangeForm start={range.start} end={range.end} busy={loading} onApply={applyRange} />

      {loading ? (
        <VinylLoader label="Loading invoices…" />
      ) : error ? (
        <ErrorState
          message={error.status === 0 ? error.message
            : error.status === 400 ? "Please choose a valid date range."
            : "Couldn't load the invoices. Please try again."}
          onRetry={retry} />
      ) : invoices.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No invoices</span>
          <h3>No orders in this date range.</h3>
          <p className="muted">Try a wider range.</p>
        </div>
      ) : (
        <>
          <p className="mono-xs report-count" role="status">
            {invoices.length} {invoices.length === 1 ? "invoice" : "invoices"}
          </p>
          <div className="table-scroll">
            <table className="table invoice-table">
              <thead>
                <tr><th>Order no</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th>PDF</th></tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const row = pdf[inv.order_id] ?? {};
                  return (
                    <tr key={inv.order_id}>
                      <td className="mono-xs">#{inv.order_id}</td>
                      <td>{inv.customer_name}</td>
                      <td className="muted">{formatDay(inv.created_at)}</td>
                      <td>{formatPrice(inv.total_price)}</td>
                      <td>{inv.status ? <OrderStatusBadge status={inv.status} /> : "—"}</td>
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
        </>
      )}
    </section>
  );
}
