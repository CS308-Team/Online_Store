import { formatPrice } from "../utils/format";

// SHOP-284: revenue and cost per day as two lines, so the sales manager sees the trend
// over the selected range. The backend sends one row per day (gaps filled with zeros),
// so the lines never jump over missing days. A single day is drawn as two dots.
const W = 600;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 20, left: 16 };

export default function RevenueChart({ days }) {
  const points = days.map((d) => ({
    revenue: Number(d.revenue) || 0,
    cost: Number(d.cost) || 0,
  }));
  const n = points.length;
  const max = Math.max(1, ...points.map((p) => Math.max(p.revenue, p.cost)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i) => (n <= 1 ? PAD.left + innerW / 2 : PAD.left + (i / (n - 1)) * innerW);
  const y = (value) => PAD.top + innerH - (value / max) * innerH;
  const line = (key) => points.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");

  return (
    <figure className="revenue-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Revenue and cost per day over ${n} ${n === 1 ? "day" : "days"}, highest value ${formatPrice(max)}`}>
        <line className="chart-grid" x1={PAD.left} y1={y(max)} x2={W - PAD.right} y2={y(max)} />
        <line className="chart-axis" x1={PAD.left} y1={y(0)} x2={W - PAD.right} y2={y(0)} />
        <polyline className="chart-line chart-line-cost" fill="none" points={line("cost")} />
        <polyline className="chart-line chart-line-revenue" fill="none" points={line("revenue")} />
        {n === 1 && (
          <>
            <circle className="chart-dot-cost" cx={x(0)} cy={y(points[0].cost)} r="3" />
            <circle className="chart-dot-revenue" cx={x(0)} cy={y(points[0].revenue)} r="3" />
          </>
        )}
      </svg>
      <figcaption className="chart-legend mono-xs">
        <span className="chart-key chart-key-revenue">Revenue</span>
        <span className="chart-key chart-key-cost">Cost</span>
        <span className="chart-scale">0 – {formatPrice(max)}</span>
      </figcaption>
    </figure>
  );
}
