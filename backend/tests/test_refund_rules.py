# SHOP-352 (story SHOP-317): the refund rules together: 30 days, the discounted price, back to stock.
# The single endpoints are tested in test_refund_request.py and test_refund_decision.py with a fake database.
# The tests with the `shop` fixture use the real one, with their own customer and product.
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

import main
from main import app
from test_notifications import auth, run_sql
from test_refund_request import already, ask_refund, inserts, make_item, use_refund_db

client = TestClient(app)
SALES = auth("Sales Manager", 2)
EMAIL = "refund-rules@test.local"
SERIAL = "TEST-REFUND-RULES"


# --- 30-day rule: the exact limit, both times come from the database ---

NOW = datetime(2026, 12, 15, 12, 0, 0)


def ask_after(monkeypatch, age):
    connection = use_refund_db(monkeypatch, dict(make_item(), created_at=NOW - age, db_now=NOW), already(0))
    return ask_refund(), connection


@pytest.mark.parametrize("age", [timedelta(0), timedelta(days=30) - timedelta(seconds=1), timedelta(days=30)])
def test_refund_is_allowed_until_the_30_days_are_full(monkeypatch, age):
    response, connection = ask_after(monkeypatch, age)
    assert response.status_code == 201
    assert connection.committed


def test_refund_is_refused_one_second_after_30_days(monkeypatch):
    response, connection = ask_after(monkeypatch, timedelta(days=30, seconds=1))
    assert response.status_code == 400
    assert "30 days" in response.json()["detail"]
    assert inserts(connection) == []


# --- real database ---

class Shop:
    def __init__(self, user_id, product_id):
        self.product_id = product_id
        self.customer = auth("Customer", user_id)

    def discount(self, rate):
        r = client.post("/products/discount", json={"product_ids": [self.product_id], "rate": rate}, headers=SALES)
        assert r.status_code == 200

    def buy(self, quantity):
        """Checkout and delivery; returns (order_id, order_item_id)."""
        r = client.post("/orders", headers=self.customer, json={
            "items": [{"product_id": self.product_id, "quantity": quantity}],
            "delivery_address": "Test Address",
            "payment": {"card_holder": "Test User", "card_number": "4111111111111111",
                        "expiry_month": 12, "expiry_year": 2099, "cvv": "123"}})
        assert r.status_code == 201
        order_id = r.json()["order_id"]
        run_sql("UPDATE orders SET status = 'delivered', delivered_at = NOW() WHERE id = %s", (order_id,))
        return order_id, run_sql("SELECT id FROM order_items WHERE order_id = %s", (order_id,))[0]["id"]

    def ask(self, order, quantity):
        order_id, item_id = order
        return client.post(f"/orders/{order_id}/refunds", headers=self.customer,
                           json={"order_item_id": item_id, "quantity": quantity})

    def decide(self, refund, decision):
        return client.patch(f"/refunds/{refund.json()['refund_id']}/{decision}", headers=SALES)

    def stock(self):
        return run_sql("SELECT quantity_in_stock FROM products WHERE id = %s",
                       (self.product_id,))[0]["quantity_in_stock"]


def delete_shop():
    of_order = "WHERE order_id IN (SELECT id FROM orders WHERE user_id = (SELECT id FROM users WHERE email = %s))"
    of_user = "WHERE user_id = (SELECT id FROM users WHERE email = %s)"
    run_sql(f"DELETE FROM refund_requests {of_user}", (EMAIL,))
    run_sql(f"DELETE FROM deliveries {of_user}", (EMAIL,))
    run_sql(f"DELETE FROM order_items {of_order}", (EMAIL,))
    run_sql(f"DELETE FROM orders {of_user}", (EMAIL,))
    run_sql("DELETE FROM users WHERE email = %s", (EMAIL,))
    run_sql("DELETE FROM products WHERE serial_number = %s", (SERIAL,))


