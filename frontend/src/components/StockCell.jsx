import { useState } from "react";

const stockErrorMessage = (err) => {
  if (err.status === 0) return err.message;
  if (err.status === 404) return "This product no longer exists.";
  if (err.status === 422) return "Enter a whole number, 0 or more.";
  return "Couldn't save. Please try again.";
};

// Stock number that can be edited in place. Enter saves, Escape puts the old value back.
export default function StockCell({ product, onSave }) {
  const stock = Number(product.quantity_in_stock ?? 0);
  const [value, setValue] = useState(String(stock));
  const [status, setStatus] = useState({ saving: false, saved: false, error: "" });

  const dirty = value.trim() !== String(stock);

  const save = async () => {
    const next = Number(value);
    if (value.trim() === "" || !Number.isInteger(next) || next < 0) {
      setStatus({ saving: false, saved: false, error: "Enter a whole number, 0 or more." });
      return;
    }
    setStatus({ saving: true, saved: false, error: "" });
    try {
      await onSave(product.id, next);
      setValue(String(next));
      setStatus({ saving: false, saved: true, error: "" });
    } catch (err) {
      setStatus({ saving: false, saved: false, error: stockErrorMessage(err) });
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && dirty) save();
    if (e.key === "Escape") {
      setValue(String(stock));
      setStatus({ saving: false, saved: false, error: "" });
    }
  };

  return (
    <div className="stock-cell">
      <div className="stock-cell-row">
        <input
          type="number" min="0" step="1" inputMode="numeric"
          className={"input stock-input" + (status.error ? " invalid" : "")}
          aria-label={`Stock for ${product.name}`}
          value={value}
          disabled={status.saving}
          onChange={(e) => { setValue(e.target.value); setStatus({ saving: false, saved: false, error: "" }); }}
          onKeyDown={onKeyDown}
        />
        {dirty && (
          <button type="button" className="btn btn-sm" onClick={save} disabled={status.saving}>
            {status.saving ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      {status.error && <span className="field-error" role="alert">{status.error}</span>}
      {status.saved && !dirty && <span className="mono-xs text-ok" role="status">Saved</span>}
    </div>
  );
}
