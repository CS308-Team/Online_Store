# Live chat API

For the chat pages (SHOP-290, 291, 295, 296) and the frontend parts of SHOP-311 and SHOP-312.
Start the services first: `docker compose up -d` (MySQL and Redis), then `pip install -r requirements.txt`.

**Who is calling:** a customer or agent sends `Authorization: Bearer <token>`. A guest sends
`X-Guest-Session: <guest_session_id>`. Someone who is not in the chat gets 404.

| Request | Who | Answer |
|---|---|---|
| `POST /chat/conversations` `{ guest_session_id? }` | customer, guest | 201 new or 200 open chat: `{ id, status, guest_session_id }`. A guest keeps `guest_session_id` in the browser and sends it next time. |
| `GET /chat/conversations/{id}/messages?after_id=0` | both sides | list of messages |
| `POST /chat/conversations/{id}/attachments` (form data: `file`, `text?`) | both sides | 201 message · 409 closed · 413 over 20 MB · 415 not a PDF, image or video |
| `GET /chat/attachments/{id}` | both sides | the file. Load it with `fetch` and the header above, then show `URL.createObjectURL(blob)`. |
| `POST /chat/conversations/{id}/close` | both sides | `{ id, status: "closed" }` |
| `GET /support/chats` | support agent | queue, longest waiting first: `[{ id, status, customer_name, is_guest, last_message, last_message_at, created_at, claimed_at }]` |
| `GET /support/chats?view=mine` | support agent | the agent's own open chats, same fields |
| `POST /support/chats/{id}/claim` | support agent | `{ id, status, agent_name }` · 409 claimed by someone else or closed |
| `GET /support/chats/{id}/customer` | agent who claimed it | `{ is_guest, profile, orders, cart, wishlist }`; for a guest `profile` is null and the lists are empty |

Status: `waiting` → `active` (claimed) → `closed`.

Message: `{ id, conversation_id, sender: "customer" | "agent", sender_name, text, created_at, attachment }`,
where `attachment` is null or `{ id, file_name, content_type, size_bytes }`. `text` is null for a file without a text.

## WebSocket: `/chat/ws/{id}` (through Vite: `/api/chat/ws/{id}`)

```js
const scheme = location.protocol === "https:" ? "wss" : "ws";
const ws = new WebSocket(`${scheme}://${location.host}/api/chat/ws/${id}`);
ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token })); // guest: { type: "auth", guest_session_id }
ws.onmessage = (e) => handle(JSON.parse(e.data));
ws.send(JSON.stringify({ type: "message", text })); // after "ready"; 1–2000 characters
```

| Event | Meaning |
|---|---|
| `{ type: "ready", role, status, agent_name, messages }` | connected; `messages` is the whole history |
| `{ type: "message", message }` | new message, also your own: show it when it arrives here |
| `{ type: "claimed", agent_name }` | an agent took the chat |
| `{ type: "closed" }` | the chat ended |
| `{ type: "error", detail }` | your last message was not sent |

Close codes: 1000 chat closed · 4401 no valid login · 4404 not your chat · 1011 server or Redis problem.
After any other close, connect again: `ready` brings the messages that were missed.
