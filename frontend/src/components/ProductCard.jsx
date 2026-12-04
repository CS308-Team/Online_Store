import { Link } from "react-router-dom";
import { formatPrice } from "../utils/format";
import RecordArt from "./RecordArt";
import StarRating from "./StarRating";

// Product card used in search results and on category pages.
// Products that are out of stock are still listed, marked "Out of stock".
export default function ProductCard({ product }) {
  const stock = Number(product.quantity_in_stock ?? 0);
  const reviews = Number(product.review_count ?? 0);
  return (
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
          <span className="product-card-price">{formatPrice(product.price)}</span>
          {stock > 0
            ? <span className="mono-xs text-ok">In stock: {stock}</span>
            : <span className="mono-xs text-danger">Out of stock</span>}
        </div>
      </div>
    </Link>
  );
}
