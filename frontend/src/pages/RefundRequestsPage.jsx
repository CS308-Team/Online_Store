import { useEffect, useState } from "react";
import { approveRefund, listRefundRequests, rejectRefund } from "../api/refunds";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { formatDay } from "../utils/dateRange";
import { formatPrice } from "../utils/format";

// SHOP-323 (story SHOP-309): the sales manager reviews pending refund requests and approves
// or rejects each one. Approving puts the product back to stock and refunds the customer,
// so both actions ask for confirmation first.
const DECISIONS = {
  approve: {
    run: approveRefund,
    title: (r) => `Approve refund #${r.id}?`,
    message: "The product goes back to the store and the customer is refunded. This can't be undone.",
    label: "Approve refund",
  },
  reject: {
    run: rejectRefund,
    title: (r) => `Reject refund #${r.id}?`,
    message: "The customer is not refunded and the product stays sold.",
    label: "Reject refund",
  },
};

const decisionErrorMessage = (error) => {
  if (error.status === 0) return error.message;
  if (error.status === 400) return "This request has already been decided. Refresh to see the latest list.";
  if (error.status === 404) return "This request no longer exists.";
  return "Couldn't update the request. Please try again.";
};

export default function RefundRequestsPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, refunds: [], error: null });
  const [reload, setReload] = useState(0);
  const [confirming, setConfirming] = useState(null); // { id, action }
  const [work, setWork] = useState({ busyId: null, errors: {} });

  useEffect(() => {
    let active = true;
    listRefundRequests(auth.token)
      .then((refunds) => active && setState({ loading: false, refunds: Array.isArray(refunds) ? refunds : [], error: null }))
      .catch((error) => active && setState({ loading: false, refunds: [], error }));
    return () => { active = false; };
  }, [auth.token, reload]);

  const retry = () => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); };

  // the dialog confirms first; on success the request leaves the pending list
  const runDecision = (refundId, action) => {
    setConfirming(null);
    setWork((w) => ({ busyId: refundId, errors: { ...w.errors, [refundId]: "" } }));
    DECISIONS[action].run(refundId, auth.token)
      .then(() => setState((s) => ({ ...s, refunds: s.refunds.filter((r) => r.id !== refundId) })))
      .catch((error) => setWork((w) => ({ ...w, errors: { ...w.errors, [refundId]: decisionErrorMessage(error) } })))
      .finally(() => setWork((w) => ({ ...w, busyId: null })));
  };

  const { loading, refunds, error } = state;
  const confirmingRefund = confirming && refunds.find((r) => r.id === confirming.id);

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Refund requests</h1>
        {!loading && !error && (
          <span className="mono-xs" role="status">{refunds.length} pending</span>
        )}
      </div>

      {loading ? (
        <VinylLoader label="Loading refund requests…" />
      ) : error ? (
        <ErrorState
          message={error.status === 0 ? error.message : "Couldn't load the refund requests. Please try again."}
          onRetry={retry} />
      ) : refunds.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">All clear</span>
          <h3>No refund requests waiting.</h3>
          <p className="muted">New requests from customers will appear here.</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table refund-table">
            <thead>
              <tr><th>Order no</th><th>Customer</th><th>Product</th><th>Qty</th><th>Refund</th><th>Requested</th><th>Decision</th></tr>
            </thead>
            <tbody>
              {refunds.map((refund) => (
                <tr key={refund.id}>
                  <td className="mono-xs">#{refund.order_id}</td>
                  <td>{refund.customer_name}</td>
                  <td>{refund.product_name}</td>
                  <td>{refund.quantity}</td>
                  <td>{formatPrice(refund.refund_amount)}</td>
                  <td className="muted">{formatDay(refund.created_at)}</td>
                  <td className="refund-decision">
                    <button type="button" className="btn btn-sm" disabled={work.busyId === refund.id}
                      onClick={() => setConfirming({ id: refund.id, action: "approve" })}>
                      {work.busyId === refund.id ? "Saving…" : "Approve"}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" disabled={work.busyId === refund.id}
                      onClick={() => setConfirming({ id: refund.id, action: "reject" })}>
                      Reject
                    </button>
                    {work.errors[refund.id] && <span className="field-error" role="alert">{work.errors[refund.id]}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmingRefund && (
        <ConfirmDialog
          title={DECISIONS[confirming.action].title(confirmingRefund)}
          message={DECISIONS[confirming.action].message}
          confirmLabel={DECISIONS[confirming.action].label}
          onConfirm={() => runDecision(confirming.id, confirming.action)}
          onCancel={() => setConfirming(null)} />
      )}
    </section>
  );
}
