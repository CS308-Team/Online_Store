import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { createReview, getMyReview } from "../api/reviews";
import { useAuth } from "../auth/useAuth";
import StarRating from "./StarRating";

const MAX_COMMENT = 1000; // same limit as the backend (ReviewRequest)

// SHOP-183: The review form on the product page, shown only if this user can review:
// a customer who received the product (GET /my-review → delivered) and has not reviewed it yet.
// SHOP-184: After sending, says the rating is live and the comment waits for approval.
export default function ReviewForm({ productId, onReviewed }) {
  const { auth, logout } = useAuth();
  const location = useLocation();
  const [mine, setMine] = useState({ key: null, delivered: false, review: null, error: null });
  const [reload, setReload] = useState(0);
  const latestRequest = useRef(0);
  const isCustomer = auth?.role === "Customer";
  const key = isCustomer ? `${productId}:${auth.token}` : null;

  useEffect(() => {
    if (!key) return;
    const request = ++latestRequest.current;
    getMyReview(productId, auth.token)
      .then((data) => latestRequest.current === request &&
        setMine({ key, delivered: Boolean(data?.delivered), review: data?.review ?? null, error: null }))
      .catch((error) => {
        if (latestRequest.current !== request) return;
        if (error.status === 401) logout();
        else setMine({ key, delivered: false, review: null, error });
      });
  }, [key, productId, auth?.token, logout, reload]);

  // Staff roles do not review products
  if (auth && !isCustomer) return null;

  if (!auth) {
    return (
      <p className="review-note">
        Bought this? <Link to="/login" state={{ from: location }} className="link-inline">Log in</Link> to rate it.
      </p>
    );
  }

  if (mine.key !== key) return null;          // still checking (a quick request)
  if (mine.error) return null;                // the reviews list stays usable without the form
  if (mine.review) return <MyReview review={mine.review} />;
  if (!mine.delivered) {
    return <p className="review-note">You can rate and comment on this product after it has been delivered to you.</p>;
  }

  return (
    <NewReviewForm
      productId={productId}
      token={auth.token}
      onSaved={(review) => {
        setMine((prev) => ({ ...prev, review }));
        onReviewed?.();
      }}
      onAlreadyReviewed={() => { setMine((prev) => ({ ...prev, key: null })); setReload((n) => n + 1); }}
      onUnauthorized={logout}
    />
  );
}

function NewReviewForm({ productId, token, onSaved, onAlreadyReviewed, onUnauthorized }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) {
      setError("Choose 1 to 5 stars.");
      return;
    }
    setError("");
    setSending(true);
    try {
      const saved = await createReview(productId, { rating, comment }, token);
      onSaved({ rating: saved.rating ?? rating, comment: comment.trim() || null, comment_status: saved.comment_status ?? null, justSent: true });
    } catch (err) {
      setSending(false);
      if (err.status === 401) return onUnauthorized();
      if (err.status === 409) return onAlreadyReviewed(); // reload: shows the existing review
      if (err.status === 403) setError("You can only review products that were delivered to you.");
      else if (err.status === 0) setError(err.message);
      else setError("Couldn't send your review. Please try again.");
    }
  };

  return (
    <form className="card review-form" onSubmit={submit} noValidate aria-label="Write a review">
      <h3 className="review-form-title">Rate this product</h3>
      <StarRating value={rating} onChange={(n) => { setRating(n); setError(""); }} name={`rating-${productId}`} />

      <div className="field">
        <label htmlFor="review-comment">Comment <span className="muted">(optional)</span></label>
        <textarea
          id="review-comment"
          className="textarea"
          rows={4}
          maxLength={MAX_COMMENT}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="What did you like or dislike?"
          aria-describedby="review-comment-help"
        />
        <span id="review-comment-help" className="mono-xs">
          {comment.length}/{MAX_COMMENT} · Your rating shows right away. A product manager checks comments before they appear.
        </span>
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="btn" disabled={sending}>{sending ? "Sending…" : "Send review"}</button>
    </form>
  );
}

// The customer's own review, after sending it or when coming back later (SHOP-184).
function MyReview({ review }) {
  const status = review.comment_status;
  let message;
  if (review.justSent) {
    message = status === "pending"
      ? "Thanks! Your rating is live now. Your comment will appear after a product manager approves it."
      : "Thanks! Your rating is live now.";
  } else if (status === "pending") message = "Your comment is waiting for a product manager’s approval.";
  else if (status === "approved") message = "Your comment is published.";
  else if (status === "rejected") message = "Your comment was not approved, but your rating still counts.";
  else message = "Thanks for rating this product.";

  return (
    <div className="card review-mine" role="status">
      <span className="mono-xs">Your review</span>
      <StarRating value={review.rating} />
      {review.comment && <p className="review-mine-comment">“{review.comment}”</p>}
      <p className="review-mine-status">{message}</p>
    </div>
  );
}
