import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listProducts } from "../api/products";
import { setProductPrice } from "../api/sales";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import PriceCell from "../components/PriceCell";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";
import { formatRate, isDiscounted } from "../utils/price";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "unpriced", label: "No price yet" },
  { id: "discounted", label: "On discount" },
];

// Products without a price come first: they are not on sale until they get one
const byPriceThenName = (a, b) =>
  (a.price == null ? 0 : 1) - (b.price == null ? 0 : 1) || String(a.name).localeCompare(String(b.name));

// SHOP-266: the sales manager's price list. SHOP-267: each price is edited in place.
// The token is sent so the backend also lists new products that have no price yet.
export default function PriceListPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, products: [], error: null });
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  // Products priced since the filter last changed stay in view, so a product does not
  // vanish from "No price yet" the moment it gets its price
  const [justSaved, setJustSaved] = useState(() => new Set());
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    listProducts({ token: auth.token })
      .then((products) => active && setState({ loading: false, products: Array.isArray(products) ? products : [], error: null }))
      .catch((error) => active && setState({ loading: false, products: [], error }));
    return () => { active = false; };
  }, [reload, auth.token]);

  // A new price is what customers pay from now on and ends a running discount
  const savePrice = async (productId, price) => {
    const result = await setProductPrice(productId, price, auth.token);
    const saved = result?.new_price ?? price;
    setState((st) => ({
      ...st,
      products: st.products.map((p) => (p.id === productId
        ? { ...p, price: saved, original_price: null, discount_rate: 0 } : p)),
    }));
    setJustSaved((prev) => new Set(prev).add(productId));
    const name = state.products.find((p) => p.id === productId)?.name ?? "The product";
    setNotice(`“${name}” now costs ${formatPrice(saved)}.`);
  };

  const changeFilter = (next) => { setFilter(next); setJustSaved(new Set()); setNotice(""); };
  const changeQuery = (next) => { setQuery(next); setJustSaved(new Set()); };

  const counts = useMemo(() => ({
    all: state.products.length,
    unpriced: state.products.filter((p) => p.price == null).length,
    discounted: state.products.filter(isDiscounted).length,
  }), [state.products]);

  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => state.products
    .filter((p) => justSaved.has(p.id) || filter === "all" || (filter === "unpriced" ? p.price == null : isDiscounted(p)))
    .filter((p) => !needle || String(p.name ?? "").toLowerCase().includes(needle))
    .sort(byPriceThenName), [state.products, filter, needle, justSaved]);

  if (state.loading) return <VinylLoader label="Loading prices…" />;

  if (state.error) {
    return (
      <ErrorState
        message={state.error.status === 0 ? state.error.message : "Couldn't load the products. Please try again."}
        onRetry={() => { setState((st) => ({ ...st, loading: true })); setReload((n) => n + 1); }}
      />
    );
  }

  const { products } = state;

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Prices</h1>
        <Link to="/sales" className="link mono-xs">Back to sales dashboard</Link>
      </div>

      <p className="muted stock-legend">
        A product is not on sale until it has a price. Type a new price and press Save or Enter.
      </p>

      {notice && <p className="form-notice" role="status">{notice}</p>}

      {products.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No products</span>
          <h2>There are no products in the store yet.</h2>
        </div>
      ) : (
        <>
          <div className="delivery-filters" role="group" aria-label="Filter products">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id}
                      className={"filter-chip mono-xs" + (filter === f.id ? " active" : "")}
                      onClick={() => changeFilter(f.id)}>
                {f.label}<span className="filter-count">{counts[f.id]}</span>
              </button>
            ))}
          </div>

          <div className="product-search">
            <label htmlFor="price-search" className="visually-hidden">Search products by name</label>
            <input id="price-search" type="search" className="input" placeholder="Search by name"
                   value={query} onChange={(e) => changeQuery(e.target.value)} autoComplete="off" />
            {(needle || filter !== "all") && <span className="mono-xs">Showing {shown.length} of {products.length}</span>}
          </div>

          {shown.length === 0 ? (
            <div className="card empty-state">
              <span className="mono-xs">No match</span>
              <h2>No product fits this filter.</h2>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { changeQuery(""); changeFilter("all"); }}>
                Show all products
              </button>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="table stock-table">
                <thead>
                  <tr><th>ID</th><th>Product</th><th>Category</th><th>Now</th><th>Price</th></tr>
                </thead>
                <tbody>
                  {shown.map((p) => (
                    <tr key={p.id} className={p.price == null ? "price-row-unpriced" : undefined}>
                      <td className="mono-xs">#{p.id}</td>
                      <td>{p.name}{p.model && <div className="mono-xs">{p.model}</div>}</td>
                      <td className="muted">{p.category}</td>
                      <td>
                        {p.price == null ? <span className="tag tag-warning nowrap">No price yet</span>
                          : isDiscounted(p) ? (
                            <span className="mono-xs">
                              {formatRate(p.discount_rate)}% off · was <s>{formatPrice(p.original_price)}</s>
                            </span>
                          ) : <span className="mono-xs nowrap">On sale</span>}
                      </td>
                      <td><PriceCell product={p} onSave={savePrice} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
