import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getCategories, getProductsByCategory } from "../api/catalog";
import ProductCard from "../components/ProductCard";
import SortSelect from "../components/SortSelect";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { useSortParam } from "../utils/useSortParam";

export default function CategoryPage() {
  const { name } = useParams();
  const [sort, setSort] = useSortParam(); // SHOP-96
  // keep the category name with the result so an old response is never shown for a new category
  // (sort is kept too: a new sort keeps the old list on screen, faded, until the new order arrives)
  const [result, setResult] = useState({ name: null, sort: "", exists: true, products: [], error: "" });
  const [reload, setReload] = useState(0); // SHOP-194: "Try again" asks the API once more

  useEffect(() => {
    let cancelled = false;
    // the backend returns an empty list for unknown names, so check the category list too
    Promise.all([getCategories(), getProductsByCategory(name, sort)])
      .then(([categories, products]) => !cancelled && setResult({
        name, sort, exists: categories.some((c) => c.name === name), products, error: "",
      }))
      .catch((err) => !cancelled && setResult({
        name, sort, exists: true, products: [],
        error: err.status === 0 ? err.message : "Couldn't load products. Please try again.",
      }));
    return () => { cancelled = true; };
  }, [name, sort, reload]);

  if (result.name !== name) return <VinylLoader label="Loading products…" />;

  if (result.error) {
    return (
      <ErrorState
        message={result.error}
        onRetry={() => { setResult((r) => ({ ...r, name: null })); setReload((n) => n + 1); }}
      />
    );
  }

  if (!result.exists) {
    return (
      <section className="page page-message">
        <span className="mono-xs">Not found</span>
        <h1 className="form-title">There is no category called “{name}”</h1>
        <Link to="/" className="link">Back to home</Link>
      </section>
    );
  }

  const count = result.products.length;
  const resorting = result.sort !== sort;
  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">{name}</h1>
        <span className="mono-xs" role="status">{count} {count === 1 ? "product" : "products"}</span>
      </div>

      {count === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No products</span>
          <h2>No products in this category yet.</h2>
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
