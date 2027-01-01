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

const TIMEOUT_MESSAGE = "The server took too long to answer. Please try again.";

// Rejects with a status 0 error once `ms` have passed and cancels the request.
function withTimeout(request, ms, controller) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError(0, TIMEOUT_MESSAGE));
    }, ms);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

// timeout (ms) is optional. Without it a request waits as long as the browser does.
// headers: extra headers (e.g. the live chat's X-Guest-Session).
// A FormData body (file upload) is sent as it is; any other body as JSON.
export async function apiRequest(path, { method = "GET", body, token, timeout, headers: extra = {} } = {}) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = { ...extra };
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = timeout ? new AbortController() : null;
  const options = { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) };
  if (controller) options.signal = controller.signal;

  let response;
  try {
    const request = fetch(`${API_URL}${path}`, options);
    response = await (controller ? withTimeout(request, timeout, controller) : request);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, "Could not reach the server. Check your internet connection.");
  }

  const data = await response.json().catch(() => null);
  if (response.status === 401 && token) window.dispatchEvent(new Event(SESSION_EXPIRED));
  if (!response.ok) throw new ApiError(response.status, data?.detail ?? null);
  return data;
}
