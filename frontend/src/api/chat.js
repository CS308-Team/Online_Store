import { API_URL, apiRequest } from "./client";

// SHOP-290–296, SHOP-329, SHOP-330, SHOP-333: live chat (backend: backend/CHAT_API.md).
// "who" is either { token } (customer or support agent) or { guestSessionId } (a guest).
const guestHeaders = (who) => (who.guestSessionId ? { "X-Guest-Session": who.guestSessionId } : {});
const ask = (path, who, options = {}) =>
  apiRequest(path, { ...options, token: who.token, headers: guestHeaders(who) });

// A guest keeps the id of their chat session in this browser to come back to it
const GUEST_KEY = "kozalak.chat.guest";
export function readGuestSession() {
  try { return localStorage.getItem(GUEST_KEY); } catch { return null; }
}
export function saveGuestSession(id) {
  try { if (id) localStorage.setItem(GUEST_KEY, id); } catch { /* storage blocked */ }
}

// POST /chat/conversations → 201 new chat or 200 the open one: { id, status, guest_session_id }
export const startChat = (who) =>
  ask("/chat/conversations", who, { method: "POST", body: { guest_session_id: who.guestSessionId ?? null } });

export const closeChat = (conversationId, who) =>
  ask(`/chat/conversations/${conversationId}/close`, who, { method: "POST" });

// SHOP-329: a PDF, image or video (max 20 MB), with an optional text → the message
export function sendAttachment(conversationId, file, text, who) {
  const form = new FormData();
  form.append("file", file);
  if (text) form.append("text", text);
  return ask(`/chat/conversations/${conversationId}/attachments`, who, { method: "POST", body: form });
}

// SHOP-330: files need the login header, so they are fetched as a blob (not opened by URL)
export async function fetchAttachment(attachmentId, who) {
  const headers = { ...guestHeaders(who) };
  if (who.token) headers.Authorization = `Bearer ${who.token}`;
  const response = await fetch(`${API_URL}/chat/attachments/${attachmentId}`, { headers });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
}

// Support agent (SHOP-295, 296, 333)
export const getSupportChats = (token, view) =>
  apiRequest(`/support/chats${view === "mine" ? "?view=mine" : ""}`, { token });
export const claimChat = (conversationId, token) =>
  apiRequest(`/support/chats/${conversationId}/claim`, { method: "POST", token });
export const getChatCustomer = (conversationId, token) =>
  apiRequest(`/support/chats/${conversationId}/customer`, { token });

// The WebSocket address: /api/chat/ws/{id} through the Vite proxy (or the full backend address)
export function chatSocketUrl(conversationId) {
  const base = API_URL.startsWith("http") ? API_URL.replace(/^http/, "ws")
    : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${API_URL}`;
  return `${base}/chat/ws/${conversationId}`;
}

// SHOP-329: the same checks as the backend, so the user hears about a wrong file at once
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_FILES = "application/pdf,image/png,image/jpeg,image/gif,image/webp,video/mp4,video/quicktime,video/webm";
export function checkFile(file) {
  if (!file) return "";
  if (!ACCEPTED_FILES.split(",").includes(file.type)) return "Only PDF files, images (PNG, JPG, GIF, WebP) and videos (MP4, MOV, WebM) can be sent.";
  if (file.size > MAX_FILE_BYTES) return "The file is larger than 20 MB.";
  return "";
}
