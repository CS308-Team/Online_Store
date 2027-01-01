import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { claimChat, getSupportChats } from "../api/chat";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";

// SHOP-295: the support agent's home (/support): chats waiting for an agent, longest waiting first.
// "Claim" takes a chat (only one agent can, backend SHOP-298) and opens it (SHOP-296).
// "My chats" lists the agent's open chats. The list refreshes itself every few seconds.
const REFRESH_MS = 5000;

export default function SupportChatsPage() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState("waiting"); // waiting | mine
  const [state, setState] = useState({ key: null, chats: [], error: null });
  const [reload, setReload] = useState(0);
  const [claiming, setClaiming] = useState(null);
  const [notice, setNotice] = useState("");
  const latestRequest = useRef(0);
  const key = `${view}:${reload}`;

  useEffect(() => {
    const load = () => {
      const request = ++latestRequest.current;
      getSupportChats(auth.token, view)
        .then((chats) => latestRequest.current === request &&
          setState({ key, chats: Array.isArray(chats) ? chats : [], error: null }))
        .catch((error) => {
          if (latestRequest.current !== request) return;
          if (error.status === 401) logout();
          else setState({ key, chats: [], error });
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [auth.token, view, key, logout]);

  const claim = async (chat) => {
    setClaiming(chat.id);
    setNotice("");
    try {
      await claimChat(chat.id, auth.token);
      navigate(`/support/chats/${chat.id}`);
    } catch (error) {
      setClaiming(null);
      if (error.status === 401) return logout();
      setNotice(error.status === 409 ? "Another agent has already taken this chat." : "Couldn't claim the chat. Please try again.");
      setReload((n) => n + 1);
    }
  };

  const loading = state.key === null || (state.key.split(":")[0] !== view);
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Live chats</h1>
        <div className="segmented" role="tablist" aria-label="Chats">
          <button type="button" role="tab" aria-selected={view === "waiting"} className={"btn btn-sm" + (view === "waiting" ? "" : " btn-ghost")}
                  onClick={() => setView("waiting")}>Waiting</button>
          <button type="button" role="tab" aria-selected={view === "mine"} className={"btn btn-sm" + (view === "mine" ? "" : " btn-ghost")}
                  onClick={() => setView("mine")}>My chats</button>
        </div>
      </div>
      {notice && <p className="form-alert" role="alert">{notice}</p>}

      {loading ? <VinylLoader label="Loading chats…" />
        : state.error ? <ErrorState message="Couldn't load the chats. Please try again." onRetry={() => setReload((n) => n + 1)} />
        : state.chats.length === 0 ? (
          <div className="card empty-state">
            <h3>{view === "waiting" ? "No one is waiting." : "You have no open chats."}</h3>
            <p className="muted">{view === "waiting" ? "New chats appear here by themselves." : "Claim a waiting chat to start helping."}</p>
          </div>
        ) : (
          <ul className="support-chat-list">
            {state.chats.map((chat) => (
              <li key={chat.id} className="card support-chat-item">
                <div className="support-chat-body">
                  <span className="mono-xs">Chat #{chat.id} · {chat.is_guest ? "Guest" : "Customer"}</span>
                  <strong>{chat.customer_name ?? "Guest"}</strong>
                  <p className="muted support-chat-last">{chat.last_message ?? "No messages yet"}</p>
                  <span className="mono-xs muted">{waitingText(chat)}</span>
                </div>
                {chat.status === "waiting" ? (
                  <button type="button" className="btn btn-sm" onClick={() => claim(chat)} disabled={claiming === chat.id}
                          aria-label={`Claim chat ${chat.id}`}>
                    {claiming === chat.id ? "Claiming…" : "Claim"}
                  </button>
                ) : (
                  <Link to={`/support/chats/${chat.id}`} className="btn btn-sm btn-ghost" aria-label={`Open chat ${chat.id}`}>Open</Link>
                )}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

// "Waiting 4 min" for the queue, "Claimed 10 min ago" for my chats
function waitingText(chat) {
  const since = chat.status === "waiting" ? chat.created_at : chat.claimed_at;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 60000));
  if (Number.isNaN(minutes)) return "";
  const time = minutes < 1 ? "less than a minute" : `${minutes} min`;
  return chat.status === "waiting" ? `Waiting ${time}` : `Claimed ${time} ago`;
}
