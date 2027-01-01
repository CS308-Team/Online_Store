import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, act, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ChatWidget from "../components/ChatWidget";
import SupportChatsPage from "../pages/SupportChatsPage";
import SupportChatPage from "../pages/SupportChatPage";

// A stand-in for the browser's WebSocket. The test plays the backend:
// open() connects, receive() sends an event to the page, drop() cuts the connection.
class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static all = [];
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeSocket.all.push(this); }
  send(data) { this.sent.push(JSON.parse(data)); }
  close(code = 1000) { this.readyState = 3; this.onclose?.({ code }); }
  open() { act(() => { this.readyState = 1; this.onopen?.(); }); }
  receive(event) { act(() => this.onmessage?.({ data: JSON.stringify(event) })); }
  drop(code) { act(() => { this.readyState = 3; this.onclose?.({ code }); }); }
}
const lastSocket = () => FakeSocket.all[FakeSocket.all.length - 1];

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  URL.createObjectURL = vi.fn(() => "blob:file");
  URL.revokeObjectURL = vi.fn();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, blob: async () => new Blob(["%PDF-1.4"]) });
const msg = (id, sender, text, extra = {}) => ({ id, conversation_id: 7, sender, sender_name: sender === "agent" ? "Ayşe" : "Guest", text, created_at: "2026-12-30T20:00:00", attachment: null, ...extra });
const customer = { token: "c-token", role: "Customer", userId: "1" };

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}
const renderWith = (ui, { auth = null, path = "/" } = {}) => render(
  <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), logout: vi.fn() }}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/support/chats/:id" element={<>{ui}<Where /></>} />
        <Route path="*" element={<>{ui}<Where /></>} />
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);

// Opens the widget and starts a chat (POST /chat/conversations answers chat 7)
async function startChat(spy) {
  fireEvent.click(screen.getByRole("button", { name: "Chat with us" }));
  fireEvent.click(screen.getByRole("button", { name: "Start chat" }));
  await waitFor(() => expect(FakeSocket.all.length).toBe(1));
  return spy;
}

describe("Chat widget for customers and guests (SHOP-290, SHOP-291)", () => {
  it("lets a guest start a chat and keeps the guest's session id", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "guest-abc" }, 201));
    renderWith(<ChatWidget />);
    await startChat(spy);
    const [url, options] = spy.mock.calls[0];
    expect(String(url)).toBe("/api/chat/conversations");
    expect(JSON.parse(options.body)).toEqual({ guest_session_id: null });
    expect(options.headers.Authorization).toBeUndefined();
    expect(localStorage.getItem("kozalak.chat.guest")).toBe("guest-abc");
    const ws = lastSocket();
    expect(ws.url).toMatch(/\/api\/chat\/ws\/7$/);
    ws.open();
    expect(ws.sent[0]).toEqual({ type: "auth", guest_session_id: "guest-abc" });
  });

  it("shows the status, sends with Enter and shows each message once", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    renderWith(<ChatWidget />);
    await startChat();
    const ws = lastSocket();
    ws.open();
    ws.receive({ type: "ready", role: "customer", status: "waiting", agent_name: null, messages: [] });
    expect(screen.getByText("Waiting for a support agent…")).toBeTruthy();

    const box = screen.getByLabelText("Message");
    fireEvent.change(box, { target: { value: "Is Kind of Blue a reissue?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(ws.sent[1]).toEqual({ type: "message", text: "Is Kind of Blue a reissue?" });
    expect(box.value).toBe("");

    ws.receive({ type: "message", message: msg(1, "customer", "Is Kind of Blue a reissue?") });
    ws.receive({ type: "message", message: msg(1, "customer", "Is Kind of Blue a reissue?") });
    expect(screen.getAllByText("Is Kind of Blue a reissue?")).toHaveLength(1);
    expect(screen.getByText("You")).toBeTruthy();

    ws.receive({ type: "claimed", agent_name: "Ayşe" });
    expect(screen.getByText("Ayşe is helping you.")).toBeTruthy();
    ws.receive({ type: "message", message: msg(2, "agent", "Yes, the 2015 pressing.") });
    expect(screen.getByText("Yes, the 2015 pressing.")).toBeTruthy();
    expect(screen.getByText("Ayşe")).toBeTruthy();
  });

  it("uses the login of a logged-in customer", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: null }, 201));
    renderWith(<ChatWidget />, { auth: customer });
    await startChat(spy);
    expect(spy.mock.calls[0][1].headers.Authorization).toBe("Bearer c-token");
    lastSocket().open();
    expect(lastSocket().sent[0]).toEqual({ type: "auth", token: "c-token" });
  });

  it("is not shown to staff", () => {
    renderWith(<ChatWidget />, { auth: { token: "s", role: "Support Agent" } });
    expect(screen.queryByRole("button", { name: "Chat with us" })).toBeNull();
  });

  it("says when the chat ended and offers a new one", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    renderWith(<ChatWidget />);
    await startChat();
    lastSocket().open();
    lastSocket().receive({ type: "ready", status: "active", agent_name: "Ayşe", messages: [] });
    lastSocket().receive({ type: "closed" });
    expect(screen.getByText("This chat has ended.")).toBeTruthy();
    expect(screen.queryByLabelText("Message")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start a new chat" }));
    expect(screen.getByRole("button", { name: "Start chat" })).toBeTruthy();
  });

  it("connects again after the connection drops, without doubling messages", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    renderWith(<ChatWidget />);
    await startChat();
    const first = lastSocket();
    first.open();
    first.receive({ type: "ready", status: "active", agent_name: "Ayşe", messages: [msg(1, "agent", "Hello!")] });
    first.drop(1006);
    expect(screen.getByText("Connection lost. Reconnecting…")).toBeTruthy();
    await waitFor(() => expect(FakeSocket.all.length).toBe(2), { timeout: 2000 });
    const second = lastSocket();
    second.open();
    second.receive({ type: "ready", status: "active", agent_name: "Ayşe", messages: [msg(1, "agent", "Hello!"), msg(2, "agent", "Still there?")] });
    expect(screen.getAllByText("Hello!")).toHaveLength(1);
    expect(screen.getByText("Still there?")).toBeTruthy();
  });

  it("says so when the chat can't be opened", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    renderWith(<ChatWidget />);
    await startChat();
    lastSocket().drop(4404);
    expect(screen.getAllByText("This chat can't be opened.").length).toBeGreaterThan(0);
  });

  it("comes back to the open chat after a page refresh", () => {
    sessionStorage.setItem("kozalak.chat.open", "true");
    sessionStorage.setItem("kozalak.chat.current", JSON.stringify({ key: "guest", id: 7 }));
    localStorage.setItem("kozalak.chat.guest", "g");
    renderWith(<ChatWidget />);
    expect(FakeSocket.all.length).toBe(1);
    expect(screen.queryByRole("button", { name: "Start chat" })).toBeNull();
  });
});

