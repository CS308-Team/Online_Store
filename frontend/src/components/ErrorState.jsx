// SHOP-194: The same error box on every list page: what went wrong, and a way to try again.
// `message` is already the text to show (pages turn a network error into its own message).
export default function ErrorState({ message, onRetry }) {
  return (
    <section className="page page-message error" role="alert">
      <span className="mono-xs">Something went wrong</span>
      <p>{message}</p>
      {onRetry && <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>Try again</button>}
    </section>
  );
}
