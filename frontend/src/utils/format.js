const wholeFormatter = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "TRY", currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 0, maximumFractionDigits: 0,
});
const centsFormatter = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "TRY", currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

// ₺1,250 for whole amounts, ₺1,250.50 otherwise (never ₺1,250.5)
export function formatPrice(value) {
  const amount = Number(value);
  const cents = Math.round(amount * 100);
  return cents % 100 === 0 ? wholeFormatter.format(cents / 100) : centsFormatter.format(cents / 100);
}
