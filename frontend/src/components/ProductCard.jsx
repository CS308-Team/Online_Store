import { Link } from "react-router-dom";
import { stockLabel } from "../utils/stock";
import Price from "./Price";
import RecordArt from "./RecordArt";
import StarRating from "./StarRating";
import WishlistButton from "./WishlistButton";

// Product card used in search results and on category pages.
// Products that are out of stock are still listed, marked "Out of stock".
// SHOP-366: the number is shown only when few are left ("Only 3 left").
export default function ProductCard({ product }) {
  const stock = stockLabel(product.quantity_in_stock);
  const reviews = Number(product.review_count ?? 0);
  return (
    <div className="product-card-wrap">
    <Link to={`/products/${product.id}`} className="card product-card">
      <div className="product-card-art"><RecordArt seed={product.id} /></div>
      <div className="product-card-body">
        <span className="mono-xs">{product.category ?? product.model}</span>
        <h3 className="product-card-title">{product.name}</h3>
        {/* SHOP-187: average rating from the product list (backend SHOP-239) */}
        {reviews > 0
          ? <StarRating value={product.average_rating} count={reviews} />
          : <span className="mono-xs product-card-norating">No ratings yet</span>}
        <div className="product-card-meta">
          <Price product={product} className="product-card-price" />
          <span className={"mono-xs " + stock.className}>{stock.text}</span>
        </div>
      </div>
    </Link>
    {/* SHOP-273: the heart (wish list) sits on the corner of the card, outside the product link */}
    <WishlistButton product={product} compact />
    </div>
  );
}
