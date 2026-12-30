# Live chat: SHOP-292, 293, 294 (story SHOP-262), SHOP-297, 298 (story SHOP-263), SHOP-311, SHOP-312.
# Needs the database and Redis of docker-compose.yml.
from concurrent.futures import ThreadPoolExecutor

import pytest
import redis
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import main
from main import app, create_access_token
from test_notifications import CUSTOMER_ID, auth, run_sql

client = TestClient(app)
AGENT_ID = 4
AGENT = auth("Support Agent", AGENT_ID)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 50


@pytest.fixture(autouse=True)
def clean_chats(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "CHAT_UPLOAD_DIR", tmp_path)
    run_sql("DELETE FROM conversations")
    yield
    run_sql("DELETE FROM conversations")


@pytest.fixture
def second_agent():
    run_sql("INSERT INTO users (name, tax_id, email, home_address, password_hash, role_id) "
            "VALUES ('Second Agent', '5', 'agent2@test.local', 'Istanbul', 'x', 4)")
    user_id = run_sql("SELECT id FROM users WHERE email = 'agent2@test.local'")[0]["id"]
    yield user_id
    run_sql("DELETE FROM conversations")
    run_sql("DELETE FROM users WHERE id = %s", (user_id,))


def start_guest():
    chat = client.post("/chat/conversations", json={}).json()
    return chat["id"], {"X-Guest-Session": chat["guest_session_id"]}


def start_customer():
    return client.post("/chat/conversations", json={}, headers=auth()).json()["id"]


def claim(chat_id, headers=AGENT):
    return client.post(f"/support/chats/{chat_id}/claim", headers=headers)


def connect(ws, **login):
    ws.send_json({"type": "auth", **login})
    return ws.receive_json()


def token(role="Customer", user_id=CUSTOMER_ID):
    return create_access_token(user_id, role)


def say(ws, text):
    ws.send_json({"type": "message", "text": text})


# --- SHOP-293: the conversation belongs to the customer or to a guest session ---

def test_guest_chat_gets_a_session_id_and_is_continued_with_it():
    first = client.post("/chat/conversations", json={})
    assert first.status_code == 201 and len(first.json()["guest_session_id"]) >= 40
    again = client.post("/chat/conversations", json={"guest_session_id": first.json()["guest_session_id"]})
    assert again.status_code == 200 and again.json() == first.json()


def test_a_session_id_made_up_by_the_browser_is_not_used():
    assert client.post("/chat/conversations", json={"guest_session_id": "1"}).json()["guest_session_id"] != "1"


def test_customer_chat_is_linked_to_the_customer():
    chat = client.post("/chat/conversations", json={}, headers=auth()).json()
    assert chat["guest_session_id"] is None
    assert run_sql("SELECT user_id FROM conversations WHERE id = %s", (chat["id"],))[0]["user_id"] == CUSTOMER_ID


def test_two_tabs_of_a_customer_share_one_chat():
    with ThreadPoolExecutor(8) as pool:
        ids = set(pool.map(lambda _: start_customer(), range(8)))
    assert len(ids) == 1


def test_a_closed_chat_is_not_continued():
    first = start_customer()
    assert client.post(f"/chat/conversations/{first}/close", headers=auth()).json()["status"] == "closed"
    assert start_customer() != first


def test_staff_cannot_start_a_chat():
    assert client.post("/chat/conversations", json={}, headers=AGENT).status_code == 403


# --- SHOP-294: WebSocket for guests and logged-in users ---

def test_guest_and_agent_talk_in_real_time():
    chat_id, guest = start_guest()
    url = f"/chat/ws/{chat_id}"
    with client.websocket_connect(url) as customer:
        ready = connect(customer, guest_session_id=guest["X-Guest-Session"])
        assert ready["type"] == "ready" and ready["role"] == "customer" and ready["status"] == "waiting"
        say(customer, "  Merhaba, şarkı çalmıyor 🎵 ")
        message = customer.receive_json()["message"]
        assert message["text"] == "Merhaba, şarkı çalmıyor 🎵"
        assert (message["sender"], message["sender_name"]) == ("customer", "Guest")

        claim(chat_id)
        assert customer.receive_json() == {"type": "claimed", "agent_name": "Test Support Agent"}
        with client.websocket_connect(url) as agent:
            ready = connect(agent, token=token("Support Agent", AGENT_ID))
            assert ready["role"] == "agent" and [m["id"] for m in ready["messages"]] == [message["id"]]
            say(agent, "How can I help?")
            for side in (customer, agent):
                received = side.receive_json()["message"]
                assert (received["sender"], received["text"]) == ("agent", "How can I help?")
            client.post(f"/chat/conversations/{chat_id}/close", headers=guest)
            assert agent.receive_json() == {"type": "closed"}
            assert customer.receive_json() == {"type": "closed"}


