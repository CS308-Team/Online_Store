import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listNotifications, markNotificationRead } from "../api/notifications";
import { useUnreadCount } from "../notifications/useUnreadCount";
import { isMissingEndpoint } from "../utils/apiErrors";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

// "20 Dec, 14:03"; an unreadable date shows nothing
export function formatNotificationDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateFormatter.format(date);
}

const isUnread = (n) => !n.is_read;

// SHOP-277: the customer's notifications in the header. The badge shows the unread
// count; the list opens on click. Opening a notification marks it read and goes to
// the product (requirement 11: a product in the wish list was discounted).
export default function NotificationMenu({ token }) {
  const navigate = useNavigate();
  const { count, setCount, refresh } = useUnreadCount(token);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ loading: false, items: [], error: null });
  const [reload, setReload] = useState(0);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setState((st) => ({ ...st, loading: true, error: null }));
    listNotifications(token)
      .then((items) => {
        if (!active) return;
        const list = Array.isArray(items) ? items : [];
        setState({ loading: false, items: list, error: null });
        setCount(list.filter(isUnread).length);
      })
      .catch((error) => active && setState({ loading: false, items: [], error }));
    return () => { active = false; };
  }, [open, token, reload, setCount]);

  // Escape or a click outside closes the list
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    };
    const onClick = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  const markRead = async (notification) => {
    if (!isUnread(notification)) return;
    setState((st) => ({ ...st, items: st.items.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n)) }));
    setCount((c) => Math.max(0, c - 1));
    try {
      await markNotificationRead(notification.id, token);
    } catch {
      refresh(); // the badge shows the real number again
    }
  };

  const openNotification = (notification) => {
    markRead(notification);
    setOpen(false);
    if (notification.product_id != null) navigate(`/products/${notification.product_id}`);
  };

  const markAllRead = () => state.items.filter(isUnread).forEach(markRead);

  const errorText = state.error && (state.error.status === 0 ? state.error.message
    : isMissingEndpoint(state.error) ? "Notifications are not available yet."
    : "Couldn't load your notifications.");
  const unreadInList = state.items.some(isUnread);

  return (
    <div className="notify" ref={rootRef}>
      <button type="button" ref={buttonRef} className="mono header-menu-link header-cart notify-button"
              aria-expanded={open} aria-controls="notify-panel" aria-haspopup="true"
              aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
              onClick={() => setOpen((o) => !o)}>
        Notifications{count > 0 && <span className="header-cart-count">{count}</span>}
      </button>

      {open && (
        <div id="notify-panel" className="card notify-panel" role="region" aria-label="Notifications">
          <div className="notify-head">
            <span className="mono-xs">Notifications</span>
            {unreadInList && (
              <button type="button" className="link mono-xs" onClick={markAllRead}>Mark all as read</button>
            )}
          </div>

          {state.loading ? (
            <p className="muted notify-empty">Loading…</p>
          ) : state.error ? (
            <div className="notify-empty">
              <p className="muted">{errorText}</p>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReload((n) => n + 1)}>Try again</button>
            </div>
          ) : state.items.length === 0 ? (
            <p className="muted notify-empty">
              No notifications yet. You will see one here when a product in your wish list gets a discount.
            </p>
          ) : (
            <ul className="notify-list">
              {state.items.map((n) => (
                <li key={n.id} className={isUnread(n) ? "notify-item notify-unread" : "notify-item"}>
                  <button type="button" className="notify-open" onClick={() => openNotification(n)}>
                    {isUnread(n) && <span className="visually-hidden">Unread: </span>}
                    <span className="notify-message">{n.message}</span>
                    <span className="mono-xs notify-date">{formatNotificationDate(n.created_at)}</span>
                  </button>
                  {isUnread(n) && (
                    <button type="button" className="link mono-xs notify-mark" onClick={() => markRead(n)}
                            aria-label={`Mark as read: ${n.message}`}>
                      Mark as read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
