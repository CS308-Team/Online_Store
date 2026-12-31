// SHOP-348: the number next to a header link (cart, wish list, notifications...).
// The number is shown; a screen reader hears the whole phrase instead, so the link
// reads "Wish list, 2 products" while the visible text stays "Wish list 2".
// When count is 0 only `empty` is read (if given) and nothing is shown.
export default function HeaderCount({ count, one, many, empty }) {
  if (!count) return empty ? <span className="visually-hidden">, {empty}</span> : null;
  return (
    <>
      <span className="header-cart-count" aria-hidden="true">{count}</span>
      <span className="visually-hidden">{`, ${count} ${count === 1 ? one : many}`}</span>
    </>
  );
}
