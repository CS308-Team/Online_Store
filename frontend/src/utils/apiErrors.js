// The backend answers 405 when a route exists only for other methods, 501 when
// it is not implemented, and FastAPI's plain {"detail": "Not Found"} 404 when the
// route does not exist at all. All three mean "this endpoint is not ready yet",
// unlike a 404 with its own message (for example "Category not found").
export function isMissingEndpoint(err) {
  if (!err) return false;
  if (err.status === 405 || err.status === 501) return true;
  return err.status === 404 && (err.detail == null || err.detail === "Not Found");
}
