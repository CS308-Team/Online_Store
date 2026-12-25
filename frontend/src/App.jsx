import { Route, Routes } from "react-router-dom";
import RoleRoute from "./auth/RoleRoute";
import Header from "./components/Header";
import ManagerLayout from "./components/ManagerLayout";
import CartPage from "./pages/CartPage";
import CategoryManagerPage from "./pages/CategoryManagerPage";
import CategoryPage from "./pages/CategoryPage";
import CheckoutPage from "./pages/CheckoutPage";
import DeliveryListPage from "./pages/DeliveryListPage";
import DiscountPage from "./pages/DiscountPage";
import ForbiddenPage from "./pages/ForbiddenPage";
import HomePage from "./pages/HomePage";
import InvoiceListPage from "./pages/InvoiceListPage";
import InvoicePage from "./pages/InvoicePage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import OrderHistoryPage from "./pages/OrderHistoryPage";
import PendingReviewsPage from "./pages/PendingReviewsPage";
import PriceListPage from "./pages/PriceListPage";
import ProfilePage from "./pages/ProfilePage";
import ProductDetailPage from "./pages/ProductDetailPage";
import ProductFormPage from "./pages/ProductFormPage";
import ProductStockPage from "./pages/ProductStockPage";
import RegisterPage from "./pages/RegisterPage";
import RoleHomePage from "./pages/RoleHomePage";
import SearchPage from "./pages/SearchPage";
import WishlistPage from "./pages/WishlistPage";

// Sales manager pages that exist so far, linked from the sales dashboard
const SALES_LINKS = [
  { to: "/sales/prices", label: "Prices", text: "Set the price of new products and change existing prices." },
  { to: "/sales/discounts", label: "Discounts", text: "Give a discount on selected products or end one." },
];

export default function App() {
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/category/:name" element={<CategoryPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route element={<RoleRoute allowed={["Customer"]} />}>
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/invoice/:orderId" element={<InvoicePage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/orders" element={<OrderHistoryPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
          </Route>
          <Route element={<RoleRoute allowed={["Sales Manager"]} />}>
            <Route path="/sales" element={<RoleHomePage title="Sales dashboard"
              description="Prices, discounts and invoices will appear here." links={SALES_LINKS} />} />
            <Route path="/sales/prices" element={<PriceListPage />} />
            <Route path="/sales/discounts" element={<DiscountPage />} />
          </Route>
          <Route element={<RoleRoute allowed={["Product Manager"]} />}>
            <Route element={<ManagerLayout />}>
              <Route path="/product-manager" element={<RoleHomePage title="Product dashboard"
                description="Stock, the delivery list and review approvals will appear here." />} />
              <Route path="/product-manager/deliveries" element={<DeliveryListPage />} />
              <Route path="/product-manager/products" element={<ProductStockPage />} />
              <Route path="/product-manager/products/new" element={<ProductFormPage />} />
              <Route path="/product-manager/products/:id/edit" element={<ProductFormPage />} />
              <Route path="/product-manager/invoices" element={<InvoiceListPage />} />
              <Route path="/product-manager/categories" element={<CategoryManagerPage />} />
              <Route path="/product-manager/reviews" element={<PendingReviewsPage />} />
            </Route>
          </Route>
          <Route element={<RoleRoute allowed={["Support Agent"]} />}>
            <Route path="/support" element={<RoleHomePage title="Support dashboard"
              description="Customer support requests will appear here." />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}
