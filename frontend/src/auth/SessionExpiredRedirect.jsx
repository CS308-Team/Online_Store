import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./useAuth";

// SHOP-336: when the session expires, go to the login page from any page (also public ones),
// with a note there and a way back to where the user was.
export default function SessionExpiredRedirect() {
  const { auth, sessionExpired } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!sessionExpired || auth || location.pathname === "/login") return;
    navigate("/login", { replace: true, state: { from: location, expired: true } });
  }, [sessionExpired, auth, location, navigate]);

  return null;
}
