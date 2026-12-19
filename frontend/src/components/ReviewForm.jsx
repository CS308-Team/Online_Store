import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { addComment, createReview, getMyReview } from "../api/reviews";
import { useAuth } from "../auth/useAuth";
import StarRating from "./StarRating";

const MAX_COMMENT = 1000; // same limit as the backend (ReviewRequest)

// SHOP-183/184, SHOP-362: The review area on the product page.
// Requirement 5: a rating counts right away, a comment waits for a product manager.
// So they are two separate parts with their own buttons, and either can come first:
//   1. Your rating  — stars + "Save rating"  (POST /products/{id}/reviews)
//   2. Your comment — text + "Send comment" (PATCH /products/{id}/my-review)
// Only a customer who received the product (GET /my-review → delivered) can use them.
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
  if (!mine.review && !mine.delivered) {
    return <p className="review-note">You can rate and comment on this product after it has been delivered to you.</p>;
  }

  // Both parts change the same review, so they share these helpers
  const saveReview = (review) => setMine((prev) => ({ ...prev, review }));
  const reloadMine = () => { setMine((prev) => ({ ...prev, key: null })); setReload((n) => n + 1); };

  return (
    <div className="review-parts">
      <RatingPart
        productId={productId}
        token={auth.token}
        review={mine.review}
        onSaved={(review) => { saveReview(review); onReviewed?.(); }}   // the average changes at once
        onAlreadyReviewed={reloadMine}
        onUnauthorized={logout}
      />
      <CommentPart
        productId={productId}
        token={auth.token}
        review={mine.review}
        onSaved={saveReview}           // the comment is not public yet, so the list stays the same
        onOutdated={reloadMine}
        onUnauthorized={logout}
      />
    </div>
  );
}

// Part 1: the rating. Saved on its own and counted in the average right away.
function RatingPart({ productId, token, review, onSaved, onAlreadyReviewed, onUnauthorized }) {
  const [rating, setRating] = useState(0);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  // Already rated: show it (a rating is given once). A review with only a comment can still be rated.
  if (review?.rating) {
    return (
      <div className="card review-part" role="status">
        <span className="mono-xs">Your rating</span>
        <StarRating value={review.rating} />
        <p className="review-mine-status">
          {review.justRated ? "Thanks! Your rating counts now." : "Your rating counts in the average."}
        </p>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) {
      setError("Choose 1 to 5 stars.");
      return;
    }
    setError("");
    setSending(true);
    try {
      const saved = await createReview(productId, { rating }, token);
      onSaved({
        ...(review ?? {}),            // keeps a comment written before the rating
        id: saved.id,
        rating: saved.rating ?? rating,
        comment: review?.comment ?? null,
        comment_status: saved.comment_status ?? review?.comment_status ?? null,
        justRated: true,
      });
    } catch (err) {
      setSending(false);
      if (err.status === 401) return onUnauthorized();
      if (err.status === 409) return onAlreadyReviewed(); // rated in another tab: reload shows it
      if (err.status === 403) setError("You can only rate products that were delivered to you.");
      else if (err.status === 0) setError(err.message);
      else setError("Couldn't save your rating. Please try again.");
    }
  };

  return (
    <form className="card review-part" onSubmit={submit} noValidate aria-label="Rate this product">
      <h3 className="review-form-title">Rate this product</h3>
      <StarRating value={rating} onChange={(n) => { setRating(n); setError(""); }} name={`rating-${productId}`} />
      <span className="mono-xs">Your rating shows right away.</span>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="btn" disabled={sending}>{sending ? "Saving…" : "Save rating"}</button>
    </form>
  );
}

// Part 2: the comment. Can be written before or after the rating.
// A product manager approves it before it appears on the page.
function CommentPart({ productId, token, review, onSaved, onOutdated, onUnauthorized }) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const status = review?.comment_status;

  // A comment is waiting or published: show it with its status
  if (review?.comment && (status === "pending" || status === "approved")) {
    let message = "Your comment is published.";
    if (status === "pending") {
      message = review.justCommented
        ? "Thanks! Your comment will appear after a product manager approves it."
        : "Your comment is waiting for a product manager’s approval.";
    }
    return (
      <div className="card review-part" role="status">
        <span className="mono-xs">Your comment</span>
        <p className="review-mine-comment">“{review.comment}”</p>
        <p className="review-mine-status">{message}</p>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!comment.trim()) {
      setError("Write a comment first.");
      return;
    }
    setError("");
    setSending(true);
    try {
      const saved = await addComment(productId, comment, token);
      onSaved({
        ...(review ?? {}),
        id: saved.id ?? review?.id,
        rating: review?.rating ?? saved.rating ?? null,
        comment: comment.trim(),
        comment_status: saved.comment_status ?? "pending",
        justCommented: true,
      });
    } catch (err) {
      setSending(false);
      if (err.status === 401) return onUnauthorized();
      if (err.status === 404 || err.status === 409) return onOutdated(); // the review changed elsewhere: reload shows it
      if (err.status === 403) setError("You can only comment on products that were delivered to you.");
      else if (err.status === 405) setError("Comments can't be added to a saved rating yet. Please try again later.");
      else if (err.status === 0) setError(err.message);
      else setError("Couldn't send your comment. Please try again.");
    }
  };

  return (
    <form className="card review-part" onSubmit={submit} noValidate aria-label="Write a comment">
      <h3 className="review-form-title">Write a comment</h3>
      {status === "rejected" && (
        <p className="review-note">Your earlier comment was not approved. You can write a new one.</p>
      )}
      <div className="field">
        <label htmlFor="review-comment">Comment</label>
        <textarea
          id="review-comment"
          className="textarea"
          rows={4}
          maxLength={MAX_COMMENT}
          value={comment}
          onChange={(e) => { setComment(e.target.value); setError(""); }}
          placeholder="What did you like or dislike?"
          aria-describedby="review-comment-help"
        />
        <span id="review-comment-help" className="mono-xs">
          {`${comment.length}/${MAX_COMMENT} · A product manager checks comments before they appear.`}
        </span>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-ghost" disabled={sending}>
        {sending ? "Sending…" : "Send comment"}
      </button>
    </form>
  );
}
