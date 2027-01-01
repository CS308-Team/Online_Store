import { useContext, useEffect, useMemo, useState } from "react";
import { closeChat, readGuestSession, saveGuestSession, startChat } from "../api/chat";
import { AuthContext } from "../auth/context";
import ChatComposer from "../chat/ChatComposer";
import ChatMessages from "../chat/ChatMessages";
import { useChatSocket } from "../chat/useChatSocket";

// SHOP-290: the live chat button on every page, for guests and logged-in customers.
// SHOP-291: messages are sent and received in real time (WebSocket, useChatSocket).
// A guest's chat is found again with the session id kept in this browser (api/chat.js).
// Staff roles don't see it: support agents answer from their own page (SHOP-295).
const OPEN_KEY = "kozalak.chat.open"; // the widget stays open while moving between pages
const CHAT_KEY = "kozalak.chat.current"; // and the open chat comes back after a page refresh
const readStored = (key, fallback) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const store = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };

export default function ChatWidget() {
  const auth = useContext(AuthContext)?.auth ?? null;
  const [open, setOpen] = useState(() => readStored(OPEN_KEY, false) === true);
  // the chat of the current person: { key, id } — key changes when they log in or out
  const [chat, setChat] = useState(() => ({ ...readStored(CHAT_KEY, { key: null, id: null }), error: "" }));
  const [starting, setStarting] = useState(false);
  const isStaff = auth && auth.role !== "Customer";

  const who = useMemo(
    () => (auth ? { token: auth.token } : { guestSessionId: readGuestSession() }),
    [auth],
  );
  const key = auth ? `user:${auth.userId ?? auth.token}` : "guest";
  const conversationId = chat.key === key ? chat.id : null;

  useEffect(() => { store(OPEN_KEY, open); }, [open]);
  useEffect(() => { store(CHAT_KEY, { key: chat.key, id: chat.id }); }, [chat.key, chat.id]);

  if (isStaff) return null;

  // Starts a chat, or continues the open one (the backend answers with the open chat if there is one)
  const start = async () => {
    setStarting(true);
    try {
      const result = await startChat(who);
      if (!auth) saveGuestSession(result.guest_session_id);
      setChat({ key, id: result.id, error: "" });
    } catch (err) {
      setChat({ key, id: null, error: err.status === 0 ? err.message : "Couldn't start the chat. Please try again." });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="chat-widget">
      {open && (
        <section className="card chat-panel" aria-label="Live chat">
          <header className="chat-panel-head">
            <div>
              <h2 className="chat-panel-title">Live chat</h2>
              <span className="mono-xs muted">Kozalak support</span>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)} aria-label="Minimise chat">—</button>
          </header>
          {conversationId
            ? <ChatSession key={conversationId} conversationId={conversationId}
                           who={auth ? who : { guestSessionId: readGuestSession() }}
                           onNewChat={() => setChat({ key, id: null, error: "" })} />
            : (
              <div className="chat-start">
                <p>Questions about an order or a record? Our support team answers here.</p>
                {!auth && <p className="mono-xs muted">You can chat as a guest, no account needed.</p>}
                {chat.key === key && chat.error && <p className="field-error" role="alert">{chat.error}</p>}
                <button type="button" className="btn" onClick={start} disabled={starting}>
                  {starting ? "Starting…" : "Start chat"}
                </button>
              </div>
            )}
        </section>
      )}
      <button type="button" className="btn chat-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? "Close chat" : "Chat with us"}
      </button>
    </div>
  );
}

// One open chat: status line, messages, and the message box
function ChatSession({ conversationId, who, onNewChat }) {
  const { connection, chat, messages, error, send, addMessage } = useChatSocket(conversationId, who);
  const [ending, setEnding] = useState(false);
  const closed = chat.status === "closed" || connection === "ended";

  const end = async () => {
    setEnding(true);
    try { await closeChat(conversationId, who); } catch { /* the socket tells us if it closed */ }
    setEnding(false);
  };

  let status = "Connecting…";
  if (connection === "failed") status = "This chat can't be opened.";
  else if (closed) status = "This chat has ended.";
  else if (connection === "connecting" && chat.status) status = "Connection lost. Reconnecting…";
  else if (chat.status === "waiting") status = "Waiting for a support agent…";
  else if (chat.status === "active") status = `${chat.agentName ?? "An agent"} is helping you.`;

  return (
    <div className="chat-session">
      <p className="chat-status mono-xs" role="status">{status}</p>
      <ChatMessages messages={messages} me="customer" who={who}
                    empty="Write your question below. An agent will join soon." />
      {error && <p className="field-error" role="alert">{error}</p>}
      {closed || connection === "failed" ? (
        <button type="button" className="btn btn-ghost" onClick={onNewChat}>Start a new chat</button>
      ) : (
        <>
          <ChatComposer conversationId={conversationId} who={who} send={send} onSent={addMessage}
                        disabled={connection !== "ready"} />
          <button type="button" className="link chat-end" onClick={end} disabled={ending}>End chat</button>
        </>
      )}
    </div>
  );
}
