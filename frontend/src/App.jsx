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
import RefundRequestsPage from "./pages/RefundRequestsPage";
import RegisterPage from "./pages/RegisterPage";
import RoleHomePage from "./pages/RoleHomePage";
import SalesInvoicesPage from "./pages/SalesInvoicesPage";
import SalesRevenuePage from "./pages/SalesRevenuePage";
import SearchPage from "./pages/SearchPage";
import WishlistPage from "./pages/WishlistPage";
import SupportChatsPage from "./pages/SupportChatsPage";
import SupportChatPage from "./pages/SupportChatPage";
import ChatWidget from "./components/ChatWidget";
import SessionExpiredRedirect from "./auth/SessionExpiredRedirect";

// Sales manager pages that exist so far, linked from the sales dashboard
const SALES_LINKS = [
  { to: "/sales/prices", label: "Prices", text: "Set the price of new products and change existing prices." },
  { to: "/sales/discounts", label: "Discounts", text: "Give a discount on selected products or end one." },
  { to: "/sales/invoices", label: "Invoices", text: "List invoices in a date range." }, // SHOP-280
  { to: "/sales/revenue", label: "Revenue", text: "Revenue, cost and profit between two dates." }, // SHOP-284
  { to: "/sales/refunds", label: "Refunds", text: "Approve or reject customer refund requests." }, // SHOP-323
];

export default function App() {
  return (
    <>
      {/* SHOP-348: keyboard users can jump past the header */}
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main" tabIndex={-1}>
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
              description="Prices, discounts, invoices and revenue for the store." links={SALES_LINKS} />} />
            <Route path="/sales/prices" element={<PriceListPage />} />
            <Route path="/sales/discounts" element={<DiscountPage />} />
            <Route path="/sales/invoices" element={<SalesInvoicesPage />} />
            <Route path="/sales/revenue" element={<SalesRevenuePage />} />
            <Route path="/sales/refunds" element={<RefundRequestsPage />} />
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
            {/* SHOP-295, SHOP-296: the chat queue and the chat window */}
            <Route path="/support" element={<SupportChatsPage />} />
            <Route path="/support/chats/:id" element={<SupportChatPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      {/* SHOP-290: live chat on every page; SHOP-336: back to login when the session ends */}
      <ChatWidget />
      <SessionExpiredRedirect />
    </>
  );
}
