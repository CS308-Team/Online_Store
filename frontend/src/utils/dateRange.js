// SHOP-280, SHOP-284: helpers for the sales manager's date-range reports.

// YYYY-MM-DD in local time, the format <input type="date"> uses and the backend expects.
export const toISODate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Default range: the last `days` days up to today, both ends included.
export function lastNDays(days) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { start: toISODate(start), end: toISODate(end) };
}

// A readable date for a table cell; "—" when the value can't be parsed.
export const formatDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
