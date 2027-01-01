# SHOP-353 (story SHOP-317): which files the chat accepts, who can send and open them, and who can see the
# customer's data. The main flows are in test_chat.py. Needs the database and Redis of docker-compose.yml.
import pytest
from fastapi.testclient import TestClient

import main
from main import app
from test_chat import (AGENT, PNG, claim, clean_chats, second_agent, send_file,  # noqa: F401 (fixtures)
                       start_customer, start_guest)
from test_notifications import CUSTOMER_ID, auth, run_sql

client = TestClient(app)


def stored_files():
    return list(main.CHAT_UPLOAD_DIR.iterdir())


def file_url(response):
    assert response.status_code == 201
    return f"/chat/attachments/{response.json()['attachment']['id']}"


EMAIL = "chat-customer2@test.local"


def delete_other_customer():
    of_user = "user_id = (SELECT id FROM users WHERE email = %s)"
    run_sql(f"DELETE FROM conversations WHERE {of_user}", (EMAIL,))
    run_sql(f"DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE {of_user})", (EMAIL,))
    run_sql(f"DELETE FROM orders WHERE {of_user}", (EMAIL,))
    run_sql("DELETE FROM users WHERE email = %s", (EMAIL,))


@pytest.fixture
def other_customer():
    """A second customer with an order and a wish list."""
    delete_other_customer()  # left over when an earlier run was stopped
    run_sql("INSERT INTO users (name, tax_id, email, home_address, password_hash, role_id) "
            "VALUES ('Second Customer', '9876543210', %s, 'Ankara', 'secret-hash', 1)", (EMAIL,))
    user_id = run_sql("SELECT id FROM users WHERE email = %s", (EMAIL,))[0]["id"]
    run_sql("INSERT INTO orders (user_id, total_price, card_last4, delivery_address) "
            "VALUES (%s, 34.99, '7391', 'Ankara')", (user_id,))
    order_id = run_sql("SELECT id FROM orders WHERE user_id = %s", (user_id,))[0]["id"]
    run_sql("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (%s, 3, 1, 34.99)",
            (order_id,))
    run_sql("INSERT INTO wishlist_items (user_id, product_id) VALUES (%s, 4)", (user_id,))
    yield {"id": user_id, "order_id": order_id, "headers": auth(user_id=user_id)}
    delete_other_customer()


# --- attachment checks: size, type, name ---

def test_the_limit_is_20_mb():
    assert main.MAX_FILE_BYTES == 20 * 1024 * 1024


def test_a_file_of_exactly_the_limit_is_accepted_and_one_byte_more_is_not(monkeypatch):
    monkeypatch.setattr(main, "MAX_FILE_BYTES", len(PNG))
    chat_id, guest = start_guest()
    assert send_file(chat_id, guest).status_code == 201
    assert send_file(chat_id, guest, PNG + b"0").status_code == 413
    assert len(stored_files()) == 1


@pytest.mark.parametrize("data, name", [
    (b"MZ program", "invoice.pdf"),
    (b"<svg xmlns='http://www.w3.org/2000/svg'/>", "logo.png"),
    (b"<html><script>alert(1)</script></html>", "clip.mp4"),
    (b"", "empty.png"),
])
def test_a_wrong_file_is_refused_whatever_its_name_says(data, name):
    chat_id, guest = start_guest()
    assert send_file(chat_id, guest, data, name).status_code == 415
    assert stored_files() == []
    assert client.get(f"/chat/conversations/{chat_id}/messages", headers=guest).json() == []


@pytest.mark.parametrize("data", [b"GIF87a....", b"GIF89a...."])
def test_gif_is_an_image(data):
    assert main.detect_file_type(data) == "image/gif"


def test_the_customers_file_name_never_reaches_the_disk():
    chat_id, guest = start_guest()
    message = send_file(chat_id, guest, name="../../main.py").json()
    assert message["attachment"]["file_name"] == "main.py"
    assert message["attachment"]["content_type"] == "image/png"  # from the content, not from .py
    [stored] = stored_files()
    assert "main" not in stored.name and stored.read_bytes() == PNG


