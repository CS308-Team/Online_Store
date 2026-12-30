import { formatPrice } from "../utils/format";
import { formatRate, isDiscounted } from "../utils/price";

// SHOP-270: a product's price for customers. During a discount the price from
// before it is shown crossed out next to the price they pay now.
export default function Price({ product, className = "" }) {
  if (!isDiscounted(product)) {
    return <span className={className}>{formatPrice(product.price)}</span>;
  }
  const rate = formatRate(product.discount_rate);
  return (
    <span className={`price price-discounted ${className}`.trim()}>
      <span className="visually-hidden">
        {`Now ${formatPrice(product.price)}, ${rate}% off, was ${formatPrice(product.original_price)}`}
      </span>
      <span aria-hidden="true" className="price-now">{formatPrice(product.price)}</span>
      <s aria-hidden="true" className="price-was">{formatPrice(product.original_price)}</s>
      <span aria-hidden="true" className="tag price-off">−{rate}%</span>
    </span>
  );
}
