import { useCallback, useEffect, useState } from "react";
import { SESSION_EXPIRED } from "../api/client";
import { AuthContext } from "./context";
import { decodeToken, isExpired } from "./token";

// SHOP-108: The JWT is saved to localStorage on login and removed on logout.
// The session survives a page refresh; an expired token is not loaded and the
// user is logged out automatically when the token expires.
const STORAGE_KEY = "kozalak.auth";

function readStoredAuth() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved?.token) return null;
    const payload = decodeToken(saved.token);
    if (isExpired(payload)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { token: saved.token, role: saved.role ?? payload.role, userId: payload.sub, exp: payload.exp };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);
  // SHOP-336: true after the session ended by itself (token expired or refused), until the next login
  const [sessionExpired, setSessionExpired] = useState(false);

  const login = useCallback(({ access_token, role }) => {
    const payload = decodeToken(access_token);
    const next = { token: access_token, role: role ?? payload?.role, userId: payload?.sub, exp: payload?.exp };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: next.token, role: next.role }));
    } catch {
      /* storage blocked: the session only lasts in this tab */
    }
    setAuth(next);
    setSessionExpired(false);
    return next;
  }, []);

  const logout = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    setAuth(null);
  }, []);

  // SHOP-336: the session ended without the user logging out → log out and say why on the login page
  const expire = useCallback(() => {
    logout();
    setSessionExpired(true);
  }, [logout]);

  // Log out automatically when the token expires
  useEffect(() => {
    if (!auth?.exp) return;
    const ms = Math.max(0, auth.exp * 1000 - Date.now());
    const timer = setTimeout(expire, Math.min(ms, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [auth, expire]);

  // ...or as soon as the backend refuses the token (api/client.js sends this event on a 401)
  useEffect(() => {
    const onExpired = () => { if (auth) expire(); };
    window.addEventListener(SESSION_EXPIRED, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, [auth, expire]);

  // Keep this tab in sync when the user logs in or out in another tab
  useEffect(() => {
    const onStorage = (e) => { if (e.key === STORAGE_KEY) setAuth(readStoredAuth()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), login, logout, sessionExpired }}>
      {children}
    </AuthContext.Provider>
  );
}
