import { useEffect, useState } from "react";
import { getRevenue } from "../api/sales";
import { useAuth } from "../auth/useAuth";
import DateRangeForm from "../components/DateRangeForm";
import ErrorState from "../components/ErrorState";
import RevenueChart from "../components/RevenueChart";
import VinylLoader from "../components/VinylLoader";
import { lastNDays } from "../utils/dateRange";
import { formatPrice } from "../utils/format";

// SHOP-284 (story SHOP-260): the sales manager sees revenue, cost and profit between two
// dates, with a chart of the trend. profit below zero is a loss. The range starts on the
// last 30 days and can be changed; the backend allows up to a year.
export default function SalesRevenuePage() {
  const { auth } = useAuth();
  const [range, setRange] = useState(() => lastNDays(30));
  const [reload, setReload] = useState(0);
  const [state, setState] = useState({ loading: true, report: null, error: null });

  useEffect(() => {
    let active = true;
    getRevenue(range.start, range.end, auth.token)
      .then((report) => active && setState({ loading: false, report, error: null }))
      .catch((error) => active && setState({ loading: false, report: null, error }));
    return () => { active = false; };
  }, [auth.token, range.start, range.end, reload]);

  // show the loader again when the range or a retry starts a new request
  const applyRange = (next) => { setState((s) => ({ ...s, loading: true })); setRange(next); };
  const retry = () => { setState((s) => ({ ...s, loading: true })); setReload((n) => n + 1); };

  const { loading, report, error } = state;
  const profit = report ? Number(report.profit) : 0;
  const days = report && Array.isArray(report.days) ? report.days : [];

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Revenue</h1>
        <span className="mono-xs">Sales manager</span>
      </div>

      <DateRangeForm start={range.start} end={range.end} busy={loading} onApply={applyRange} />

      {loading ? (
        <VinylLoader label="Loading the revenue report…" />
      ) : error ? (
        <ErrorState
          message={error.status === 0 ? error.message
            : error.status === 400 ? "Please choose a date range of at most a year."
            : "Couldn't load the revenue report. Please try again."}
          onRetry={retry} />
      ) : (
        <>
          <div className="stat-row">
            <div className="stat">
              <span className="mono-xs">Revenue</span>
              <strong>{formatPrice(report.revenue)}</strong>
            </div>
            <div className="stat">
              <span className="mono-xs">Cost</span>
              <strong>{formatPrice(report.cost)}</strong>
            </div>
            <div className={"stat stat-profit " + (profit < 0 ? "is-loss" : "is-profit")}>
              <span className="mono-xs">{profit < 0 ? "Loss" : "Profit"}</span>
              <strong>{formatPrice(Math.abs(profit))}</strong>
            </div>
          </div>

          {days.length > 0 ? (
            <RevenueChart days={days} />
          ) : (
            <p className="muted">No sales in this range.</p>
          )}
        </>
      )}
    </section>
  );
}
