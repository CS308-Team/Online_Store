# Bugs found before the final demo. Uses the real database of docker-compose.yml.
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import main
from main import app
from test_notifications import auth, run_sql

client = TestClient(app, raise_server_exceptions=False)
EMAIL = "bugfix@example.com"
ACCOUNT = {"name": "Bug Fix", "tax_id": "1234567890", "email": EMAIL, "home_address": "Tuzla, Istanbul",
           "password": "Password1"}
PRODUCTS = (1, 2, 3)


def remove_user(email):
    for user in run_sql("SELECT id FROM users WHERE email = %s", (email,)):
        for table in ("deliveries", "refund_requests"):
            run_sql(f"DELETE FROM {table} WHERE user_id = %s", (user["id"],))
        run_sql("DELETE order_items FROM order_items JOIN orders ON orders.id = order_items.order_id "
                "WHERE orders.user_id = %s", (user["id"],))
        run_sql("DELETE FROM orders WHERE user_id = %s", (user["id"],))
        run_sql("DELETE FROM users WHERE id = %s", (user["id"],))


@pytest.fixture
def user(monkeypatch):
    """A new customer; products 1, 2, 3 have 100 in stock. Everything is put back afterwards."""
    monkeypatch.setattr(main, "email_invoice", lambda order_id, user_id: True)
    before = run_sql("SELECT id, quantity_in_stock, sold_count, is_active FROM products WHERE id IN (1, 2, 3)")
    run_sql("UPDATE products SET quantity_in_stock = 100 WHERE id IN (1, 2, 3)")
    remove_user(EMAIL)
    yield client.post("/register", json=ACCOUNT).json()["id"]
    remove_user(EMAIL)
    for p in before:
        run_sql("UPDATE products SET quantity_in_stock = %s, sold_count = %s, is_active = %s WHERE id = %s",
                (p["quantity_in_stock"], p["sold_count"], p["is_active"], p["id"]))


def order(user_id, *items):
    return client.post("/orders", headers=auth(user_id=user_id), json={
        "items": [{"product_id": product_id, "quantity": quantity} for product_id, quantity in items],
        "delivery_address": "Tuzla, Istanbul",
        "payment": {"card_holder": "Bug Fix", "card_number": "4111111111111111",
                    "expiry_month": 12, "expiry_year": 2035, "cvv": "123"}})


def stock(product_id):
    return run_sql("SELECT quantity_in_stock FROM products WHERE id = %s", (product_id,))[0]["quantity_in_stock"]


def test_same_product_twice_cannot_make_the_stock_negative(user):
    assert order(user, (1, 60), (1, 60)).status_code == 409
    assert stock(1) == 100
    created = order(user, (1, 20), (1, 30))
    assert created.status_code == 201 and stock(1) == 50
    items = client.get("/orders", headers=auth(user_id=user)).json()[0]["items"]
    assert [(i["product_id"], i["quantity"]) for i in items] == [(1, 50)]


def test_orders_with_the_same_products_in_another_order_do_not_deadlock(user):
    def buy(n):
        products = PRODUCTS if n % 2 else reversed(PRODUCTS)
        return order(user, *[(p, 1) for p in products]).status_code
    with ThreadPoolExecutor(8) as pool:
        assert set(pool.map(buy, range(40))) == {201}
    assert [stock(p) for p in PRODUCTS] == [60, 60, 60]


def test_deactivated_product_cannot_be_bought(user):
    run_sql("UPDATE products SET is_active = FALSE WHERE id = 1")
    r = client.post("/cart/items", json={"product_id": 1, "quantity": 1}, headers=auth(user_id=user))
    assert r.status_code == 400
    assert order(user, (1, 1)).status_code == 400
    assert stock(1) == 100


def test_cancelled_order_does_not_allow_a_review(user):
    headers = auth(user_id=user)
    order_id = order(user, (1, 1)).json()["order_id"]
    assert client.patch(f"/orders/{order_id}/cancel", headers=headers).status_code == 200
    assert client.post("/products/1/reviews", json={"rating": 5}, headers=headers).status_code == 403
    assert client.patch("/products/1/my-review", json={"comment": "Nice"}, headers=headers).status_code == 403
    assert client.get("/products/1/my-review", headers=headers).json()["delivered"] is False


def test_delivered_order_still_allows_a_review(user):
    order_id = order(user, (1, 1)).json()["order_id"]
    for status in ("in-transit", "delivered"):
        client.patch(f"/orders/{order_id}/status", json={"status": status}, headers=auth("Product Manager", 3))
    assert client.post("/products/1/reviews", json={"rating": 5}, headers=auth(user_id=user)).status_code == 201


def test_password_longer_than_bcrypt_allows(user):
    too_long = "ş" * 40  # 40 letters, 80 bytes
    assert client.post("/register", json={**ACCOUNT, "email": "long@example.com", "password": too_long}).status_code == 422
    assert client.post("/login", json={"email": EMAIL, "password": too_long}).status_code == 401
    assert client.post("/login", json={"email": EMAIL, "password": ACCOUNT["password"]}).status_code == 200


def test_same_email_registered_at_the_same_moment():
    remove_user(EMAIL)
    try:
        with ThreadPoolExecutor(6) as pool:
            codes = sorted(pool.map(lambda _: client.post("/register", json=ACCOUNT).status_code, range(6)))
        assert codes == [201, 409, 409, 409, 409, 409]
    finally:
        remove_user(EMAIL)


def test_too_large_stock_is_refused():
    r = client.patch("/products/1/stock", json={"stock": 10 ** 12}, headers=auth("Product Manager", 3))
    assert r.status_code == 422


def test_times_are_in_turkish_time(user):
    order(user, (1, 1))
    saved = datetime.fromisoformat(client.get("/orders", headers=auth(user_id=user)).json()[0]["created_at"])
    now = datetime.now(timezone(timedelta(hours=3))).replace(tzinfo=None)
    assert abs(now - saved) < timedelta(minutes=2)
