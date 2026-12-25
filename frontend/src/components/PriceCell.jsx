import { useState } from "react";
import { isDiscounted, priceErrorMessage, validatePrice } from "../utils/price";

const asText = (price) => (price == null ? "" : String(Number(price)));

// SHOP-267: a product's price, edited in place by the sales manager.
// Enter saves, Escape puts the old value back. onSave(id, price) returns the saved price.
export default function PriceCell({ product, onSave }) {
  const current = asText(product.price);
  const [value, setValue] = useState(current);
  const [status, setStatus] = useState({ saving: false, saved: false, error: "" });

  const dirty = value.trim() !== current;
  const discounted = isDiscounted(product);

  const save = async () => {
    const error = validatePrice(value);
    if (error) {
      setStatus({ saving: false, saved: false, error });
      return;
    }
    setStatus({ saving: true, saved: false, error: "" });
    try {
      await onSave(product.id, Number(value));
      setValue(asText(Number(value)));
      setStatus({ saving: false, saved: true, error: "" });
    } catch (err) {
      setStatus({ saving: false, saved: false, error: priceErrorMessage(err) });
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && dirty) save();
    if (e.key === "Escape") {
      setValue(current);
      setStatus({ saving: false, saved: false, error: "" });
    }
  };

  const errorId = `price-${product.id}-error`;
  return (
    <div className="stock-cell">
      <div className="stock-cell-row">
        <span className="mono-xs" aria-hidden="true">₺</span>
        <input
          type="number" min="0.01" step="0.01" inputMode="decimal"
          className={"input price-input" + (status.error ? " invalid" : "")}
          aria-label={`Price for ${product.name}`}
          aria-invalid={Boolean(status.error)}
          aria-describedby={status.error ? errorId : undefined}
          placeholder="Set a price"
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
      {status.error && <span id={errorId} className="field-error" role="alert">{status.error}</span>}
      {!status.error && dirty && discounted && (
        <span className="mono-xs muted">Saving a new price ends the discount.</span>
      )}
      {status.saved && !dirty && <span className="mono-xs text-ok" role="status">Saved</span>}
    </div>
  );
}
