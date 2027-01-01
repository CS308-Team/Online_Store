import { useEffect, useRef } from "react";

const FOCUSABLE = "button:not([disabled]), select:not([disabled]), input:not([disabled])";

// children: optional extra content between the message and the buttons (e.g. a quantity picker)
export default function ConfirmDialog({ title, message, confirmLabel = "Confirm", onConfirm, onCancel, children }) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => { cancelRef.current = onCancel; });

  const dialogRef = useRef(null);

  // focus once when the dialog opens; Escape closes it.
  // SHOP-348: Tab stays inside the dialog, and the focus goes back to the button
  // that opened it when the dialog closes.
  useEffect(() => {
    const opener = document.activeElement;
    confirmRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { cancelRef.current(); return; }
      if (e.key !== "Tab") return;
      const buttons = [...(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? [])];
      if (buttons.length === 0) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!dialogRef.current?.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <div className="dialog card" role="dialog" aria-modal="true" aria-labelledby="dialog-title"
        aria-describedby="dialog-message" ref={dialogRef} onClick={(e) => e.stopPropagation()}>
        <h2 id="dialog-title" className="dialog-title">{title}</h2>
        <p id="dialog-message" className="muted">{message}</p>
        {children}
        <div className="dialog-buttons">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn" ref={confirmRef} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
