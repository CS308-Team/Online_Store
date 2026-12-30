import { useState } from "react";

// SHOP-280, SHOP-284: the From/To date picker above the sales manager's reports.
// ISO date strings (YYYY-MM-DD) compare correctly as text, so the start/end check is a
// plain string comparison. The real range check is the backend's; this only saves a request.
export default function DateRangeForm({ start, end, onApply, busy }) {
  const [form, setForm] = useState({ start, end });
  const [error, setError] = useState("");

  const submit = (event) => {
    event.preventDefault();
    if (form.start > form.end) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setError("");
    onApply({ start: form.start, end: form.end });
  };

  return (
    <form className="date-range" onSubmit={submit}>
      <label className="date-field">
        <span className="mono-xs">From</span>
        <input type="date" value={form.start} required
          onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))} />
      </label>
      <label className="date-field">
        <span className="mono-xs">To</span>
        <input type="date" value={form.end} required
          onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))} />
      </label>
      <button type="submit" className="btn btn-sm" disabled={busy}>{busy ? "Loading…" : "Apply"}</button>
      {error && <p className="field-error date-range-error" role="alert">{error}</p>}
    </form>
  );
}
