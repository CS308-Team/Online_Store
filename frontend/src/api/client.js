// Every request to the backend goes through here.
// During development the Vite proxy forwards the /api prefix to FastAPI (vite.config.js).
export const API_URL = import.meta.env.VITE_API_URL || "/api";

export class ApiError extends Error {
  constructor(status, detail) {
    super(typeof detail === "string" ? detail : `HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

// SHOP-336: fired when the backend refuses a token (expired or invalid), so the app can log out
export const SESSION_EXPIRED = "kozalak:session-expired";

export async function apiRequest(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your internet connection.");
  }

  const data = await response.json().catch(() => null);
  if (response.status === 401 && token) window.dispatchEvent(new Event(SESSION_EXPIRED));
  if (!response.ok) throw new ApiError(response.status, data?.detail ?? null);
  return data;
}
