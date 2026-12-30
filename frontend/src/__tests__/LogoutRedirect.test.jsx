import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider } from "../auth/AuthContext";
import RoleRoute from "../auth/RoleRoute";
import { isStaffPath } from "../auth/roles";
import { CartProvider } from "../cart/CartContext";
import Header from "../components/Header";
import LoginPage from "../pages/LoginPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const b64 = (obj) => btoa(JSON.stringify(obj)).replace(/=+$/, "");
const tokenFor = (role, sub) => `${b64({ alg: "HS256" })}.${b64({ sub, role, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

function mockApi() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const path = String(url).replace("/api", "").split("?")[0];
    if (path === "/login" && options.method === "POST") {
      return json(200, { access_token: tokenFor("Customer", "1"), token_type: "bearer", role: "Customer" });
    }
    if (path === "/notifications/unread/count") return json(200, { unread: 0 });
    if (path === "/cart") return json(200, { items: [] });
    if (path === "/categories") return json(200, []);
    return json(200, []);
  });
}

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

const renderApp = (path) => render(
  <AuthProvider>
    <CartProvider>
      <MemoryRouter initialEntries={[path]}>
        <Header />
        <Where />
        <Routes>
          <Route path="/" element={<p>store home</p>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forbidden" element={<p>forbidden page</p>} />
          <Route element={<RoleRoute allowed={["Sales Manager"]} />}>
            <Route path="/sales/prices" element={<p>sales prices</p>} />
          </Route>
          <Route element={<RoleRoute allowed={["Product Manager"]} />}>
            <Route path="/product-manager/products" element={<p>product list</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </CartProvider>
  </AuthProvider>
);

const signIn = () => {
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "customer@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Test1234" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
};

describe("isStaffPath", () => {
  it("knows the pages that belong to staff roles", () => {
    expect(isStaffPath("/sales")).toBe(true);
    expect(isStaffPath("/sales/prices")).toBe(true);
    expect(isStaffPath("/product-manager/products/5/edit")).toBe(true);
    expect(isStaffPath("/support")).toBe(true);
    expect(isStaffPath("/salesforce")).toBe(false);
    expect(isStaffPath("/checkout")).toBe(false);
    expect(isStaffPath("/")).toBe(false);
  });
});

describe("Logging out of a manager page (SHOP-370)", () => {
  it("goes to the store home page, not to the login page", async () => {
    mockApi();
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: tokenFor("Sales Manager", "2"), role: "Sales Manager" }));
    renderApp("/sales/prices");
    expect(screen.getByText("sales prices")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/"));
    expect(screen.getByText("store home")).toBeTruthy();
  });

  it("lets the next customer land on the store, not on the manager's page", async () => {
    mockApi();
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: tokenFor("Product Manager", "3"), role: "Product Manager" }));
    renderApp("/product-manager/products");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await screen.findByText("store home");

    fireEvent.click(screen.getByRole("link", { name: "Log in" }));
    await screen.findByLabelText("E-mail");
    signIn();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/"));
    expect(screen.queryByText("forbidden page")).toBeNull();
  });

  it("never sends a customer back to a staff page saved as the return page", async () => {
    mockApi();
    render(
      <AuthProvider>
        <CartProvider>
          <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: { pathname: "/sales/prices" } } }]}>
            <Where />
            <Routes>
              <Route path="/" element={<p>store home</p>} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/sales/prices" element={<p>sales prices</p>} />
            </Routes>
          </MemoryRouter>
        </CartProvider>
      </AuthProvider>
    );
    signIn();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/"));
  });
});