def test_customer_connects_with_the_token():
    chat_id = start_customer()
    with client.websocket_connect(f"/chat/ws/{chat_id}") as ws:
        connect(ws, token=token())
        say(ws, "Hello")
        assert ws.receive_json()["message"]["sender_name"] == "Test Customer"


def close_code(chat_id, first_message):
    with client.websocket_connect(f"/chat/ws/{chat_id}") as ws:
        ws.send_json(first_message)
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    return closed.value.code


def test_strangers_cannot_connect():
    chat_id, _ = start_guest()
    assert close_code(chat_id, {"type": "message", "text": "hi"}) == 4401
    assert close_code(chat_id, {"type": "auth"}) == 4401
    assert close_code(chat_id, {"type": "auth", "token": "broken"}) == 4401
    assert close_code(chat_id, {"type": "auth", "guest_session_id": "şwrong"}) == 4404
    assert close_code(chat_id, {"type": "auth", "token": token()}) == 4404
    assert close_code(chat_id, {"type": "auth", "token": token("Support Agent", AGENT_ID)}) == 4404  # not claimed
    assert close_code(999999, {"type": "auth", "token": token()}) == 4404


def test_a_silent_socket_is_closed(monkeypatch):
    monkeypatch.setattr(main, "CHAT_LOGIN_SECONDS", 0.05)
    with client.websocket_connect(f"/chat/ws/{start_customer()}") as ws:
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    assert closed.value.code == 4401


def test_bad_messages_get_an_error_and_the_chat_goes_on():
    with client.websocket_connect(f"/chat/ws/{start_customer()}") as ws:
        connect(ws, token=token())
        ws.send_text("not json")
        assert ws.receive_json()["type"] == "error"
        for bad in ({"type": "message", "text": "   "}, {"type": "message", "text": "x" * 2001},
                    {"type": "message", "text": 5}, ["list"]):
            ws.send_json(bad)
            assert ws.receive_json()["type"] == "error"
        say(ws, "still here")
        assert ws.receive_json()["message"]["text"] == "still here"


def test_message_is_saved_even_when_redis_is_down(monkeypatch):
    def broken(*args):
        raise redis.ConnectionError("down")
    monkeypatch.setattr(main.redis_client, "publish", broken)
    chat_id = start_customer()
    main.save_message(chat_id, {"id": CUSTOMER_ID, "role": "Customer"}, None, "saved")
    assert client.get(f"/chat/conversations/{chat_id}/messages", headers=auth()).json()[0]["text"] == "saved"


def test_history_over_http():
    chat_id, guest = start_guest()
    for text in ("one", "two"):
        main.save_message(chat_id, None, guest["X-Guest-Session"], text)
    url = f"/chat/conversations/{chat_id}/messages"
    messages = client.get(url, headers=guest).json()
    assert [m["text"] for m in messages] == ["one", "two"]
    assert [m["text"] for m in client.get(url, headers=guest, params={"after_id": messages[0]["id"]}).json()] == ["two"]
    assert client.get(url).status_code == 404
    assert client.get(url, headers=auth()).status_code == 404


# --- SHOP-297, SHOP-298: queue and claim ---

def test_queue_lists_waiting_chats_oldest_first():
    guest_chat, guest = start_guest()
    customer_chat = start_customer()
    main.save_message(guest_chat, None, guest["X-Guest-Session"], "Help please")
    queue = client.get("/support/chats", headers=AGENT).json()
    assert [(c["id"], c["customer_name"], c["is_guest"], c["last_message"]) for c in queue] == [
        (guest_chat, "Guest", True, "Help please"), (customer_chat, "Test Customer", False, None)]
    assert "guest_session_id" not in queue[0]  # it would let the agent write as the guest


def test_claimed_chat_leaves_the_queue_and_is_listed_as_mine():
    chat_id = start_customer()
    assert claim(chat_id).json() == {"id": chat_id, "status": "active", "agent_name": "Test Support Agent"}
    assert client.get("/support/chats", headers=AGENT).json() == []
    assert [c["id"] for c in client.get("/support/chats?view=mine", headers=AGENT).json()] == [chat_id]
    assert claim(chat_id).status_code == 200  # clicking twice is fine


def test_only_one_of_two_agents_can_claim_at_the_same_moment(second_agent):
    agents = [AGENT, auth("Support Agent", second_agent)]
    for _ in range(10):
        chat_id, _guest = start_guest()
        with ThreadPoolExecutor(2) as pool:
            codes = sorted(pool.map(lambda headers: claim(chat_id, headers).status_code, agents))
        assert codes == [200, 409]


def test_claim_unknown_and_closed_chat():
    chat_id, guest = start_guest()
    client.post(f"/chat/conversations/{chat_id}/close", headers=guest)
    assert claim(chat_id).status_code == 409
    assert claim(999999).status_code == 404


def test_support_endpoints_are_only_for_support_agents():
    chat_id = start_customer()
    for method, url in [("GET", "/support/chats"), ("POST", f"/support/chats/{chat_id}/claim"),
                        ("GET", f"/support/chats/{chat_id}/customer")]:
        assert client.request(method, url).status_code == 401
        for role in ("Customer", "Sales Manager", "Product Manager"):
            assert client.request(method, url, headers=auth(role)).status_code == 403


