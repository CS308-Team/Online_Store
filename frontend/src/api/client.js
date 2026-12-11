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
export async function apiRequest(path, { method = "GET", body, token, timeout } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = timeout ? new AbortController() : null;
  const options = { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined };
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
  if (!response.ok) throw new ApiError(response.status, data?.detail ?? null);
  return data;
}
