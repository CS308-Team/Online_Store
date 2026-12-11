import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getPendingReviews, moderateReview } from "../api/reviews";
import { useAuth } from "../auth/useAuth";
import StarRating from "../components/StarRating";
import VinylLoader from "../components/VinylLoader";
import { REVIEWS_CHANGED } from "../reviews/usePendingReviewCount";

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

// SHOP-188 (story SHOP-165): The product manager sees comments waiting for approval
// and approves or rejects each one. Ratings are not moderated, only comments.
export default function PendingReviewsPage() {
  const { auth, logout } = useAuth();
  const [state, setState] = useState({ loaded: false, reviews: [], error: null });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState({});       // review id → true while its request runs
  const [rowError, setRowError] = useState({}); // review id → message if approving/rejecting failed
  const [notice, setNotice] = useState("");
  const latestRequest = useRef(0);

  useEffect(() => {
    const request = ++latestRequest.current;
    getPendingReviews(auth.token)
      .then((data) => latestRequest.current === request &&
        setState({ loaded: true, reviews: Array.isArray(data) ? data : [], error: null }))
      .catch((error) => {
        if (latestRequest.current !== request) return;
        if (error.status === 401) logout();
        else setState({ loaded: true, reviews: [], error });
      });
  }, [auth.token, reload, logout]);

  const decide = async (review, action) => {
    setBusy((b) => ({ ...b, [review.id]: true }));
    setRowError((e) => ({ ...e, [review.id]: "" }));
    try {
      await moderateReview(review.id, action, auth.token);
      // done: take it off the list and tell the menu count to update (SHOP-189)
      setState((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== review.id) }));
      setNotice(`Comment by ${review.user_name} on ${review.product_name} ${action === "approve" ? "approved — it is now visible" : "rejected"}.`);
      window.dispatchEvent(new Event(REVIEWS_CHANGED));
    } catch (err) {
      if (err.status === 401) return logout();
      // 404: someone else already handled it
      if (err.status === 404) {
        setState((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== review.id) }));
        window.dispatchEvent(new Event(REVIEWS_CHANGED));
        return;
      }
      setRowError((e) => ({ ...e, [review.id]: err.status === 0 ? err.message : "Couldn't save. Please try again." }));
    } finally {
      setBusy((b) => ({ ...b, [review.id]: false }));
    }
  };

  if (!state.loaded) return <VinylLoader label="Loading comments…" />;

  if (state.error) {
    return (
      <section className="page page-message error" role="alert">
        <p>{state.error.status === 0 ? state.error.message : "Couldn't load the comments. Please try again."}</p>
        <button type="button" className="link" onClick={() => { setState((s) => ({ ...s, loaded: false })); setReload((n) => n + 1); }}>Try again</button>
      </section>
    );
  }

  const { reviews } = state;
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Comments to approve</h1>
        <span className="mono-xs">{reviews.length} waiting</span>
      </div>
      <p className="muted pending-intro">Ratings are already public. A comment only appears on the product page after you approve it.</p>
      <p className="pending-notice" role="status">{notice}</p>

      {reviews.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">All caught up</span>
          <h3>No comments are waiting for approval.</h3>
        </div>
      ) : (
        <ul className="pending-list">
          {reviews.map((r) => (
            <li key={r.id} className="card pending-item">
              <div className="pending-item-head">
                <Link to={`/products/${r.product_id}`} className="pending-product">{r.product_name ?? `Product #${r.product_id}`}</Link>
                {r.rating != null ? <StarRating value={r.rating} /> : <span className="mono-xs">No rating</span>}
              </div>
              <p className="pending-comment">“{r.comment}”</p>
              <div className="pending-item-foot">
                <span className="mono-xs">{r.user_name}{formatDate(r.created_at) && ` · ${formatDate(r.created_at)}`}</span>
                <div className="pending-actions">
                  <button type="button" className="btn btn-sm" disabled={busy[r.id]} onClick={() => decide(r, "approve")}
                    aria-label={`Approve comment by ${r.user_name} on ${r.product_name}`}>Approve</button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy[r.id]} onClick={() => decide(r, "reject")}
                    aria-label={`Reject comment by ${r.user_name} on ${r.product_name}`}>Reject</button>
                </div>
              </div>
              {rowError[r.id] && <p className="field-error" role="alert">{rowError[r.id]}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
