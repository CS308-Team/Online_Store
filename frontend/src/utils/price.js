// A product is on discount while the backend keeps its price from before the discount
export function isDiscounted(product) {
  return product?.original_price != null && Number(product?.discount_rate) > 0
    && Number(product.original_price) > Number(product.price);
}

// "20" for 20.00, "12.5" for 12.50
export function formatRate(rate) {
  return String(Number(rate));
}
