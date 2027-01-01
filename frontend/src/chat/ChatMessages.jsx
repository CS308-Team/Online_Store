import { useEffect, useRef, useState } from "react";
import { fetchAttachment } from "../api/chat";

// The messages of a chat, used by the customer's widget and the agent's chat window.
// `me` is "customer" or "agent": my messages are on the right, the other side's on the left.
export default function ChatMessages({ messages, me, who, empty }) {
  const endRef = useRef(null);
  // keep the newest message in view
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [messages.length]);

  if (messages.length === 0) return <p className="chat-empty muted">{empty}</p>;
  return (
    <ol className="chat-messages" aria-live="polite">
      {messages.map((m) => {
        const mine = m.sender === me;
        return (
          <li key={m.id} className={"chat-message" + (mine ? " is-mine" : "")}>
            <span className="chat-sender mono-xs">{mine ? "You" : m.sender_name}</span>
            {m.attachment && <Attachment file={m.attachment} who={who} />}
            {m.text && <p className="chat-text">{m.text}</p>}
            <time className="chat-time mono-xs" dateTime={m.created_at}>{formatTime(m.created_at)}</time>
          </li>
        );
      })}
      <li ref={endRef} aria-hidden="true" />
    </ol>
  );
}

const formatTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const formatSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// SHOP-330: an image is shown, a video can be played, a PDF opens in a new tab; each has a Download link.
// The file needs the chat login, so it is loaded once as a blob and shown from a local URL.
function Attachment({ file, who }) {
  const [state, setState] = useState({ url: null, failed: false });
  const token = who?.token;
  const guestSessionId = who?.guestSessionId;

  useEffect(() => {
    let url = null;
    let cancelled = false;
    fetchAttachment(file.id, { token, guestSessionId })
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setState({ url, failed: false });
      })
      .catch(() => !cancelled && setState({ url: null, failed: true }));
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [file.id, token, guestSessionId]);

  const label = `${file.file_name} (${formatSize(file.size_bytes)})`;
  if (state.failed) return <span className="chat-file field-error">Couldn't load {file.file_name}.</span>;
  if (!state.url) return <span className="chat-file mono-xs">Loading {file.file_name}…</span>;
  // Every file can also be saved under its own name (final demo step 3.4: the agent downloads the invoice)
  const download = (
    <a href={state.url} download={file.file_name} className="chat-download mono-xs" aria-label={`Download ${file.file_name}`}>
      Download
    </a>
  );
  if (file.content_type.startsWith("image/")) {
    return (
      <span className="chat-attachment">
        <a href={state.url} target="_blank" rel="noreferrer" className="chat-file"><img src={state.url} alt={file.file_name} className="chat-image" /></a>
        {download}
      </span>
    );
  }
  if (file.content_type.startsWith("video/")) {
    return (
      <span className="chat-attachment">
        <video src={state.url} controls className="chat-video" aria-label={file.file_name} />
        {download}
      </span>
    );
  }
  return (
    <span className="chat-attachment">
      <a href={state.url} target="_blank" rel="noreferrer" className="chat-file chat-pdf"><span className="mono-xs">PDF</span> {label}</a>
      {download}
    </span>
  );
}
