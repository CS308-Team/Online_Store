import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import App from "../App";
import appSource from "../App.jsx?raw";
import { AuthProvider } from "../auth/AuthContext";
import { CartProvider } from "../cart/CartContext";
import { WishlistProvider } from "../wishlist/WishlistContext";

// SHOP-340: every admin page opens only for its own role (requirement 17).
// The backend checks every request too; this keeps the pages themselves separate.

const ROLES = ["Customer", "Product Manager", "Sales Manager", "Support Agent"];

// Every admin page in App.jsx and the only role that may open it. Paths with
// parameters use a sample value. The last test fails if App.jsx gets an admin
// page that is not listed here, so a new page cannot skip this check.
const ADMIN_PAGES = [
  ["/product-manager", "Product Manager"],
  ["/product-manager/deliveries", "Product Manager"],
  ["/product-manager/products", "Product Manager"],
  ["/product-manager/products/new", "Product Manager"],
  ["/product-manager/products/5/edit", "Product Manager"],
  ["/product-manager/invoices", "Product Manager"],
  ["/product-manager/categories", "Product Manager"],
  ["/product-manager/reviews", "Product Manager"],
  ["/sales", "Sales Manager"],
  ["/sales/prices", "Sales Manager"],
  ["/sales/discounts", "Sales Manager"],
  ["/sales/invoices", "Sales Manager"],
  ["/sales/revenue", "Sales Manager"],
  ["/sales/refunds", "Sales Manager"],
  ["/support", "Support Agent"],
  ["/support/chats/5", "Support Agent"],
];

const b64 = (obj) => btoa(JSON.stringify(obj)).replace(/=+$/, "");
const tokenFor = (role) => `${b64({ alg: "HS256" })}.${b64({ sub: "7", role, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

beforeEach(() => {
  // Every page may load data; an empty answer is enough to see which page opened
  vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function openAs(role, path) {
  if (role) localStorage.setItem("kozalak.auth", JSON.stringify({ token: tokenFor(role), role }));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <App />
            <Where />
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}
const where = () => screen.getByTestId("where").textContent;

describe("Admin pages are guarded by role (SHOP-340)", () => {
  describe.each(ADMIN_PAGES)("%s", (path, owner) => {
    it(`opens for the ${owner}`, async () => {
      openAs(owner, path);
      await waitFor(() => expect(where()).toBe(path));
      expect(screen.queryByText("You don't have access to this page")).toBeNull();
    });

    it.each(ROLES.filter((r) => r !== owner))("shows Forbidden to the %s", async (role) => {
      openAs(role, path);
      await waitFor(() => expect(where()).toBe("/forbidden"));
      expect(screen.getByText("You don't have access to this page")).toBeTruthy();
    });

    it("sends a guest to the login page", async () => {
      openAs(null, path);
      await waitFor(() => expect(where()).toBe("/login"));
    });
  });

  it("lists every admin page that App.jsx has", () => {
    const declared = [...appSource.matchAll(/path="(\/(?:product-manager|sales|support)[^"]*)"/g)].map((m) => m[1]);
    const sample = (p) => p.replace(":id", "5");
    expect(declared.map(sample).sort()).toEqual(ADMIN_PAGES.map(([p]) => p).sort());
  });
});
