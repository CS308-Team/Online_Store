import { useState } from "react";

// Two modes:
// - Display (default): an average rating (0–5) with partially filled gold stars,
//   e.g. on product cards and in the reviews section.
// - Input (SHOP-182): pass onChange and the stars become a 1–5 picker.
//   Under the stars are 5 radio buttons, so the keyboard (arrow keys) and screen
//   readers work without extra code; the stars are only how they look.
export default function StarRating({ value = 0, count, max = 5, onChange, name = "rating", label = "Your rating" }) {
  if (onChange) return <StarInput value={value} onChange={onChange} max={max} name={name} label={label} />;

  const rating = Math.max(0, Math.min(max, Number(value) || 0));
  const percent = (rating / max) * 100;
  const stars = "★".repeat(max);

  return (
    <div className="star-rating">
      {/* SHOP-348: the label sits on an image role (a plain div may not carry one) and the count stays readable */}
      <span className="stars" role="img" aria-label={`Rated ${rating.toFixed(1)} out of ${max}`}>
        <span className="stars-empty">{stars}</span>
        <span className="stars-full" style={{ width: `${percent}%` }}>{stars}</span>
      </span>
      {count !== undefined && <span>({count})</span>}
    </div>
  );
}

function StarInput({ value, onChange, max, name, label }) {
  const [hovered, setHovered] = useState(0); // star under the mouse, 0 = none
  const shown = hovered || value;            // light up to the hovered star, else to the chosen one
  const numbers = Array.from({ length: max }, (_, i) => i + 1);

  return (
    <fieldset className="star-input" onMouseLeave={() => setHovered(0)}>
      <legend className="mono-xs">{label}</legend>
      <div className="star-input-row">
        {numbers.map((n) => (
          <label key={n} className={"star-input-star" + (n <= shown ? " is-on" : "")} onMouseEnter={() => setHovered(n)}>
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
            />
            <span aria-hidden="true">★</span>
            <span className="visually-hidden">{n} {n === 1 ? "star" : "stars"}</span>
          </label>
        ))}
        <span className="mono-xs star-input-value" aria-hidden="true">{value ? `${value} / ${max}` : "Not rated"}</span>
      </div>
    </fieldset>
  );
}
