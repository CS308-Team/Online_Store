import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import { apiRequest } from "../api/client";
import { AuthProvider } from "../auth/AuthContext";
import SessionExpiredRedirect from "../auth/SessionExpiredRedirect";
import { useAuth } from "../auth/useAuth";
import { CartProvider } from "../cart/CartContext";
import LoginPage from "../pages/LoginPage";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

// A JWT whose payload says who the user is and when it expires (the signature is not checked here)
const fakeToken = (secondsLeft) => {
  const payload = btoa(JSON.stringify({ sub: "1", role: "Customer", exp: Math.floor(Date.now() / 1000) + secondsLeft }));
  return `header.${payload}.signature`;
};

function GuardedOrders({ Page }) {
  const { auth } = useAuth();
  return auth ? <Page /> : <Navigate to="/login" replace />;
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

describe("Session expiry (SHOP-336)", () => {
  const renderApp = (path, Page) => render(
    <AuthProvider>
      <CartProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<Page />} />
          </Routes>
          <SessionExpiredRedirect />
          <Where />
        </MemoryRouter>
      </CartProvider>
    </AuthProvider>
  );

  it("goes to the login page with a note when the token expires", async () => {
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: fakeToken(1), role: "Customer" }));
    renderApp("/category/Vinyl", () => <p>category page</p>);
    expect(screen.getByTestId("where").textContent).toBe("/category/Vinyl");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/login"), { timeout: 3000 });
    expect(screen.getByText("Your session has expired. Please log in again.")).toBeTruthy();
    expect(localStorage.getItem("kozalak.auth")).toBeNull();
  });

  it("also goes there when the backend refuses the token (401)", async () => {
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: fakeToken(3600), role: "Customer" }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(401, { detail: "Token expired" }));
    function Orders() {
      return <button type="button" onClick={() => apiRequest("/orders", { token: "x" }).catch(() => {})}>load</button>;
    }
    renderApp("/orders", Orders);
    fireEvent.click(screen.getByRole("button", { name: "load" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/login"));
    expect(screen.getByText("Your session has expired. Please log in again.")).toBeTruthy();
  });

  it("shows the note also when a protected page sent the user to log in first", async () => {
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: fakeToken(3600), role: "Customer" }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(401, { detail: "Token expired" }));
    // like /orders: a page that sends logged-out users to /login itself
    function Protected() {
      return <button type="button" onClick={() => apiRequest("/orders", { token: "x" }).catch(() => {})}>load</button>;
    }
    render(
      <AuthProvider><CartProvider>
        <MemoryRouter initialEntries={["/orders"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/orders" element={<GuardedOrders Page={Protected} />} />
          </Routes>
          <Where />
        </MemoryRouter>
      </CartProvider></AuthProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "load" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/login"));
    expect(screen.getByText("Your session has expired. Please log in again.")).toBeTruthy();
  });

  it("does not log anyone out for a wrong password (no token sent)", async () => {
    localStorage.setItem("kozalak.auth", JSON.stringify({ token: fakeToken(3600), role: "Customer" }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(401, { detail: "Wrong e-mail or password" }));
    function Page() {
      return <button type="button" onClick={() => apiRequest("/login", { method: "POST", body: {} }).catch(() => {})}>try</button>;
    }
    renderApp("/somewhere", Page);
    fireEvent.click(screen.getByRole("button", { name: "try" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId("where").textContent).toBe("/somewhere");
    expect(localStorage.getItem("kozalak.auth")).not.toBeNull();
  });
});

