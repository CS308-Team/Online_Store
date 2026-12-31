import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { searchProducts } from "../api/products";
import ProductCard from "../components/ProductCard";
import ErrorState from "../components/ErrorState";
import SortSelect from "../components/SortSelect";
import VinylLoader from "../components/VinylLoader";
import { useSortParam } from "../utils/useSortParam";

// SHOP-99: Search results page with a "no results" message.
// SHOP-96/97: Results can be sorted by price or popularity (?sort=).
export default function SearchPage() {
  const [params] = useSearchParams();
  const query = (params.get("q") ?? "").trim();
  const [sort, setSort] = useSortParam();
  const requestKey = `${query}\n${sort}`;

  // The result is stored with the search + sort it belongs to.
  // New search: the loader shows until the answer arrives.
  // Same search, new sort: the old list stays (faded) until the new order arrives.
  const [result, setResult] = useState({ key: null, query: null, products: [], error: "" });
  const latestKey = useRef(requestKey);
  const [reload, setReload] = useState(0); // SHOP-194: "Try again"

  useEffect(() => {
    latestKey.current = requestKey;
    if (!query) return;
    searchProducts(query, sort)
      .then((products) => {
        if (latestKey.current === requestKey) setResult({ key: requestKey, query, products, error: "" });
      })
      .catch((err) => {
        if (latestKey.current === requestKey) setResult({
          key: requestKey, query, products: [],
          error: err.status === 0 ? err.message : "Something went wrong while searching. Please try again later.",
        });
      });
  }, [query, sort, requestKey, reload]);

  if (!query) {
    return (
      <section className="page page-message">
        <span className="mono-xs">Search</span>
        <h1 className="form-title">What are you looking for?</h1>
        <p>Type an album, artist or product name in the box above.</p>
      </section>
    );
  }

  if (result.query !== query) return <VinylLoader label="Searching…" />;

  if (result.error) {
    return (
      <ErrorState
        message={result.error}
        onRetry={() => { setResult((r) => ({ ...r, query: null })); setReload((n) => n + 1); }}
      />
    );
  }

  const count = result.products.length;
  const resorting = result.key !== requestKey;
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="results-title">Results for “{query}”</h1>
        <span className="mono-xs" role="status">{count} {count === 1 ? "product" : "products"}</span>
      </div>

      {count === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No results</span>
          <h2>We couldn’t find any products matching “{query}”.</h2>
          <ul className="muted empty-tips">
            <li>Check the spelling or try a shorter word.</li>
            <li>Search by album name instead of artist, or by brand instead of product.</li>
          </ul>
          <Link to="/" className="btn btn-ghost">Back to home</Link>
        </div>
      ) : (
        <>
          <div className="list-toolbar">
            <SortSelect value={sort} onChange={setSort} />
          </div>
          <h2 className="visually-hidden">Products</h2>
          <div className={"product-grid" + (resorting ? " is-stale" : "")} aria-busy={resorting}>
            {result.products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </>
      )}
    </section>
  );
}
