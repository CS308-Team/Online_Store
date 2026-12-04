import { NavLink, Outlet } from "react-router-dom";

// Only pages that exist are listed.
const MANAGER_LINKS = [
  { to: "/product-manager", label: "Overview", end: true },
  { to: "/product-manager/deliveries", label: "Deliveries" },
  { to: "/product-manager/products", label: "Products" },
  { to: "/product-manager/invoices", label: "Invoices" }, // SHOP-173
  { to: "/product-manager/categories", label: "Categories" }, // SHOP-179
  { to: "/product-manager/reviews", label: "Comments" },
];

export default function ManagerLayout() {
  return (
    <div className="manager">
      <nav className="manager-sidebar" aria-label="Manager panel">
        <span className="mono-xs manager-sidebar-title">Product manager</span>
        {MANAGER_LINKS.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.end} className="manager-link mono">
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="manager-content">
        <Outlet />
      </div>
    </div>
  );
}