@pytest.fixture
def shop(monkeypatch):
    """A customer and a product of 100.00 TL with 10 in stock. No e-mail is sent."""
    monkeypatch.setattr(main, "send_invoice_email", lambda *args: None)
    monkeypatch.setattr(main, "send_refund_email", lambda *args: None)
    delete_shop()  # left over when an earlier run was stopped
    run_sql("INSERT INTO users (name, tax_id, email, home_address, password_hash, role_id) "
            "VALUES ('Refund Tester', '1234567890', %s, 'Istanbul', 'x', 1)", (EMAIL,))
    run_sql("INSERT INTO products (name, model, serial_number, description, quantity_in_stock, price, "
            "warranty_status, distributor, category_id) "
            "VALUES ('Refund Test Product', 'M1', %s, 'Test', 10, 100.00, '2 years', 'Test', 1)", (SERIAL,))
    yield Shop(run_sql("SELECT id FROM users WHERE email = %s", (EMAIL,))[0]["id"],
               run_sql("SELECT id FROM products WHERE serial_number = %s", (SERIAL,))[0]["id"])
    delete_shop()


def test_the_30_days_start_at_the_purchase_not_at_the_delivery(shop):
    order = shop.buy(1)
    run_sql("UPDATE orders SET created_at = NOW() - INTERVAL 32 DAY WHERE id = %s", (order[0],))  # delivered today
    assert shop.ask(order, 1).status_code == 400


@pytest.mark.parametrize("hours, status", [(-1, 201), (1, 400)])
def test_the_limit_does_not_depend_on_the_time_zone_of_the_server(shop, hours, status):
    # MySQL writes UTC; with the local clock of Python (UTC+3) the 30 days ended 3 hours early
    order = shop.buy(1)
    run_sql("UPDATE orders SET created_at = NOW() - INTERVAL 30 DAY - INTERVAL %s HOUR WHERE id = %s",
            (hours, order[0]))
    assert shop.ask(order, 1).status_code == status


# --- the refund is the price that was paid ---

def test_refund_keeps_the_discount_after_the_campaign_ends(shop):
    shop.discount(20)
    order = shop.buy(2)
    shop.discount(0)
    assert shop.ask(order, 2).json()["refund_amount"] == "160.00"


def test_a_discount_after_the_purchase_does_not_lower_the_refund(shop):
    order = shop.buy(1)
    shop.discount(50)
    assert shop.ask(order, 1).json()["refund_amount"] == "100.00"


def test_a_new_price_does_not_change_the_refund(shop):
    order = shop.buy(1)
    assert client.patch(f"/products/{shop.product_id}/price", json={"price": 250}, headers=SALES).status_code == 200
    assert shop.ask(order, 1).json()["refund_amount"] == "100.00"


def test_cents_of_a_discounted_price_are_refunded_exactly(shop):
    shop.discount(33.33)  # 66.67 each
    order = shop.buy(3)
    assert shop.ask(order, 3).json()["refund_amount"] == "200.01"


# --- back to stock ---

def test_only_the_approval_returns_the_product_to_stock(shop):
    order = shop.buy(3)
    assert shop.stock() == 7
    refund = shop.ask(order, 2)
    assert shop.stock() == 7  # the product has not come back yet
    assert shop.decide(refund, "approve").status_code == 200
    assert shop.stock() == 9  # only the 2 returned ones, not the 3 bought ones


def test_the_same_refund_is_added_to_the_stock_once(shop):
    refund = shop.ask(shop.buy(1), 1)
    shop.decide(refund, "approve")
    assert shop.decide(refund, "approve").status_code == 400
    assert shop.decide(refund, "reject").status_code == 400
    assert shop.stock() == 10


def test_a_rejected_refund_leaves_the_stock_and_can_be_requested_again(shop):
    order = shop.buy(1)
    first = shop.ask(order, 1)
    assert shop.ask(order, 1).status_code == 400  # already waiting for a decision
    shop.decide(first, "reject")
    assert shop.stock() == 9
    assert shop.decide(shop.ask(order, 1), "approve").status_code == 200
    assert shop.stock() == 10


def test_items_can_be_returned_in_parts_but_never_more_than_bought(shop):
    order = shop.buy(3)
    for quantity in (1, 2):
        assert shop.decide(shop.ask(order, quantity), "approve").status_code == 200
    assert shop.ask(order, 1).status_code == 400
    assert shop.stock() == 10


def test_a_deactivated_product_still_goes_back_to_stock(shop):
    refund = shop.ask(shop.buy(1), 1)
    run_sql("UPDATE products SET is_active = FALSE WHERE id = %s", (shop.product_id,))
    assert shop.decide(refund, "approve").status_code == 200
    assert shop.stock() == 10
