import { useEffect, useRef } from "react";

export default function ConfirmDialog({ title, message, confirmLabel = "Confirm", onConfirm, onCancel }) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => { cancelRef.current = onCancel; });

  // focus once when the dialog opens; Escape closes it
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && cancelRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <div className="dialog card" role="dialog" aria-modal="true" aria-labelledby="dialog-title"
        onClick={(e) => e.stopPropagation()}>
        <h2 id="dialog-title" className="dialog-title">{title}</h2>
        <p className="muted">{message}</p>
        <div className="dialog-buttons">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn" ref={confirmRef} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
