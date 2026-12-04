import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCategories } from "../api/catalog";
import { listShelfProducts } from "../api/products";
import HeroTurntable from "../components/HeroTurntable";
import ProductCard from "../components/ProductCard";
import VinylLoader from "../components/VinylLoader";
import { categoryPath } from "../utils/categories";
import "../styles/home.css";

// SHOP-190 (story SHOP-166): Home page built on the Kozalak theme and the
// shared components: turntable hero, category strip and "On the shelf this week".
// SHOP-191: the category strip comes from GET /categories.
// SHOP-192: "On the shelf this week" shows the newest products from GET /products.

const SHELF_SIZE = 8;

function Shelf() {
  const [state, setState] = useState({ loading: true, products: [], failed: false });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    listShelfProducts(SHELF_SIZE)
      .then((products) => active && setState({ loading: false, products, failed: false }))
      .catch(() => active && setState({ loading: false, products: [], failed: true }));
    return () => { active = false; };
  }, [reload]);

  if (state.loading) return <VinylLoader label="Loading this week’s records…" />;
  if (state.failed) {
    return (
      <div className="card empty-state">
        <p className="muted">Couldn’t load this week’s records.</p>
        <button type="button" className="btn btn-sm btn-ghost"
                onClick={() => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); }}>
          Try again
        </button>
      </div>
    );
  }
  if (state.products.length === 0) {
    return (
      <div className="card empty-state">
        <span className="mono-xs">Empty shelf</span>
        <p className="muted">New records arrive soon.</p>
      </div>
    );
  }
  return (
    <div className="product-grid shelf-grid">
      {state.products.map((p) => <ProductCard key={p.id} product={p} />)}
    </div>
  );
}

function CategoryStrip() {
  const [state, setState] = useState({ loading: true, categories: [], failed: false });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    getCategories()
      .then((list) => active && setState({ loading: false, categories: Array.isArray(list) ? list : [], failed: false }))
      .catch(() => active && setState({ loading: false, categories: [], failed: true }));
    return () => { active = false; };
  }, [reload]);

  if (state.loading) return <VinylLoader size={64} label="Loading categories…" />;
  if (state.failed) {
    return (
      <div className="card empty-state">
        <p className="muted">Couldn’t load the categories.</p>
        <button type="button" className="btn btn-sm btn-ghost"
                onClick={() => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); }}>
          Try again
        </button>
      </div>
    );
  }
  if (state.categories.length === 0) {
    return <div className="card empty-state"><p className="muted">No categories yet.</p></div>;
  }
  return (
    <ul className="category-strip">
      {state.categories.map((c, i) => (
        <li key={c.id ?? c.name}>
          <Link to={categoryPath(c.name)} className={`category-tile category-tile-${i % 5}`}>
            <span className="category-tile-name">{c.name}</span>
            <span className="mono-xs category-tile-cta">Browse</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function HomePage() {
  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-hero-inner">
          <div className="home-hero-text">
            <span className="mono-xs">Kozalak record store</span>
            <h1 className="hero-title">Turntables, <em className="highlight">records</em> and listening gear.</h1>
            <p className="muted hero-text">
              New and classic records, turntables to play them on and everything in between.
            </p>
            <div className="home-hero-actions">
              <Link to={categoryPath("Vinyl")} className="btn">Shop vinyl</Link>
              <Link to={categoryPath("Turntables")} className="btn btn-ghost">See turntables</Link>
            </div>
          </div>
          <HeroTurntable />
        </div>
      </section>

      <section className="page home-section" aria-labelledby="home-categories">
        <div className="section-head">
          <h2 id="home-categories">Shop by category</h2>
        </div>
        <CategoryStrip />
      </section>

      <section className="page home-section" aria-labelledby="home-shelf">
        <div className="section-head">
          <h2 id="home-shelf">On the shelf this week</h2>
        </div>
        <Shelf />
      </section>
    </div>
  );
}
