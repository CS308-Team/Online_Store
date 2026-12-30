import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { deactivateProduct, listProducts, updateStock } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorState from "../components/ErrorState";
import StockCell from "../components/StockCell";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";
import { deactivateErrorMessage, isActive } from "../utils/productStatus";
import { LOW_STOCK, stockLevel } from "../utils/stock";

const LEVEL_TAG = {
  out: { label: "Out of stock", className: "tag tag-danger" },
  low: { label: "Low stock", className: "tag tag-warning" },
};

export default function ProductStockPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, products: [], error: null });
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  // SHOP-176: "… was added / saved" after the product form
  const formNotice = useLocation().state?.productNotice;
  // SHOP-178: the product waiting for confirmation, and the result of the last deactivation
  const [toDeactivate, setToDeactivate] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    listProducts({ includeInactive: true, token: auth.token })
      .then((products) => active && setState({ loading: false, products, error: null }))
      .catch((error) => active && setState({ loading: false, products: [], error }));
    return () => { active = false; };
  }, [reload, auth.token]);

  const saveStock = async (productId, stock) => {
    const result = await updateStock(productId, stock, auth.token);
    const saved = result?.new_stock ?? stock;
    setState((st) => ({
      ...st,
      products: st.products.map((p) => (p.id === productId ? { ...p, quantity_in_stock: saved } : p)),
    }));
  };

  // SHOP-175: search by name
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? state.products.filter((p) => String(p.name ?? "").toLowerCase().includes(needle)) : state.products),
    [state.products, needle]
  );

  const confirmDeactivate = async () => {
    const product = toDeactivate;
    setToDeactivate(null);
    try {
      await deactivateProduct(product.id, auth.token);
      setState((st) => ({ ...st, products: st.products.map((p) => (p.id === product.id ? { ...p, is_active: false } : p)) }));
      setResult({ kind: "ok", text: `“${product.name}” was deactivated. It no longer appears in the catalog.` });
    } catch (err) {
      setResult({ kind: "error", text: deactivateErrorMessage(err) });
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
  const low = products.filter((p) => stockLevel(p.quantity_in_stock) === "low").length;
  const out = products.filter((p) => stockLevel(p.quantity_in_stock) === "out").length;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Products</h1>
        <span className="mono-xs" role="status">
          {products.length} products · <span className="stock-summary-low">{low} low</span> · <span className="text-danger">{out} out of stock</span>
        </span>
      </div>

      <p className="muted stock-legend">Products with {LOW_STOCK} or fewer left are marked as low stock.</p>

      <div className="product-toolbar">
        <Link to="/product-manager/products/new" className="btn btn-sm">Add product</Link>
      </div>
      {result
        ? <p className={result.kind === "ok" ? "form-notice" : "form-alert"} role={result.kind === "ok" ? "status" : "alert"}>{result.text}</p>
        : formNotice && <p className="form-notice" role="status">{formNotice}</p>}

      {products.length > 0 && (
        <div className="product-search">
          <label htmlFor="product-search" className="visually-hidden">Search products by name</label>
          <input id="product-search" type="search" className="input" placeholder="Search by name"
                 value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
          {needle && <span className="mono-xs">Showing {shown.length} of {products.length}</span>}
        </div>
      )}

      {products.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No products</span>
          <h3>There are no products in the store yet.</h3>
        </div>
      ) : shown.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No match</span>
          <h3>No product name contains “{query.trim()}”.</h3>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQuery("")}>Clear search</button>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table stock-table">
            <thead>
              <tr><th>ID</th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Level</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const level = stockLevel(p.quantity_in_stock);
                const active = isActive(p);
                const rowClass = [level === "ok" ? "" : `stock-row-${level}`, active ? "" : "product-row-inactive"]
                  .filter(Boolean).join(" ") || undefined;
                return (
                  <tr key={p.id} className={rowClass}>
                    <td className="mono-xs">#{p.id}</td>
                    <td>{p.name}{p.model && <div className="mono-xs">{p.model}</div>}</td>
                    <td className="muted">{p.category}</td>
                    <td>{p.price == null ? <span className="muted">No price yet</span> : formatPrice(p.price)}</td>
                    <td><StockCell product={p} onSave={saveStock} /></td>
                    <td>
                      {LEVEL_TAG[level]
                        ? <span className={LEVEL_TAG[level].className}>{LEVEL_TAG[level].label}</span>
                        : <span className="mono-xs">In stock</span>}
                    </td>
                    <td>{active ? <span className="mono-xs text-ok">Active</span> : <span className="tag">Inactive</span>}</td>
                    <td className="product-actions">
                      <Link to={`/product-manager/products/${p.id}/edit`} className="btn btn-sm btn-ghost" aria-label={`Edit ${p.name}`}>Edit</Link>
                      {active && (
                        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Deactivate ${p.name}`}
                                onClick={() => { setResult(null); setToDeactivate(p); }}>
                          Deactivate
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {toDeactivate && (
        <ConfirmDialog
          title={`Deactivate “${toDeactivate.name}”?`}
          message="It disappears from the catalog and search, but stays in past orders and invoices. It is not deleted."
          confirmLabel="Deactivate"
          onConfirm={confirmDeactivate}
          onCancel={() => setToDeactivate(null)}
        />
      )}
    </section>
  );
}
