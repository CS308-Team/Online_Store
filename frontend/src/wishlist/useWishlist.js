import { useContext } from "react";
import { WishlistContext } from "./context";

// Used when there is no WishlistProvider (some unit tests): an empty wish list that never loads
const NO_WISHLIST = {
  enabled: false, loading: false, error: null, items: [], count: 0,
  has: () => false, add: async () => {}, remove: async () => {}, reload: () => {},
};

// { enabled, loading, error, items, count, has(id), add(product), remove(product), reload() }
// enabled is true only for a logged-in customer.
export function useWishlist() {
  return useContext(WishlistContext) ?? NO_WISHLIST;
}
