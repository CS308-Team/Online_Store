// Role names from the backend's roles table (database/02_seed.sql) and
// the home page each role opens after login (SHOP-109).
export const ROLE_HOME = {
  "Customer": "/",
  "Sales Manager": "/sales",
  "Product Manager": "/product-manager",
  "Support Agent": "/support",
};

export const ROLE_LABEL = {
  "Customer": "Customer",
  "Sales Manager": "Sales manager",
  "Product Manager": "Product manager",
  "Support Agent": "Support agent",
};

export const homePathFor = (role) => ROLE_HOME[role] ?? "/";

// SHOP-370: pages under a staff role's home ("/sales", "/product-manager", "/support")
// belong to that role, so a customer is never sent there after logging in.
const STAFF_HOMES = Object.entries(ROLE_HOME).filter(([role]) => role !== "Customer").map(([, path]) => path);
export const isStaffPath = (path) =>
  typeof path === "string" && STAFF_HOMES.some((home) => path === home || path.startsWith(`${home}/`) || path.startsWith(`${home}?`));

// extra header links for each role; guests and customers only see the shop
export const ROLE_MENU = {
  "Sales Manager": [{ to: "/sales", label: "Sales dashboard" }],
  "Product Manager": [
    { to: "/product-manager", label: "Product dashboard", end: true },
    { to: "/product-manager/deliveries", label: "Deliveries" },
    { to: "/product-manager/reviews", label: "Comments", badge: "pendingReviews" }, // SHOP-188, SHOP-189
  ],
  "Support Agent": [{ to: "/support", label: "Live chats" }], // SHOP-295
};

export const menuFor = (role) => ROLE_MENU[role] ?? [];
