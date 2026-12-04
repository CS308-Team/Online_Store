import { Link } from "react-router-dom";
import HeroTurntable from "../components/HeroTurntable";
import { STORE_CATEGORIES, categoryPath } from "../utils/categories";
import "../styles/home.css";

// SHOP-190 (story SHOP-166): Home page built on the Kozalak theme and the
// shared components: turntable hero, category strip and "On the shelf this week".
// The strip and the shelf get their data from the API in SHOP-191 and SHOP-192.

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
        <ul className="category-strip">
          {STORE_CATEGORIES.map((name, i) => (
            <li key={name}>
              <Link to={categoryPath(name)} className={`category-tile category-tile-${i % 5}`}>
                <span className="category-tile-name">{name}</span>
                <span className="mono-xs category-tile-cta">Browse</span>
              </Link>
            </li>
          ))}
        </ul>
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
