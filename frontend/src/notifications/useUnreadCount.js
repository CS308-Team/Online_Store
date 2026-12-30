import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { countUnreadNotifications } from "../api/notifications";

// How often the badge asks again while the page stays open
export const UNREAD_POLL_MS = 60000;

// SHOP-277: number on the notification badge. Asked again when the page changes,
// every minute, and when the tab comes back into view. Pass the token only for
// customers; for everyone else it stays 0 and sends nothing.
export function useUnreadCount(token) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  const latestRequest = useRef(0);

  const refresh = useCallback(() => {
    if (!token) return;
    const request = ++latestRequest.current;
    countUnreadNotifications(token)
      .then((r) => latestRequest.current === request && setCount(Number(r?.unread) || 0))
      .catch(() => {}); // the menu still works without a number
  }, [token]);

  useEffect(() => { refresh(); }, [refresh, pathname]);

  useEffect(() => {
    if (!token) return undefined;
    const timer = setInterval(refresh, UNREAD_POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [token, refresh]);

  return { count: token ? count : 0, setCount, refresh };
}
