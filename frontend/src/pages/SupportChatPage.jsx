import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { closeChat, getChatCustomer } from "../api/chat";
import { useAuth } from "../auth/useAuth";
import ChatComposer from "../chat/ChatComposer";
import ChatMessages from "../chat/ChatMessages";
import OrderStatusBadge from "../components/OrderStatusBadge";
import { useChatSocket } from "../chat/useChatSocket";
import { formatPrice } from "../utils/format";

// SHOP-296: the chat window of a claimed chat (/support/chats/:id), in real time like the customer's.
// SHOP-329, SHOP-330: files can be sent and are shown here too.
// SHOP-333: beside it, who the customer is: profile, orders with delivery status, cart, wish list.
export default function SupportChatPage() {
  const { id } = useParams();
  const { auth } = useAuth();
  const who = useMemo(() => ({ token: auth.token }), [auth.token]);
  const { connection, chat, messages, error, send, addMessage } = useChatSocket(id, who);
  const [ending, setEnding] = useState(false);
  const closed = chat.status === "closed" || connection === "ended";

  const end = async () => {
    setEnding(true);
    try { await closeChat(id, who); } catch { /* the socket says when it is closed */ }
    setEnding(false);
  };

  let status = "Connecting…";
  if (connection === "failed") status = "You can't open this chat. Claim it from the queue first.";
  else if (closed) status = "This chat has ended.";
  else if (connection === "connecting" && chat.status) status = "Connection lost. Reconnecting…";
  else if (chat.status === "waiting") status = "Waiting: claim it from the queue to answer.";
  else if (chat.status === "active") status = "You are helping this customer.";

  return (
    <section className="page support-chat-page">
      <div className="section-head">
        <h1 className="page-title">Chat #{id}</h1>
        <Link to="/support" className="btn btn-sm btn-ghost">Back to chats</Link>
      </div>
      <div className="support-chat-layout">
        <div className="card support-chat-window">
          <p className="chat-status mono-xs" role="status">{status}</p>
          <ChatMessages messages={messages} me="agent" who={who} empty="No messages yet." />
          {error && <p className="field-error" role="alert">{error}</p>}
          {!closed && connection !== "failed" && (
            <>
              <ChatComposer conversationId={id} who={who} send={send} onSent={addMessage}
                            disabled={connection !== "ready" || chat.status !== "active"} />
              <button type="button" className="link chat-end" onClick={end} disabled={ending}>End chat</button>
            </>
          )}
        </div>
        {chat.status === "active" && !closed && <CustomerPanel conversationId={id} token={auth.token} />}
      </div>
    </section>
  );
}

// SHOP-333: the customer's data for the agent (backend SHOP-334, only for the agent who claimed the chat)
function CustomerPanel({ conversationId, token }) {
  const [state, setState] = useState({ key: null, data: null, error: null });
  const key = `${conversationId}:${token}`;

  useEffect(() => {
    let cancelled = false;
    getChatCustomer(conversationId, token)
      .then((data) => !cancelled && setState({ key, data, error: null }))
      .catch((error) => !cancelled && setState({ key, data: null, error }));
    return () => { cancelled = true; };
  }, [conversationId, token, key]);

  if (state.key !== key) return <aside className="card support-customer"><p className="muted">Loading the customer…</p></aside>;
  if (state.error) return <aside className="card support-customer"><p className="field-error">Couldn't load the customer's details.</p></aside>;
  const { data } = state;
  if (data.is_guest) {
    return (
      <aside className="card support-customer" aria-label="Customer">
        <span className="mono-xs">Customer</span>
        <h2 className="support-customer-name">Guest</h2>
        <p className="muted">Not logged in, so there is no profile, order, cart or wish list to show.</p>
      </aside>
    );
  }
  const { profile, orders = [], cart = [], wishlist = [] } = data;
  return (
    <aside className="card support-customer" aria-label="Customer">
      <span className="mono-xs">Customer</span>
      <h2 className="support-customer-name">{profile?.name}</h2>
      <p className="muted">{profile?.email}</p>
      {profile?.home_address && <p className="muted">{profile.home_address}</p>}

      <h3 className="support-customer-heading">Orders ({orders.length})</h3>
      {orders.length === 0 ? <p className="muted">No orders.</p> : (
        <ul className="support-customer-list">
          {orders.map((o) => (
            <li key={o.order_id}>
              <span>Order #{o.order_id} · {formatPrice(o.total_price)}</span>
              <OrderStatusBadge status={o.status} />
            </li>
          ))}
        </ul>
      )}

      <h3 className="support-customer-heading">Cart ({cart.length})</h3>
      {cart.length === 0 ? <p className="muted">Empty.</p> : (
        <ul className="support-customer-list">
          {cart.map((item) => <li key={item.product_id}><span>{item.name}</span><span className="mono-xs">× {item.quantity}</span></li>)}
        </ul>
      )}

      <h3 className="support-customer-heading">Wish list ({wishlist.length})</h3>
      {wishlist.length === 0 ? <p className="muted">Empty.</p> : (
        <ul className="support-customer-list">
          {wishlist.map((p) => <li key={p.id}><span>{p.name}</span><span className="mono-xs">{formatPrice(p.price)}</span></li>)}
        </ul>
      )}
    </aside>
  );
}
