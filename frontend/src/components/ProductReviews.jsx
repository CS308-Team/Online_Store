import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { getProductReviews } from "../api/reviews";
import ReviewForm from "./ReviewForm";
import StarRating from "./StarRating";
import VinylLoader from "./VinylLoader";

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

// SHOP-186: Reviews section on the product page: average rating, number of ratings
// and the approved comments (GET /products/{id}/reviews only returns approved ones).
// The review form (SHOP-183) sits above the list; after a new review the list reloads
// so the average includes the new rating at once.
export default function ProductReviews({ productId }) {
  const location = useLocation();
  const [state, setState] = useState({ key: null, data: null, error: null });
  const [reload, setReload] = useState(0);
  const latestRequest = useRef(0);
  const sectionRef = useRef(null);
  const key = `${productId}:${reload}`;

  useEffect(() => {
    const request = ++latestRequest.current;
    getProductReviews(productId)
      .then((data) => latestRequest.current === request && setState({ key, data, error: null }))
      .catch((error) => latestRequest.current === request && setState({ key, data: null, error }));
  }, [productId, key]);

  // SHOP-185: links like /products/3#review scroll down to this section
  const loaded = state.data !== null || state.error !== null;
  useEffect(() => {
    if (loaded && location.hash === "#review") sectionRef.current?.scrollIntoView({ block: "start" });
  }, [loaded, location.hash]);

  const average = state.data?.average_rating;
  const count = Number(state.data?.rating_count ?? 0);
  const reviews = Array.isArray(state.data?.reviews) ? state.data.reviews : [];

  return (
    <section id="review" ref={sectionRef} className="reviews" aria-labelledby="reviews-title">
      <div className="section-head">
        <h2 id="reviews-title" className="reviews-title">Reviews</h2>
        {count > 0 && (
          <div className="reviews-summary">
            <span className="reviews-average">{Number(average).toFixed(1)}</span>
            <StarRating value={average} />
            <span className="mono-xs">{count} {count === 1 ? "rating" : "ratings"}</span>
          </div>
        )}
      </div>

      <ReviewForm productId={productId} onReviewed={() => setReload((n) => n + 1)} />

      {!loaded ? (
        <VinylLoader label="Loading reviews…" size={64} />
      ) : state.error ? (
        <div className="page-message error" role="alert">
          <p>{state.error.status === 0 ? state.error.message : "Couldn't load the reviews."}</p>
          <button type="button" className="link" onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>
      ) : reviews.length === 0 ? (
        <p className="muted reviews-empty">
          {count > 0 ? "No written comments yet." : "No reviews yet. Customers can review a product after it is delivered."}
        </p>
      ) : (
        <ul className="review-list">
          {reviews.map((r) => (
            <li key={r.id} className="review-item">
              <div className="review-item-head">
                {r.rating != null && <StarRating value={r.rating} />}
                <span className="review-author">{r.user_name}</span>
                {formatDate(r.created_at) && <span className="mono-xs">{formatDate(r.created_at)}</span>}
              </div>
              {r.comment && <p className="review-comment">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
