import { startTransition } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { useCart } from "../cart/useCart";
import { usePendingReviewCount } from "../reviews/usePendingReviewCount";
import { useWishlist } from "../wishlist/useWishlist";
import { ROLE_LABEL, homePathFor, menuFor } from "../auth/roles";
import wordmarkUrl from "../assets/brand/wordmark.svg";
import SearchBar from "./SearchBar";
import CategoryMenu from "./CategoryMenu";
import NotificationMenu from "./NotificationMenu";

// Top bar of the site: logo, search bar (SHOP-98), log in / log out (SHOP-108).
export default function Header() {
  const { auth, logout } = useAuth();
  const { count } = useCart();
  const wishlistCount = useWishlist().count; // SHOP-274
  // the shop (cart) is for guests and customers; staff roles only see their panels
  const shopper = !auth || auth.role === "Customer";
  // SHOP-189: comments waiting for approval, shown next to "Comments" for product managers
  const pendingReviews = usePendingReviewCount(auth?.role === "Product Manager" ? auth.token : null);
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const urlQuery = location.pathname === "/search" ? params.get("q") ?? "" : "";

  // SHOP-370: the router changes pages in a transition, so logging out in the same
  // transition shows the home page and the logged-out header together. Otherwise the
  // route guard of the page being left sends the user to the login page first, with
  // that page saved as the return page for whoever logs in next.
  const handleLogout = () => {
    startTransition(() => {
      navigate("/", { replace: true });
      logout();
    });
  };

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link to={auth ? homePathFor(auth.role) : "/"} className="brand" aria-label="Kozalak home">
          <img src={wordmarkUrl} alt="Kozalak" className="brand-wordmark" />
        </Link>

        <SearchBar key={urlQuery} initialQuery={urlQuery} />

        <nav className="header-actions" aria-label="Account">
          {shopper && (
            <NavLink to="/cart" className="mono header-menu-link header-cart"
              aria-label={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}>
              Cart{count > 0 && <span className="header-cart-count">{count}</span>}
            </NavLink>
          )}
          {auth ? (
            <>
              {menuFor(auth.role).map((item) => {
                const badge = item.badge === "pendingReviews" ? pendingReviews : 0;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className="mono header-menu-link header-cart"
                    aria-label={badge ? `${item.label}, ${badge} waiting for approval` : undefined}>
                    {item.label}{badge > 0 && <span className="header-cart-count">{badge}</span>}
                  </NavLink>
                );
              })}
              {auth.role === "Customer"
                ? <>
                    {/* SHOP-277: wish list discount notifications */}
                    <NotificationMenu token={auth.token} />
                    {/* SHOP-274: wish list page, with how many products are saved */}
                    <NavLink to="/wishlist" className="mono header-menu-link header-cart"
                      aria-label={wishlistCount ? `Wish list, ${wishlistCount} ${wishlistCount === 1 ? "product" : "products"}` : "Wish list"}>
                      Wish list{wishlistCount > 0 && <span className="header-cart-count">{wishlistCount}</span>}
                    </NavLink>
                    <NavLink to="/orders" className="mono header-menu-link">Orders</NavLink>
                    <NavLink to="/profile" className="mono header-menu-link">Profile</NavLink>
                  </>
                : <span className="mono-xs header-role">{ROLE_LABEL[auth.role] ?? auth.role}</span>}
              <button type="button" className="link" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <>
              <Link to="/login" className="link">Log in</Link>
              <Link to="/register" className="btn btn-sm">Sign up</Link>
            </>
          )}
        </nav>
      </div>
      <CategoryMenu />
    </header>
  );
}
