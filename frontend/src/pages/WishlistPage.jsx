import { useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../cart/useCart";
import ErrorState from "../components/ErrorState";
import Price from "../components/Price";
import RecordArt from "../components/RecordArt";
import VinylLoader from "../components/VinylLoader";
import { stockLabel } from "../utils/stock";
import { useWishlist } from "../wishlist/useWishlist";

// SHOP-274: the customer's wish list page (/wishlist).
// Each saved product can go to the cart or be removed. If one is discounted,
// the customer gets a notification (backend SHOP-278, bell in the header SHOP-277).
export default function WishlistPage() {
  const wishlist = useWishlist();

  if (wishlist.loading) return <section className="page"><VinylLoader label="Loading your wish list…" /></section>;
  if (wishlist.error) {
    return <ErrorState message="Couldn't load your wish list. Please try again." onRetry={wishlist.reload} />;
  }

  const { items } = wishlist;
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Your wish list</h1>
        <span className="mono-xs" role="status">{items.length} {items.length === 1 ? "product" : "products"}</span>
      </div>

      {items.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">Nothing saved yet</span>
          <h2>Your wish list is empty.</h2>
          <p className="muted">Tap the heart on a product to save it here. If its price drops, we'll let you know.</p>
          <Link to="/" className="btn btn-ghost">Browse products</Link>
        </div>
      ) : (
        <ul className="wishlist-list">
          {items.map((product) => <WishlistItem key={product.id} product={product} />)}
        </ul>
      )}
    </section>
  );
}

function WishlistItem({ product }) {
  const wishlist = useWishlist();
  const cart = useCart();
  const [message, setMessage] = useState("");
  const [removing, setRemoving] = useState(false);
  const stock = Number(product.quantity_in_stock ?? 0);
  const label = stockLabel(stock);
  const canAdd = stock - cart.quantityOf(product.id) > 0;

  const addToCart = () => {
    cart.addItem(product.id, 1, stock); // the cart never holds more than the stock (SHOP-115)
    setMessage("Added to your cart.");
  };

  const remove = async () => {
    setRemoving(true);
    setMessage("");
    try {
      await wishlist.remove(product);
    } catch (err) {
      setRemoving(false);
      setMessage(err.status === 0 ? err.message : "Couldn't remove it. Please try again.");
    }
  };

  return (
    <li className="card wishlist-item">
      <Link to={`/products/${product.id}`} className="wishlist-item-art" tabIndex={-1} aria-hidden="true">
        <RecordArt seed={product.id} />
      </Link>
      <div className="wishlist-item-body">
        <span className="mono-xs">{product.category ?? product.model}</span>
        <Link to={`/products/${product.id}`} className="wishlist-item-name">{product.name}</Link>
        <Price product={product} className="product-card-price" />
        <span className={"mono-xs " + label.className}>{label.text}</span>
      </div>
      <div className="wishlist-item-actions">
        <button type="button" className="btn btn-sm" onClick={addToCart} disabled={!canAdd}
          aria-label={`${stock > 0 && !canAdd ? "All in your cart" : "Add to cart"}, ${product.name}`}>
          {stock > 0 && !canAdd ? "All in your cart" : "Add to cart"}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={remove} disabled={removing}
          aria-label={`Remove ${product.name} from wish list`}>
          Remove
        </button>
        {message && <span className="mono-xs" role="status">{message}</span>}
      </div>
    </li>
  );
}
