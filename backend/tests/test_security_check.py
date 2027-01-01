# SHOP-337 (story SHOP-313): passwords are hashed and a full card number is never stored, logged or returned.
# Uses the real database, so it looks at what is really saved.
import logging

import pytest
from fastapi.testclient import TestClient

import main
from main import app
from test_notifications import auth, run_sql

client = TestClient(app)

PASSWORD = "Sprint5-Secret"
CARD_NUMBER = "4111222233334444"
CVV = "987"
PRODUCT_ID = 3


def register(email):
    r = client.post("/register", json={"name": "Security Check", "tax_id": "12345678901", "email": email,
                                       "home_address": "Tuzla, Istanbul", "password": PASSWORD})
    assert r.status_code == 201
    return r


@pytest.fixture
def users():
    """Two new customers with the same password. They and their orders are deleted afterwards."""
    emails = ["check1@example.com", "check2@example.com"]
    responses = [register(email) for email in emails]
    ids = [r.json()["id"] for r in responses]
    yield {"emails": emails, "ids": ids, "responses": responses}
    for user_id in ids:
        run_sql("DELETE FROM deliveries WHERE user_id = %s", (user_id,))
        run_sql("DELETE order_items FROM order_items JOIN orders ON orders.id = order_items.order_id "
                "WHERE orders.user_id = %s", (user_id,))
        run_sql("DELETE FROM orders WHERE user_id = %s", (user_id,))
        run_sql("DELETE FROM users WHERE id = %s", (user_id,))


@pytest.fixture
def order(users, monkeypatch, caplog):
    """An order paid with CARD_NUMBER; the stock is put back afterwards."""
    monkeypatch.setattr(main, "email_invoice", lambda order_id, user_id: True)
    before = run_sql("SELECT quantity_in_stock, sold_count FROM products WHERE id = %s", (PRODUCT_ID,))[0]
    with caplog.at_level(logging.DEBUG):
        r = client.post("/orders", headers=auth(user_id=users["ids"][0]), json={
            "items": [{"product_id": PRODUCT_ID, "quantity": 1}],
            "delivery_address": "Tuzla, Istanbul",
            "payment": {"card_holder": "Security Check", "card_number": CARD_NUMBER,
                        "expiry_month": 12, "expiry_year": 2035, "cvv": CVV},
        })
    assert r.status_code == 201
    yield r
    run_sql("UPDATE products SET quantity_in_stock = %s, sold_count = %s WHERE id = %s",
            (before["quantity_in_stock"], before["sold_count"], PRODUCT_ID))


def columns_containing(text):
    """Every table.column of the database that has the text somewhere in it."""
    columns = run_sql("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS "
                      "WHERE TABLE_SCHEMA = DATABASE()")
    assert columns
    return [f"{col['t']}.{col['c']}" for col in columns
            if run_sql(f"SELECT 1 FROM `{col['t']}` WHERE INSTR(CAST(`{col['c']}` AS CHAR), %s) > 0 LIMIT 1", (text,))]


# --- passwords ---

def test_password_is_stored_as_a_bcrypt_hash(users):
    saved = run_sql("SELECT password_hash FROM users WHERE id = %s", (users["ids"][0],))[0]["password_hash"]
    assert saved.startswith("$2b$") and len(saved) == 60
    assert main.check_password(PASSWORD, saved)
    assert not main.check_password("wrong password", saved)


def test_plain_password_is_nowhere_in_the_database(users):
    assert columns_containing("check1@example.com") == ["users.email"]  # the search itself works
    assert columns_containing(PASSWORD) == []


def test_same_password_gets_a_different_hash_for_each_user(users):
    rows = run_sql("SELECT password_hash FROM users WHERE id IN (%s, %s)", users["ids"])
    assert rows[0]["password_hash"] != rows[1]["password_hash"]


def test_every_account_has_a_hashed_password():
    rows = run_sql("SELECT email, password_hash FROM users")
    assert rows
    assert [row["email"] for row in rows if not row["password_hash"].startswith("$2b$")] == []


def test_password_and_hash_are_never_returned(users):
    headers = auth(user_id=users["ids"][0])
    login = client.post("/login", json={"email": users["emails"][0], "password": PASSWORD})
    assert login.status_code == 200
    for r in [users["responses"][0], login, client.get("/me", headers=headers), client.get("/profile", headers=headers)]:
        assert PASSWORD not in r.text and "password" not in r.text and "$2b$" not in r.text


# --- card data ---

def test_only_the_last_four_card_digits_are_stored(order):
    saved = run_sql("SELECT card_last4 FROM orders WHERE id = %s", (order.json()["order_id"],))[0]
    assert saved["card_last4"] == CARD_NUMBER[-4:]
    assert columns_containing(CARD_NUMBER) == []


def test_there_is_no_column_for_the_security_code():
    assert run_sql("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() "
                   "AND (COLUMN_NAME LIKE %s OR COLUMN_NAME LIKE %s)", ("%cvv%", "%cvc%")) == ()


def test_full_card_number_is_not_returned_or_logged(order, users, caplog):
    headers = auth(user_id=users["ids"][0])
    invoice = client.get(f"/orders/{order.json()['order_id']}/invoice", headers=headers)
    assert invoice.json()["card_last4"] == CARD_NUMBER[-4:]
    for r in [order, invoice, client.get("/orders", headers=headers)]:
        assert CARD_NUMBER not in r.text and "cvv" not in r.text
    assert CARD_NUMBER not in caplog.text
