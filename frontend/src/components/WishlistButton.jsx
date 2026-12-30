import { useContext, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { useWishlist } from "../wishlist/useWishlist";

// SHOP-273: heart button on product cards (compact) and on the product page.
// Guests are sent to the login page; staff roles don't see it.
export default function WishlistButton({ product, compact = false }) {
  const auth = useContext(AuthContext)?.auth ?? null;
  const wishlist = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (auth && auth.role !== "Customer") return null;
  if (auth && !wishlist.enabled) return null; // no wish list available here

  const saved = wishlist.has(product.id);
  const text = saved ? "In your wish list" : "Add to wish list";

  const onClick = async (e) => {
    e.preventDefault(); // on a card the button sits on top of the product link
    e.stopPropagation();
    if (!auth) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (saved) await wishlist.remove(product);
      else await wishlist.add(product);
    } catch (err) {
      setError(err.status === 0 ? err.message : "Couldn't update your wish list. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={compact ? "wishlist-heart-wrap" : "wishlist-full-wrap"}>
      <button
        type="button"
        className={(compact ? "wishlist-heart" : "btn btn-ghost wishlist-btn") + (saved ? " is-on" : "")}
        aria-pressed={saved}
        aria-label={compact ? `Wish list: ${product.name}` : undefined}
        title={text}
        onClick={onClick}
        disabled={busy || wishlist.loading}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.9 0 6 4 4.5 7.3C19.5 16.4 12 21 12 21z" />
        </svg>
        {!compact && <span>{text}</span>}
      </button>
      {error && <span className="field-error wishlist-error" role="alert">{error}</span>}
    </span>
  );
}
