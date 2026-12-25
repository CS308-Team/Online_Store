import { apiRequest } from "./client";

// SHOP-277 (backend SHOP-278): the logged-in user's own notifications, newest first
export const listNotifications = (token) => apiRequest("/notifications", { token });

// { unread: n }, for the header badge
export const countUnreadNotifications = (token) => apiRequest("/notifications/unread/count", { token });

export const markNotificationRead = (id, token) =>
  apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH", token });
