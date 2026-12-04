import { useEffect, useState } from "react";
import { listProducts, updateStock } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import StockCell from "../components/StockCell";
import VinylLoader from "../components/VinylLoader";
import { formatPrice } from "../utils/format";

export default function ProductStockPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, products: [], error: null });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    listProducts()
      .then((products) => active && setState({ loading: false, products, error: null }))
      .catch((error) => active && setState({ loading: false, products: [], error }));
    return () => { active = false; };
  }, [reload]);

  const saveStock = async (productId, stock) => {
    const result = await updateStock(productId, stock, auth.token);
    const saved = result?.new_stock ?? stock;
    setState((st) => ({
      ...st,
      products: st.products.map((p) => (p.id === productId ? { ...p, quantity_in_stock: saved } : p)),
    }));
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

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Products</h1>
        <span className="mono-xs" role="status">{products.length} products</span>
      </div>

      {products.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No products</span>
          <h3>There are no products in the store yet.</h3>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table stock-table">
            <thead>
              <tr><th>ID</th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th></tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="mono-xs">#{p.id}</td>
                  <td>{p.name}{p.model && <div className="mono-xs">{p.model}</div>}</td>
                  <td className="muted">{p.category}</td>
                  <td>{formatPrice(p.price)}</td>
                  <td><StockCell product={p} onSave={saveStock} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
