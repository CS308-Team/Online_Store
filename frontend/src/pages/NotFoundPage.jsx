import { Link, useLocation } from "react-router-dom";
import RecordArt from "../components/RecordArt";

// SHOP-195: Shown for any address the app does not know (the "*" route in App.jsx).
// Says which address failed and gives two ways back: home, or searching.
export default function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <section className="page not-found">
      <div className="not-found-art" aria-hidden="true"><RecordArt seed={404} /></div>
      <div className="not-found-text">
        <span className="mono-xs">Error 404</span>
        <h1 className="page-title not-found-title">This page skipped.</h1>
        <p className="muted">
          There is nothing at <code className="not-found-path">{pathname}</code>. The link may be old or mistyped.
        </p>
        <p className="muted">Use the search bar above, or start again from the home page.</p>
        <Link to="/" className="btn">Back to home</Link>
      </div>
    </section>
  );
}
