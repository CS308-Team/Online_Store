import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { getPendingReviews } from "../api/reviews";

// Fired by the pending comments page after approving or rejecting one.
export const REVIEWS_CHANGED = "kozalak:reviews-changed";

// SHOP-189: Number of comments waiting for approval, for the product manager's menu.
// Counted again when the page changes and right after a comment is approved or rejected.
// Pass the token only for product managers; for everyone else it stays 0 and sends nothing.
export function usePendingReviewCount(token) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  const [changed, setChanged] = useState(0);
  const latestRequest = useRef(0);

  useEffect(() => {
    const onChange = () => setChanged((n) => n + 1);
    window.addEventListener(REVIEWS_CHANGED, onChange);
    return () => window.removeEventListener(REVIEWS_CHANGED, onChange);
  }, []);

  useEffect(() => {
    if (!token) return;
    const request = ++latestRequest.current;
    getPendingReviews(token)
      .then((list) => latestRequest.current === request && setCount(Array.isArray(list) ? list.length : 0))
      .catch(() => {}); // the menu link still works without a number
  }, [token, pathname, changed]);

  return token ? count : 0;
}
