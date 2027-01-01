import { useRef, useState } from "react";
import { ACCEPTED_FILES, checkFile, sendAttachment } from "../api/chat";

const MAX_TEXT = 2000; // same limit as the backend

// SHOP-291: write and send a message (Enter sends, Shift+Enter makes a new line).
// SHOP-329: "Attach" sends a PDF, image or video; wrong types and files over 20 MB are refused here.
export default function ChatComposer({ conversationId, who, send, onSent, disabled }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const submit = (e) => {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    if (send(message)) setText("");
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) submit(e);
  };

  const attach = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again
    if (!file) return;
    const problem = checkFile(file);
    if (problem) { setError(problem); return; }
    setError("");
    setUploading(true);
    try {
      const message = await sendAttachment(conversationId, file, text.trim(), who);
      setText("");
      onSent?.(message);
    } catch (err) {
      if (err.status === 413) setError("The file is larger than 20 MB.");
      else if (err.status === 415) setError("This file type can't be sent. Use a PDF, an image or a video.");
      else if (err.status === 409) setError("This chat has ended.");
      else setError(err.status === 0 ? err.message : "Couldn't send the file. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <form className="chat-composer" onSubmit={submit}>
      {error && <p className="field-error chat-composer-error" role="alert">{error}</p>}
      <label htmlFor={`chat-text-${conversationId}`} className="visually-hidden">Message</label>
      <textarea
        id={`chat-text-${conversationId}`}
        className="textarea chat-input"
        rows={2}
        maxLength={MAX_TEXT}
        placeholder="Write a message…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={disabled}
      />
      <div className="chat-composer-actions">
        <input ref={fileRef} type="file" accept={ACCEPTED_FILES} onChange={attach} hidden
               aria-label="Choose a file to send" data-testid="chat-file" />
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => fileRef.current?.click()}
                disabled={disabled || uploading}>
          {uploading ? "Sending file…" : "Attach"}
        </button>
        <button type="submit" className="btn btn-sm" disabled={disabled || !text.trim()}>Send</button>
      </div>
    </form>
  );
}