# --- SHOP-312: the customer's data next to the chat ---

def test_agent_sees_the_customers_profile_orders_cart_and_wish_list():
    chat_id = start_customer()
    client.post("/wishlist", json={"product_id": 3}, headers=auth())
    try:
        assert client.get(f"/support/chats/{chat_id}/customer", headers=AGENT).status_code == 404  # not claimed
        claim(chat_id)
        data = client.get(f"/support/chats/{chat_id}/customer", headers=AGENT).json()
        assert data["is_guest"] is False
        assert data["profile"] == {"name": "Test Customer", "email": "customer@example.com",
                                   "home_address": "Tuzla, Istanbul"}  # no tax ID
        assert data["orders"] == client.get("/orders", headers=auth()).json()
        assert data["cart"] == client.get("/cart", headers=auth()).json()
        assert [p["id"] for p in data["wishlist"]] == [3]
    finally:
        client.delete("/wishlist/3", headers=auth())


def test_guest_has_no_linked_data():
    chat_id, _ = start_guest()
    claim(chat_id)
    assert client.get(f"/support/chats/{chat_id}/customer", headers=AGENT).json() == {
        "is_guest": True, "profile": None, "orders": [], "cart": [], "wishlist": []}


def test_customer_data_is_closed_to_other_agents_and_after_the_chat(second_agent):
    chat_id = start_customer()
    claim(chat_id)
    url = f"/support/chats/{chat_id}/customer"
    assert client.get(url, headers=auth("Support Agent", second_agent)).status_code == 404
    client.post(f"/chat/conversations/{chat_id}/close", headers=AGENT)
    assert client.get(url, headers=AGENT).status_code == 409


# --- SHOP-311: files ---

def send_file(chat_id, headers, data=PNG, name="photo.png", **form):
    return client.post(f"/chat/conversations/{chat_id}/attachments", headers=headers,
                       files={"file": (name, data)}, data=form)


def test_file_arrives_live_and_both_sides_can_open_it():
    chat_id, guest = start_guest()
    claim(chat_id)
    with client.websocket_connect(f"/chat/ws/{chat_id}") as agent:
        connect(agent, token=token("Support Agent", AGENT_ID))
        assert send_file(chat_id, guest, text="The broken record").status_code == 201
        message = agent.receive_json()["message"]
    attachment = message["attachment"]
    assert message["text"] == "The broken record"
    assert (attachment["file_name"], attachment["content_type"], attachment["size_bytes"]) == (
        "photo.png", "image/png", len(PNG))
    url = f"/chat/attachments/{attachment['id']}"
    for headers in (guest, AGENT):
        r = client.get(url, headers=headers)
        assert r.content == PNG and r.headers["content-type"] == "image/png"
        assert r.headers["content-disposition"].startswith("attachment")
    assert client.get(url).status_code == 404
    assert client.get(url, headers=auth()).status_code == 404


@pytest.mark.parametrize("data, content_type", [
    (b"%PDF-1.7 ...", "application/pdf"),
    (b"\xff\xd8\xff\xe0 jpeg", "image/jpeg"),
    (b"RIFF\x00\x00\x00\x00WEBPVP8 ", "image/webp"),
    (b"\x00\x00\x00\x20ftypisom....", "video/mp4"),
    (b"\x00\x00\x00\x14ftypqt  ....", "video/quicktime"),
    (b"\x1a\x45\xdf\xa3 \x42\x82\x84webm", "video/webm"),
    (b"\x00\x00\x00\x18ftypheic....", None),
    (b"<script>alert(1)</script>", None),
    (b"<svg xmlns='http://www.w3.org/2000/svg'/>", None),
    (b"MZ program", None),
    (b"", None),
])
def test_type_comes_from_the_content(data, content_type):
    assert main.detect_file_type(data) == content_type


def test_refused_files_leave_nothing_behind(monkeypatch):
    chat_id, guest = start_guest()
    assert send_file(chat_id, guest, b"<script>", "photo.png").status_code == 415
    with monkeypatch.context() as limit:
        limit.setattr(main, "MAX_FILE_BYTES", 20)
        assert send_file(chat_id, guest).status_code == 413
    client.post(f"/chat/conversations/{chat_id}/close", headers=guest)
    assert send_file(chat_id, guest).status_code == 409
    assert send_file(chat_id, {}).status_code == 404
    assert list(main.CHAT_UPLOAD_DIR.iterdir()) == []


def test_file_name_cannot_be_a_path():
    assert main.clean_file_name("../../etc/passwd") == "passwd"
    assert main.clean_file_name("C:\\x\\fatura.pdf") == "fatura.pdf"
    assert main.clean_file_name("a\r\nb.png") == "ab.png"
    assert main.clean_file_name("..") == "file"