def test_the_text_next_to_a_file_is_optional_but_limited():
    chat_id, guest = start_guest()
    assert send_file(chat_id, guest, text="   ").json()["text"] is None
    assert send_file(chat_id, guest, text="x" * (main.MAX_MESSAGE_LENGTH + 1)).status_code == 422
    assert client.post(f"/chat/conversations/{chat_id}/attachments", headers=guest).status_code == 422  # no file
    assert len(stored_files()) == 1


def test_the_file_is_deleted_when_the_message_cannot_be_saved(monkeypatch):
    def broken(*args):
        raise RuntimeError("database failed")
    monkeypatch.setattr(main, "save_message", broken)
    chat_id, guest = start_guest()
    with pytest.raises(RuntimeError):
        send_file(chat_id, guest)
    assert stored_files() == []


# --- who can send and open files ---

def test_only_the_two_sides_can_send_a_file(second_agent, other_customer):  # noqa: F811
    chat_id = start_customer()
    _, other_guest = start_guest()
    assert send_file(chat_id, AGENT).status_code == 404  # not claimed yet
    claim(chat_id)
    for stranger in ({}, other_guest, other_customer["headers"], auth("Support Agent", second_agent),
                     auth("Sales Manager", 2), auth("Product Manager", 3)):
        assert send_file(chat_id, stranger).status_code == 404
    assert stored_files() == []
    for side in (auth(), AGENT):
        assert send_file(chat_id, side).status_code == 201


def test_only_the_two_sides_can_open_a_file(second_agent, other_customer):  # noqa: F811
    chat_id = start_customer()
    url = file_url(send_file(chat_id, auth()))
    _, other_guest = start_guest()
    assert client.get(url, headers=AGENT).status_code == 404  # not claimed yet
    claim(chat_id)
    for stranger in ({}, other_guest, other_customer["headers"], auth("Support Agent", second_agent),
                     auth("Sales Manager", 2), auth("Product Manager", 3)):
        assert client.get(url, headers=stranger).status_code == 404
    for side in (auth(), AGENT):
        assert client.get(url, headers=side).content == PNG


def test_files_of_a_closed_chat_can_still_be_opened():
    chat_id, guest = start_guest()
    url = file_url(send_file(chat_id, guest))
    client.post(f"/chat/conversations/{chat_id}/close", headers=guest)
    assert client.get(url, headers=guest).content == PNG


def test_unknown_or_lost_file_returns_404():
    chat_id, guest = start_guest()
    url = file_url(send_file(chat_id, guest))
    stored_files()[0].unlink()
    assert client.get(url, headers=guest).status_code == 404
    assert client.get("/chat/attachments/999999", headers=guest).status_code == 404


# --- customer context ---

def context(chat_id, headers=AGENT):
    return client.get(f"/support/chats/{chat_id}/customer", headers=headers)


def test_the_agent_sees_the_customer_of_that_chat_only(other_customer):
    client.post("/chat/conversations", json={}, headers=other_customer["headers"])
    other_chat = run_sql("SELECT id FROM conversations WHERE user_id = %s", (other_customer["id"],))[0]["id"]
    first_chat = start_customer()
    claim(first_chat)
    assert context(other_chat).status_code == 404  # claiming one chat does not open the others
    claim(other_chat)
    data = context(other_chat).json()
    assert data["profile"]["name"] == "Second Customer"
    assert [o["order_id"] for o in data["orders"]] == [other_customer["order_id"]]
    assert [p["id"] for p in data["wishlist"]] == [4]
    first = context(first_chat).json()
    assert first["profile"]["name"] == "Test Customer"
    assert other_customer["order_id"] not in [o["order_id"] for o in first["orders"]]


def test_the_context_has_no_password_tax_id_or_card(other_customer):
    chat_id = client.post("/chat/conversations", json={}, headers=other_customer["headers"]).json()["id"]
    claim(chat_id)
    r = context(chat_id)
    assert r.status_code == 200 and len(r.json()["orders"]) == 1
    for secret in ("secret-hash", "9876543210", "7391", "password", "tax_id", "card"):
        assert secret not in r.text


def test_the_customer_cannot_open_the_agents_view():
    chat_id = start_customer()
    claim(chat_id)
    assert context(chat_id, auth(user_id=CUSTOMER_ID)).status_code == 403
    assert context(chat_id, {}).status_code == 401


def test_context_of_an_unknown_chat_returns_404():
    assert context(999999).status_code == 404
