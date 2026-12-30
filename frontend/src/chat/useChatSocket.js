import { useCallback, useEffect, useRef, useState } from "react";
import { chatSocketUrl } from "../api/chat";

// SHOP-291 / SHOP-296: one live chat over a WebSocket (backend SHOP-294, see backend/CHAT_API.md).
//  1. open ws://…/api/chat/ws/{id} and send { type: "auth", token } (or guest_session_id)
//  2. "ready" brings the chat's status and all messages; then "message", "claimed", "closed" arrive live
//  3. if the connection drops (not because the chat ended), connect again; "ready" fills in what was missed
// who: { token } or { guestSessionId }. Returns { connection, chat, messages, error, send }.
const RETRY_MS = [1000, 2000, 5000]; // waits before reconnecting: 1 s, 2 s, then every 5 s

export function useChatSocket(conversationId, who) {
  const [connection, setConnection] = useState("connecting"); // connecting | ready | ended | failed
  const [chat, setChat] = useState({ status: null, agentName: null });
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  const socketRef = useRef(null);
  const token = who?.token ?? null;
  const guestSessionId = who?.guestSessionId ?? null;

  useEffect(() => {
    if (!conversationId || (!token && !guestSessionId)) return;
    const life = { stopped: false }; // stopped: the page closed the chat window
    let attempt = 0;
    let retryTimer = null;

    const connect = () => {
      setConnection("connecting");
      const ws = new WebSocket(chatSocketUrl(conversationId));
      socketRef.current = ws;
      ws.onopen = () => ws.send(JSON.stringify(token ? { type: "auth", token } : { type: "auth", guest_session_id: guestSessionId }));
      ws.onmessage = (e) => {
        let event;
        try { event = JSON.parse(e.data); } catch { return; }
        if (event.type === "ready") {
          attempt = 0;
          setConnection("ready");
          setError("");
          setChat({ status: event.status, agentName: event.agent_name ?? null });
          setMessages(event.messages ?? []);
        } else if (event.type === "message") {
          // your own messages also come back here, so a message is added only once (by id)
          setMessages((prev) => (prev.some((m) => m.id === event.message.id) ? prev : [...prev, event.message]));
        } else if (event.type === "claimed") {
          setChat({ status: "active", agentName: event.agent_name ?? null });
        } else if (event.type === "closed") {
          setChat((prev) => ({ ...prev, status: "closed" }));
        } else if (event.type === "error") {
          setError(event.detail || "Your last message was not sent.");
        }
      };
      ws.onclose = (e) => {
        if (life.stopped) return;
        if (e.code === 1000) { setConnection("ended"); setChat((prev) => ({ ...prev, status: "closed" })); return; }
        if (e.code === 4401 || e.code === 4404) { setConnection("failed"); setError("This chat can't be opened."); return; }
        // any other close (network, server restart): try again
        setConnection("connecting");
        retryTimer = setTimeout(connect, RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
      };
    };

    connect();
    return () => {
      life.stopped = true;
      clearTimeout(retryTimer);
      socketRef.current?.close(1000);
      socketRef.current = null;
    };
  }, [conversationId, token, guestSessionId]);

  // Sends a text message; it shows up when the backend sends it back
  const send = useCallback((text) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Not connected. Trying again…");
      return false;
    }
    setError("");
    ws.send(JSON.stringify({ type: "message", text }));
    return true;
  }, []);

  // A message that came by another way (a file upload answers with its message)
  const addMessage = useCallback((message) => {
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
  }, []);

  return { connection, chat, messages, error, send, addMessage };
}
