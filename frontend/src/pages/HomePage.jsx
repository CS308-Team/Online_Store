import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCategories } from "../api/catalog";
import HeroTurntable from "../components/HeroTurntable";
import VinylLoader from "../components/VinylLoader";
import { categoryPath } from "../utils/categories";
import "../styles/home.css";

// SHOP-190 (story SHOP-166): Home page built on the Kozalak theme and the
// shared components: turntable hero, category strip and "On the shelf this week".
// SHOP-191: the category strip comes from GET /categories.
// The shelf gets its data from the API in SHOP-192.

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
        <div className="card empty-state">
          <span className="mono-xs">Coming soon</span>
          <p className="muted">This week’s records will be listed here.</p>
        </div>
      </section>
    </div>
  );
}