describe("Files in the chat (SHOP-329, SHOP-330)", () => {
  async function readyChat(spy) {
    renderWith(<ChatWidget />);
    await startChat(spy);
    lastSocket().open();
    lastSocket().receive({ type: "ready", status: "active", agent_name: "Ayşe", messages: [] });
  }
  const choose = (file) => fireEvent.change(screen.getByTestId("chat-file"), { target: { files: [file] } });

  it("refuses a file type the chat doesn't take, without uploading", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    await readyChat(spy);
    choose(new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect(screen.getByText(/Only PDF files, images .* and videos .* can be sent/)).toBeTruthy();
    expect(spy.mock.calls.some(([u]) => String(u).includes("/attachments"))).toBe(false);
  });

  it("refuses a file over 20 MB", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    await readyChat();
    const big = new File(["x"], "film.mp4", { type: "video/mp4" });
    Object.defineProperty(big, "size", { value: 21 * 1024 * 1024 });
    choose(big);
    expect(screen.getByText("The file is larger than 20 MB.")).toBeTruthy();
  });

  it("sends a PDF and shows it as a link", async () => {
    const pdfMessage = msg(5, "customer", null, { attachment: { id: 9, file_name: "invoice.pdf", content_type: "application/pdf", size_bytes: 20480 } });
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith("/attachments")) return ok(pdfMessage, 201);
      if (u.includes("/chat/attachments/9")) return ok(null);
      return ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201);
    });
    await readyChat(spy);
    choose(new File(["%PDF-1.4"], "invoice.pdf", { type: "application/pdf" }));
    expect(await screen.findByText(/invoice\.pdf \(20 KB\)/)).toBeTruthy();
    const [, options] = spy.mock.calls.find(([u]) => String(u).endsWith("/attachments"));
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.body.get("file").name).toBe("invoice.pdf");
    expect(options.headers["X-Guest-Session"]).toBe("g");
    expect(options.headers["Content-Type"]).toBeUndefined();
    // final demo step 3.4: the file can be saved under its own name
    const download = screen.getByRole("link", { name: "Download invoice.pdf" });
    expect(download.getAttribute("download")).toBe("invoice.pdf");
    expect(download.getAttribute("href")).toBe("blob:file");
  });

  it("shows an image inside the chat", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ id: 7, status: "waiting", guest_session_id: "g" }, 201));
    await readyChat();
    lastSocket().receive({ type: "message", message: msg(6, "agent", "Here it is", { attachment: { id: 3, file_name: "cover.png", content_type: "image/png", size_bytes: 5000 } }) });
    expect(await screen.findByRole("img", { name: "cover.png" })).toBeTruthy();
  });
});

