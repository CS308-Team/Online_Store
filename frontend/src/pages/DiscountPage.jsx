import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listProducts } from "../api/products";
import { applyDiscount } from "../api/sales";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { discountErrorMessage, discountedPrice, validateRate } from "../utils/discount";
import { formatPrice } from "../utils/format";
import { formatRate, isDiscounted } from "../utils/price";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// SHOP-269: the sales manager picks products and one rate; the backend sets the new
// prices and notifies the customers who have these products in their wish list.
export default function DiscountPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, products: [], error: null });
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [rate, setRate] = useState("");
  const [errors, setErrors] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    listProducts({ token: auth.token })
      .then((products) => active && setState({ loading: false, products: Array.isArray(products) ? products : [], error: null }))
      .catch((error) => active && setState({ loading: false, products: [], error }));
    return () => { active = false; };
  }, [reload, auth.token]);

  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () => state.products.filter((p) => !needle || String(p.name ?? "").toLowerCase().includes(needle)),
    [state.products, needle]
  );
  // Products without a price cannot be discounted (the backend answers 400)
  const selectable = shown.filter((p) => p.price != null);
  const allShownSelected = selectable.length > 0 && selectable.every((p) => selected.has(p.id));
  const rateError = validateRate(rate);
  const preview = !rateError;

  const toggle = (id) => {
    setResult(null);
    setErrors((e) => ({ ...e, products: "" }));
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAllShown = () => {
    setResult(null);
    setErrors((e) => ({ ...e, products: "" }));
    setSelected((prev) => {
      const next = new Set(prev);
      for (const p of selectable) {
        if (allShownSelected) next.delete(p.id); else next.add(p.id);
      }
      return next;
    });
  };

  const submit = (e) => {
    e.preventDefault();
    setResult(null);
    const found = {
      rate: rateError,
      products: selected.size === 0 ? "Choose at least one product." : "",
    };
    setErrors(found);
    if (found.rate || found.products) {
      document.getElementById(found.rate ? "discount-rate" : "discount-select-all")?.focus();
      return;
    }
    setConfirming(true);
  };

  const confirm = async () => {
    setConfirming(false);
    setSaving(true);
    try {
      const rows = await applyDiscount([...selected], Number(rate), auth.token);
      const byId = new Map((Array.isArray(rows) ? rows : []).map((r) => [r.product_id, r]));
      setState((st) => ({
        ...st,
        products: st.products.map((p) => {
          const row = byId.get(p.id);
          return row ? { ...p, price: row.new_price, original_price: row.original_price, discount_rate: row.discount_rate } : p;
        }),
      }));
      const notified = [...byId.values()].reduce((sum, r) => sum + (Number(r.notified_users) || 0), 0);
      const count = byId.size || selected.size;
      setResult({
        kind: "ok",
        text: Number(rate) === 0
          ? `The discount was ended for ${plural(count, "product")}.`
          : `${formatRate(rate)}% discount saved for ${plural(count, "product")}. `
            + (notified > 0 ? `${plural(notified, "customer")} with these products in their wish list will be notified.`
              : "No customer has these products in their wish list."),
      });
      setSelected(new Set());
      setRate("");
    } catch (err) {
      setResult({ kind: "error", text: discountErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  if (state.loading) return <VinylLoader label="Loading products…" />;

  if (state.error) {
    return (
      <ErrorState
        message={state.error.status === 0 ? state.error.message : "Couldn't load the products. Please try again."}
        onRetry={() => { setState((st) => ({ ...st, loading: true })); setReload((n) => n + 1); }}
      />
    );
  }

  const { products } = state;
  const ending = Number(rate) === 0 && !rateError;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Discounts</h1>
        <Link to="/sales" className="link mono-xs">Back to sales dashboard</Link>
      </div>

      <p className="muted stock-legend">
        Choose products and a rate. The new price is always calculated from the price before any discount,
        and a rate of 0 ends the discount.
      </p>

      {result && (
        <p className={result.kind === "ok" ? "form-notice" : "form-alert"} role={result.kind === "ok" ? "status" : "alert"}>
          {result.text}
        </p>
      )}

      {products.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No products</span>
          <h3>There are no products in the store yet.</h3>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="card discount-bar">
            <div className="field discount-rate">
              <label htmlFor="discount-rate">Discount rate (%)</label>
              <input id="discount-rate" type="number" min="0" max="99.99" step="0.01" inputMode="decimal"
                     className={"input" + (errors.rate ? " invalid" : "")} placeholder="e.g. 20"
                     aria-invalid={Boolean(errors.rate)} aria-describedby={errors.rate ? "discount-rate-error" : undefined}
                     value={rate} disabled={saving}
                     onChange={(e) => { setRate(e.target.value); setResult(null); setErrors((x) => ({ ...x, rate: "" })); }} />
              {errors.rate && <span id="discount-rate-error" className="field-error">{errors.rate}</span>}
            </div>
            <div className="discount-summary">
              <span className="mono-xs" role="status">{plural(selected.size, "product")} selected</span>
              {errors.products && <span className="field-error">{errors.products}</span>}
            </div>
            <button type="submit" className="btn" disabled={saving}>
              {saving ? "Saving…" : ending ? "End discount" : "Apply discount"}
            </button>
          </div>

          <div className="product-search">
            <label htmlFor="discount-search" className="visually-hidden">Search products by name</label>
            <input id="discount-search" type="search" className="input" placeholder="Search by name"
                   value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            {needle && <span className="mono-xs">Showing {shown.length} of {products.length}</span>}
          </div>

          {shown.length === 0 ? (
            <div className="card empty-state">
              <span className="mono-xs">No match</span>
              <h3>No product name contains “{query.trim()}”.</h3>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQuery("")}>Clear search</button>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="table stock-table">
                <thead>
                  <tr>
                    <th>
                      <input id="discount-select-all" type="checkbox" aria-label="Select all shown products"
                             checked={allShownSelected} disabled={selectable.length === 0 || saving} onChange={toggleAllShown} />
                    </th>
                    <th>Product</th><th>Category</th><th>Price now</th><th>New price</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const unpriced = p.price == null;
                    const checked = selected.has(p.id);
                    return (
                      <tr key={p.id} className={checked ? "discount-row-selected" : unpriced ? "product-row-inactive" : undefined}>
                        <td>
                          <input type="checkbox" aria-label={`Select ${p.name}`} checked={checked}
                                 disabled={unpriced || saving} onChange={() => toggle(p.id)} />
                        </td>
                        <td>{p.name}{p.model && <div className="mono-xs">{p.model}</div>}</td>
                        <td className="muted">{p.category}</td>
                        <td>
                          {unpriced ? <span className="mono-xs">No price yet</span> : (
                            <>
                              {formatPrice(p.price)}
                              {isDiscounted(p) && (
                                <div className="mono-xs">{formatRate(p.discount_rate)}% off · was <s>{formatPrice(p.original_price)}</s></div>
                              )}
                            </>
                          )}
                        </td>
                        <td>{checked && preview ? <strong>{formatPrice(discountedPrice(p, rate))}</strong> : <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </form>
      )}

      {confirming && (
        <ConfirmDialog
          title={ending ? `End the discount on ${plural(selected.size, "product")}?` : `Give ${formatRate(rate)}% off on ${plural(selected.size, "product")}?`}
          message={ending
            ? "Their prices go back to the price before the discount."
            : "Customers pay the new price from now on. Customers who have these products in their wish list are notified."}
          confirmLabel={ending ? "End discount" : "Apply discount"}
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
