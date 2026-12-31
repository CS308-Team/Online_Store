import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthContext } from "../auth/context";
import { CartProvider } from "../cart/CartContext";
import Header from "../components/Header";
import NotificationMenu, { formatNotificationDate } from "../components/NotificationMenu";
import { UNREAD_POLL_MS } from "../notifications/useUnreadCount";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const notifications = [
  { id: 12, product_id: 2, message: "Blue Train LP in your wish list is now 20% off: ₺720.00 (was ₺900.00)",
    old_price: "900.00", new_price: "720.00", is_read: false, created_at: "2026-12-20T14:03:00" },
  { id: 9, product_id: 1, message: "Rega Planar 1 in your wish list is now 10% off: ₺11,250.00 (was ₺12,500.00)",
    old_price: "12500.00", new_price: "11250.00", is_read: true, created_at: "2026-12-18T09:30:00" },
];

function mockApi({ list = notifications, unread = 1, replies = {} } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return replies[key];
    if (key === "GET /notifications/unread/count") return json(200, { unread });
    if (key === "GET /notifications") return json(200, list);
    if (key.startsWith("PATCH /notifications/")) return json(200, { id: Number(key.split("/")[2]), is_read: true });
    if (key === "GET /categories") return json(200, []);
    return json(404, { detail: "Not Found" });
  });
}
const callsTo = (fetchMock, method, path) =>
  fetchMock.mock.calls.filter(([url, o]) => (o?.method ?? "GET") === method && String(url).replace("/api", "") === path);

const renderMenu = () => render(
  <MemoryRouter initialEntries={["/"]}>
    <Routes>
      <Route path="/" element={<NotificationMenu token="cust0" />} />
      <Route path="/products/:id" element={<p>Product page</p>} />
    </Routes>
  </MemoryRouter>
);
const bell = () => screen.getByRole("button", { name: /^Notifications/ });

describe("formatNotificationDate", () => {
  it("shows day, month and time, and nothing for a bad date", () => {
    expect(formatNotificationDate("2026-12-20T14:03:00")).toBe("20 Dec, 14:03");
    expect(formatNotificationDate("not a date")).toBe("");
  });
});

describe("Notification badge (SHOP-277)", () => {
  it("shows the unread count from the backend, asked with the token", async () => {
    const fetchMock = mockApi({ unread: 3 });
    renderMenu();
    expect(await screen.findByRole("button", { name: "Notifications, 3 unread" })).toBeTruthy();
    expect(bell().querySelector(".header-cart-count").textContent).toBe("3");
    const [, options] = callsTo(fetchMock, "GET", "/notifications/unread/count")[0];
    expect(options.headers.Authorization).toBe("Bearer cust0");
  });

  it("shows no number when everything is read", async () => {
    const fetchMock = mockApi({ unread: 0 });
    renderMenu();
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/notifications/unread/count")).toHaveLength(1));
    expect(bell().textContent).toBe("Notifications");
  });

  it("asks again every minute", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = mockApi({ unread: 0 });
    renderMenu();
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/notifications/unread/count")).toHaveLength(1));
    await act(async () => { vi.advanceTimersByTime(UNREAD_POLL_MS); });
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/notifications/unread/count")).toHaveLength(2));
  });

  it("is shown to customers only", async () => {
    mockApi();
    const renderHeader = (auth) => render(
      <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), logout: () => {} }}>
        <CartProvider><MemoryRouter><Header /></MemoryRouter></CartProvider>
      </AuthContext.Provider>
    );
    renderHeader({ token: "cust0", role: "Customer" });
    expect(screen.getByRole("button", { name: /^Notifications/ })).toBeTruthy();
    cleanup();
    renderHeader({ token: "s4les", role: "Sales Manager" });
    expect(screen.queryByRole("button", { name: /^Notifications/ })).toBeNull();
    cleanup();
    renderHeader(null);
    expect(screen.queryByRole("button", { name: /^Notifications/ })).toBeNull();
  });
});

describe("Notification list (SHOP-277)", () => {
  it("opens the list newest first, with unread ones marked", async () => {
    mockApi();
    renderMenu();
    fireEvent.click(bell());
    const panel = await screen.findByRole("region", { name: "Notifications" });
    const items = await within(panel).findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Blue Train LP in your wish list is now 20% off");
    expect(items[0].textContent).toContain("Unread:");
    expect(items[0].textContent).toContain("20 Dec, 14:03");
    expect(items[1].textContent).not.toContain("Unread:");
    expect(bell().getAttribute("aria-expanded")).toBe("true");
  });

  it("marks one as read and lowers the badge", async () => {
    const fetchMock = mockApi();
    renderMenu();
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    fireEvent.click(bell());
    fireEvent.click(await screen.findByRole("button", { name: /^Mark as read: Blue Train LP/ }));
    await waitFor(() => expect(callsTo(fetchMock, "PATCH", "/notifications/12/read")).toHaveLength(1));
    expect(callsTo(fetchMock, "PATCH", "/notifications/12/read")[0][1].headers.Authorization).toBe("Bearer cust0");
    expect(bell().textContent).toBe("Notifications");
    expect(screen.queryByText("Mark all as read")).toBeNull();
  });

  it("opens the product and marks the notification read", async () => {
    const fetchMock = mockApi();
    renderMenu();
    fireEvent.click(bell());
    fireEvent.click(await screen.findByText(/Blue Train LP in your wish list/));
    expect(await screen.findByText("Product page")).toBeTruthy();
    expect(callsTo(fetchMock, "PATCH", "/notifications/12/read")).toHaveLength(1);
  });

  it("does not mark an already read notification again", async () => {
    const fetchMock = mockApi();
    renderMenu();
    fireEvent.click(bell());
    fireEvent.click(await screen.findByText(/Rega Planar 1 in your wish list/));
    await screen.findByText("Product page");
    expect(fetchMock.mock.calls.filter(([, o]) => o?.method === "PATCH")).toHaveLength(0);
  });

  it("marks all as read", async () => {
    const list = [notifications[0], { ...notifications[1], is_read: false }];
    const fetchMock = mockApi({ list, unread: 2 });
    renderMenu();
    fireEvent.click(bell());
    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, o]) => o?.method === "PATCH")).toHaveLength(2));
    expect(bell().textContent).toBe("Notifications");
  });

  it("explains when there are none yet", async () => {
    mockApi({ list: [], unread: 0 });
    renderMenu();
    fireEvent.click(bell());
    expect(await screen.findByText(/No notifications yet/)).toBeTruthy();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    mockApi({ replies: { "GET /notifications": json(500, { detail: "boom" }) } });
    renderMenu();
    fireEvent.click(bell());
    expect(await screen.findByText("Couldn't load your notifications.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("closes with Escape and gives the focus back to the button", async () => {
    mockApi();
    renderMenu();
    fireEvent.click(bell());
    await screen.findByRole("region", { name: "Notifications" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
    expect(document.activeElement).toBe(bell());
  });

  it("puts the real count back if marking as read fails", async () => {
    let unread = 1;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
      const path = String(url).replace("/api", "");
      if (options.method === "PATCH") return json(500, { detail: "boom" });
      if (path === "/notifications/unread/count") return json(200, { unread });
      if (path === "/notifications") return json(200, notifications);
      return json(404, { detail: "Not Found" });
    });
    renderMenu();
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    fireEvent.click(bell());
    fireEvent.click(await screen.findByRole("button", { name: /^Mark as read: Blue Train LP/ }));
    unread = 1;
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/notifications/unread/count").length).toBeGreaterThan(1));
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
  });
});
