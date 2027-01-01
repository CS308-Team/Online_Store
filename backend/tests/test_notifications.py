# SHOP-278, SHOP-279 (story SHOP-258): wish list users are notified, in the app and by e-mail, when a product is discounted
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import invoice_mail
import main
from main import app, create_access_token
from test_product_manager import PRODUCT_ROW, queries_with, use_fake_db

client = TestClient(app)

CUSTOMER_ID, OTHER_USER_ID = 1, 4  # seed users: Test Customer, Test Support Agent
GUITAR, LAST_VINYL = 8, 7


def auth(role="Customer", user_id=CUSTOMER_ID):
    return {"Authorization": f"Bearer {create_access_token(user_id, role)}"}


def discount(product_ids, rate):
    return client.post("/products/discount", json={"product_ids": product_ids, "rate": rate},
                       headers=auth("Sales Manager", 2))


def run_sql(query, params=()):
    connection = main.get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params)
            rows = cursor.fetchall()
        connection.commit()
        return rows
    finally:
        connection.close()


def my_notifications(user_id=CUSTOMER_ID):
    return client.get("/notifications", headers=auth(user_id=user_id)).json()


@pytest.fixture
def emails(monkeypatch):
    """Catches the discount e-mails instead of sending them."""
    sent = []
    monkeypatch.setattr(main, "send_discount_email", lambda customer, products: sent.append((customer, products)))
    return sent


@pytest.fixture
def wish_list():
    """The test customer has the guitar and the vinyl in the wish list; prices and rows are put back afterwards."""
    prices = {pid: client.get(f"/products/{pid}").json()["price"] for pid in (GUITAR, LAST_VINYL)}
    for pid in (GUITAR, LAST_VINYL):
        run_sql("INSERT IGNORE INTO wishlist_items (user_id, product_id) VALUES (%s, %s)", (CUSTOMER_ID, pid))
    yield {pid: Decimal(str(price)) for pid, price in prices.items()}
    run_sql("DELETE FROM notifications WHERE product_id IN (%s, %s)", (GUITAR, LAST_VINYL))
    run_sql("DELETE FROM wishlist_items WHERE user_id = %s AND product_id IN (%s, %s)",
            (CUSTOMER_ID, GUITAR, LAST_VINYL))
    for pid, price in prices.items():
        client.patch(f"/products/{pid}/price", json={"price": price}, headers=auth("Sales Manager", 2))


# --- SHOP-278: a notification for every user whose wish list has the product ---

def test_discount_notifies_the_wish_list_owner(wish_list, emails):
    r = discount([GUITAR], 20)
    assert r.status_code == 200
    assert r.json()[0]["notified_users"] == 1
    note = my_notifications()[0]
    assert note["product_id"] == GUITAR
    assert note["is_read"] in (0, False)
    assert Decimal(str(note["old_price"])) == wish_list[GUITAR]
    assert Decimal(str(note["new_price"])) == (wish_list[GUITAR] * Decimal("0.8")).quantize(Decimal("0.01"))
    assert "Acoustic Guitar" in note["message"] and "20% off" in note["message"]


def test_users_without_the_product_get_nothing(wish_list, emails):
    discount([GUITAR], 20)
    assert all(n["product_id"] != GUITAR for n in my_notifications(OTHER_USER_ID))


def test_ending_or_shrinking_a_discount_notifies_nobody(wish_list, emails):
    discount([GUITAR], 30)
    before = len(my_notifications())
    discount([GUITAR], 10)  # price goes up
    discount([GUITAR], 0)   # discount ends
    assert len(my_notifications()) == before


def test_bigger_discount_notifies_again(wish_list, emails):
    discount([GUITAR], 10)
    discount([GUITAR], 30)
    assert len([n for n in my_notifications() if n["product_id"] == GUITAR]) == 2


def test_deactivated_product_notifies_nobody(monkeypatch):
    row = {**PRODUCT_ROW, "is_active": 0, "original_price": None}
    cursor, _ = use_fake_db(monkeypatch, fetchall_result=[row])
    r = discount([row["id"]], 20)
    assert r.json()[0]["notified_users"] == 0
    assert not queries_with(cursor, "INSERT INTO notifications")


# --- SHOP-279: e-mail, sent after the discount is saved ---

def test_one_email_per_user_lists_every_discounted_product(wish_list, emails):
    discount([GUITAR, LAST_VINYL], 25)
    assert len(emails) == 1
    customer, products = emails[0]
    assert customer["email"] == "customer@example.com"
    assert {p["name"] for p in products} == {"Acoustic Guitar",
                                             client.get(f"/products/{LAST_VINYL}").json()["name"]}
    sent_flags = run_sql("SELECT email_sent FROM notifications WHERE user_id = %s AND product_id = %s",
                         (CUSTOMER_ID, GUITAR))
    assert sent_flags[0]["email_sent"] == 1


def test_failed_email_keeps_the_discount_and_the_notification(wish_list, monkeypatch):
    def broken(customer, products):
        raise OSError("SMTP server down")
    monkeypatch.setattr(main, "send_discount_email", broken)
    r = discount([GUITAR], 20)
    assert r.status_code == 200
    assert Decimal(str(client.get(f"/products/{GUITAR}").json()["discount_rate"])) == 20
    rows = run_sql("SELECT email_sent FROM notifications WHERE user_id = %s AND product_id = %s",
                   (CUSTOMER_ID, GUITAR))
    assert len(rows) == 1 and rows[0]["email_sent"] == 0


def test_no_email_when_nobody_is_notified(wish_list, emails):
    discount([GUITAR], 0)
    assert emails == []


def test_discount_email_text(monkeypatch):
    sent = []
    monkeypatch.setattr(invoice_mail, "send_message", lambda message, settings: sent.append(message))
    invoice_mail.send_discount_email(
        {"name": "Anıl Yolcu", "email": "customer@example.com"},
        [{"name": "Acoustic Guitar", "old_price": Decimal("4500.00"), "new_price": Decimal("3600.00")}],
    )
    message = sent[0]
    assert message["To"] == "customer@example.com"
    assert message["Subject"] == "A product in your wish list is now cheaper"
    body = message.get_content()
    assert "Hello Anıl Yolcu" in body
    assert "- Acoustic Guitar: 3,600.00 TL (was 4,500.00 TL)" in body


# --- SHOP-278: list, unread count, mark as read ---

def test_unread_count_and_mark_as_read(wish_list, emails):
    start = client.get("/notifications/unread/count", headers=auth()).json()["unread"]
    discount([GUITAR, LAST_VINYL], 15)
    assert client.get("/notifications/unread/count", headers=auth()).json()["unread"] == start + 2
    note_id = my_notifications()[0]["id"]
    r = client.patch(f"/notifications/{note_id}/read", headers=auth())
    assert r.status_code == 200 and r.json() == {"id": note_id, "is_read": True}
    assert client.get("/notifications/unread/count", headers=auth()).json()["unread"] == start + 1


def test_cannot_mark_someone_elses_notification(wish_list, emails):
    discount([GUITAR], 15)
    note_id = my_notifications()[0]["id"]
    r = client.patch(f"/notifications/{note_id}/read", headers=auth(user_id=OTHER_USER_ID))
    assert r.status_code == 404


def test_unknown_notification_returns_404():
    assert client.patch("/notifications/999999/read", headers=auth()).status_code == 404


def test_notifications_need_a_token():
    assert client.get("/notifications").status_code == 401
    assert client.get("/notifications/unread/count").status_code == 401
    assert client.patch("/notifications/1/read").status_code == 401
