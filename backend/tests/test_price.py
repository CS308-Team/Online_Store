from decimal import Decimal

from fastapi.testclient import TestClient

import main
from main import app, create_access_token
from test_product_manager import PRODUCT_ROW, FakeConnection, queries_with, use_fake_db

client = TestClient(app)

PRODUCT_ID = 8  # Acoustic Guitar


def auth(role):
    return {"Authorization": f"Bearer {create_access_token(1, role)}"}


def set_price(value, role="Sales Manager", product_id=PRODUCT_ID):
    return client.patch(f"/products/{product_id}/price", json={"price": value}, headers=auth(role))


def current_price():
    return client.get(f"/products/{PRODUCT_ID}").json()["price"]


def test_sales_manager_updates_price():
    old = current_price()
    try:
        r = set_price("123.45")
        assert r.status_code == 200
        assert float(r.json()["old_price"]) == float(old)
        assert float(r.json()["new_price"]) == 123.45
        assert float(current_price()) == 123.45
    finally:
        set_price(old)


def test_new_price_shows_in_catalog():
    old = current_price()
    try:
        set_price("77.70")
        products = client.get("/products").json()
        guitar = next(p for p in products if p["id"] == PRODUCT_ID)
        assert float(guitar["price"]) == 77.70
    finally:
        set_price(old)


def test_price_change_keeps_other_fields():
    before = client.get(f"/products/{PRODUCT_ID}", headers=auth("Product Manager")).json()
    try:
        set_price("55.00")
        after = client.get(f"/products/{PRODUCT_ID}", headers=auth("Product Manager")).json()
        for field in ["name", "quantity_in_stock", "cost", "is_active", "category_id"]:
            assert after[field] == before[field]
    finally:
        set_price(before["price"])


def test_zero_or_negative_price_returns_422():
    assert set_price(0).status_code == 422
    assert set_price(-5).status_code == 422


def test_price_with_more_than_two_decimals_returns_422():
    assert set_price("10.999").status_code == 422


def test_missing_or_text_price_returns_422():
    r = client.patch(f"/products/{PRODUCT_ID}/price", json={}, headers=auth("Sales Manager"))
    assert r.status_code == 422
    assert set_price("abc").status_code == 422


def test_unknown_product_returns_404():
    assert set_price(10, product_id=999999).status_code == 404


def test_other_roles_cannot_update_price():
    for role in ["Customer", "Product Manager", "Support Agent"]:
        assert set_price(10, role).status_code == 403


def test_no_token_cannot_update_price():
    r = client.patch(f"/products/{PRODUCT_ID}/price", json={"price": 10})
    assert r.status_code == 401


# --- SHOP-255: a product without a price is not on sale (fake DB, no rows are added) ---

UNPRICED_ROW = {**PRODUCT_ROW, "price": None, "cost": None}


class OrderFakeConnection(FakeConnection):
    def begin(self):
        pass

    def rollback(self):
        self.rolled_back = True


def test_first_price_fills_an_empty_cost_with_half(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"price": None}])
    r = set_price("249.99")
    assert r.status_code == 200
    assert r.json()["old_price"] is None
    query, params = queries_with(cursor, "UPDATE products SET price")[0]
    assert "COALESCE(cost, %s)" in query  # a cost already typed by the product manager is kept
    assert params == (Decimal("249.99"), Decimal("125.00"), PRODUCT_ID)
    assert connection.committed


def test_visitors_and_customers_do_not_see_unpriced_products(monkeypatch):
    for headers in [{}, auth("Customer"), auth("Support Agent")]:
        cursor, _ = use_fake_db(monkeypatch)
        client.get("/products", headers=headers)
        assert "products.price IS NOT NULL" in cursor.queries[0][0]


def test_managers_see_unpriced_products_in_the_list(monkeypatch):
    for role in ["Sales Manager", "Product Manager"]:
        cursor, _ = use_fake_db(monkeypatch, fetchall_result=[dict(UNPRICED_ROW)])
        response = client.get("/products", headers=auth(role))
        assert "price IS NOT NULL" not in cursor.queries[0][0]
        assert response.json()[0]["price"] is None


def test_unpriced_product_detail_is_404_for_customers(monkeypatch):
    for headers in [{}, auth("Customer")]:
        use_fake_db(monkeypatch, [dict(UNPRICED_ROW)])
        assert client.get("/products/9", headers=headers).status_code == 404


def test_unpriced_product_detail_opens_for_managers(monkeypatch):
    for role in ["Sales Manager", "Product Manager"]:
        use_fake_db(monkeypatch, [dict(UNPRICED_ROW)])
        assert client.get("/products/9", headers=auth(role)).status_code == 200


def test_unpriced_product_cannot_be_added_to_cart(monkeypatch):
    _, connection = use_fake_db(monkeypatch, [{"quantity_in_stock": 5, "price": None}])
    r = client.post("/cart/items", json={"product_id": 9, "quantity": 1}, headers=auth("Customer"))
    assert r.status_code == 400
    assert r.json() == {"detail": "This product has no price yet and cannot be bought"}
    assert not connection.committed


def test_cart_merge_skips_unpriced_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [{"quantity_in_stock": 5, "price": None}])
    r = client.post("/cart/merge", json={"items": [{"product_id": 9, "quantity": 1}]},
                    headers=auth("Customer"))
    assert r.status_code == 200
    assert not queries_with(cursor, "INSERT INTO cart_items")


def test_unpriced_product_cannot_be_ordered(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [{"price": None, "quantity_in_stock": 5}])
    connection = OrderFakeConnection(cursor)
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    body = {
        "items": [{"product_id": 9, "quantity": 1}],
        "delivery_address": "Orta Mahalle, Tuzla, Istanbul",
        "payment": {"card_holder": "Anil Yolcu", "card_number": "4111111111111111",
                    "expiry_month": 12, "expiry_year": 2028, "cvv": "123"},
    }
    r = client.post("/orders", json=body, headers=auth("Customer"))
    assert r.status_code == 400
    assert not queries_with(cursor, "INSERT INTO orders")
    assert not connection.committed
