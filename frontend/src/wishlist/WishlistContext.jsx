import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addToWishlist, getWishlist, removeFromWishlist } from "../api/wishlist";
import { useAuth } from "../auth/useAuth";
import { WishlistContext } from "./context";

// SHOP-273, SHOP-274: the customer's wish list, kept in one place so the heart on every
// product card, the product page, the header count and the wish list page agree.
// It is loaded once after a customer logs in; guests and staff have no wish list.
export function WishlistProvider({ children }) {
  const { auth, logout } = useAuth();
  const token = auth?.role === "Customer" ? auth.token : null;
  // key: the token these items belong to, so another customer's list is never shown
  const [state, setState] = useState({ key: null, items: [], error: null });
  const [reload, setReload] = useState(0);
  const latestRequest = useRef(0);

  useEffect(() => {
    if (!token) return;
    const request = ++latestRequest.current;
    getWishlist(token)
      .then((items) => latestRequest.current === request &&
        setState({ key: token, items: Array.isArray(items) ? items : [], error: null }))
      .catch((error) => {
        if (latestRequest.current !== request) return;
        if (error.status === 401) logout();
        else setState({ key: token, items: [], error });
      });
  }, [token, reload, logout]);

  // Add and remove change the list at once (the heart fills right away),
  // and undo the change if the backend refuses it.
  const add = useCallback(async (product) => {
    setState((prev) => ({ ...prev, items: [product, ...prev.items.filter((p) => p.id !== product.id)] }));
    try {
      await addToWishlist(product.id, token);
    } catch (error) {
      setState((prev) => ({ ...prev, items: prev.items.filter((p) => p.id !== product.id) }));
      if (error.status === 401) logout();
      throw error;
    }
  }, [token, logout]);

  const remove = useCallback(async (product) => {
    setState((prev) => ({ ...prev, items: prev.items.filter((p) => p.id !== product.id) }));
    try {
      await removeFromWishlist(product.id, token);
    } catch (error) {
      setState((prev) => ({ ...prev, items: [product, ...prev.items.filter((p) => p.id !== product.id)] }));
      if (error.status === 401) logout();
      throw error;
    }
  }, [token, logout]);

  const value = useMemo(() => {
    const mine = token && state.key === token;
    const items = mine ? state.items : [];
    return {
      enabled: Boolean(token),
      loading: Boolean(token) && !mine,
      error: mine ? state.error : null,
      items,
      count: items.length,
      has: (productId) => items.some((p) => String(p.id) === String(productId)),
      add,
      remove,
      reload: () => { setState((prev) => ({ ...prev, key: null })); setReload((n) => n + 1); },
    };
  }, [token, state, add, remove]);

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}