describe("Support agent chat queue (SHOP-295)", () => {
  const agent = { token: "a-token", role: "Support Agent" };
  const waiting = [
    { id: 5, status: "waiting", customer_name: null, is_guest: true, last_message: "Hello?", created_at: new Date(Date.now() - 4 * 60000).toISOString() },
    { id: 6, status: "waiting", customer_name: "Test Customer", is_guest: false, last_message: "Where is my order?", created_at: new Date().toISOString() },
  ];

  it("lists the waiting chats and claims one", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) =>
      options.method === "POST" ? ok({ id: 5, status: "active", agent_name: "Agent" }) : ok(waiting));
    renderWith(<SupportChatsPage />, { auth: agent, path: "/support" });
    expect(await screen.findByText("Hello?")).toBeTruthy();
    expect(screen.getByText("Test Customer")).toBeTruthy();
    expect(screen.getByText("Waiting 4 min")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Claim chat 5" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/support/chats/5"));
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(url)).toBe("/api/support/chats/5/claim");
    expect(options.headers.Authorization).toBe("Bearer a-token");
  });

  it("says when another agent was faster", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) =>
      options.method === "POST" ? ok({ detail: "Claimed" }, 409) : ok(waiting));
    renderWith(<SupportChatsPage />, { auth: agent, path: "/support" });
    fireEvent.click(await screen.findByRole("button", { name: "Claim chat 6" }));
    expect(await screen.findByText("Another agent has already taken this chat.")).toBeTruthy();
  });

  it("shows the agent's own chats under My chats", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).includes("view=mine") ? ok([{ ...waiting[1], status: "active", claimed_at: new Date().toISOString() }]) : ok([]));
    renderWith(<SupportChatsPage />, { auth: agent, path: "/support" });
    expect(await screen.findByText("No one is waiting.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "My chats" }));
    expect((await screen.findByRole("link", { name: "Open chat 6" })).getAttribute("href")).toBe("/support/chats/6");
    expect(spy.mock.calls.some(([u]) => String(u).endsWith("/support/chats?view=mine"))).toBe(true);
  });
});

describe("Support agent chat window (SHOP-296, SHOP-333)", () => {
  const agent = { token: "a-token", role: "Support Agent" };
  const customerData = {
    is_guest: false,
    profile: { name: "Test Customer", email: "customer@example.com", home_address: "Tuzla, Istanbul" },
    orders: [{ order_id: 4, status: "in-transit", total_price: "25.98", items: [] }],
    cart: [{ product_id: 3, name: "Kind of Blue", quantity: 2, price: "34.99" }],
    wishlist: [{ id: 7, name: "Abbey Road", price: "16.99" }],
  };

  it("connects with the agent's login and sends answers", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok(customerData));
    renderWith(<SupportChatPage />, { auth: agent, path: "/support/chats/6" });
    const ws = lastSocket();
    expect(ws.url).toMatch(/\/api\/chat\/ws\/6$/);
    ws.open();
    expect(ws.sent[0]).toEqual({ type: "auth", token: "a-token" });
    ws.receive({ type: "ready", status: "active", agent_name: "Agent", messages: [msg(1, "customer", "Where is my order?")] });
    expect(screen.getByText("You are helping this customer.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "It is on its way." } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(ws.sent[1]).toEqual({ type: "message", text: "It is on its way." });
  });

  it("shows who the customer is: profile, orders with status, cart and wish list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok(customerData));
    renderWith(<SupportChatPage />, { auth: agent, path: "/support/chats/6" });
    lastSocket().open();
    lastSocket().receive({ type: "ready", status: "active", agent_name: "Agent", messages: [] });
    expect(await screen.findByText("Test Customer")).toBeTruthy();
    expect(screen.getByText("customer@example.com")).toBeTruthy();
    expect(screen.getByText(/Order #4/)).toBeTruthy();
    expect(screen.getByText(/in transit/i)).toBeTruthy();
    expect(screen.getByText("Kind of Blue")).toBeTruthy();
    expect(screen.getByText("Abbey Road")).toBeTruthy();
  });

  it("shows Guest when the customer is not logged in", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ is_guest: true, profile: null, orders: [], cart: [], wishlist: [] }));
    renderWith(<SupportChatPage />, { auth: agent, path: "/support/chats/5" });
    lastSocket().open();
    lastSocket().receive({ type: "ready", status: "active", agent_name: "Agent", messages: [] });
    expect(await screen.findByRole("heading", { name: "Guest" })).toBeTruthy();
  });

  it("has no message box once the chat is closed", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok(customerData));
    renderWith(<SupportChatPage />, { auth: agent, path: "/support/chats/6" });
    lastSocket().open();
    lastSocket().receive({ type: "ready", status: "closed", agent_name: "Agent", messages: [] });
    expect(screen.getByText("This chat has ended.")).toBeTruthy();
    expect(screen.queryByLabelText("Message")).toBeNull();
  });
});
