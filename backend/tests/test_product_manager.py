# SHOP-227, SHOP-228, SHOP-229, SHOP-230 (story SHOP-160): product manager adds, edits and removes products
from decimal import Decimal

from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

PRODUCT_ROW = {
    "id": 9, "name": "Blue Train", "model": "LP-BT", "serial_number": "SN-VR-0009",
    "description": "John Coltrane jazz album on vinyl", "quantity_in_stock": 7,
    "price": Decimal("249.99"), "warranty_status": "No warranty", "distributor": "Groove Records",
    "sold_count": 0, "cost": Decimal("125.00"), "is_active": 1, "category_id": 2,
}

BODY = {
    "name": "Blue Train", "model": "LP-BT", "serial_number": "SN-VR-0009",
    "description": "John Coltrane jazz album on vinyl", "quantity_in_stock": 7,
    "warranty_status": "No warranty", "distributor": "Groove Records",
    "category_id": 2, "cost": None,
}


class FakeCursor:
    """Veritabanı yerine geçer: sorguları kaydeder, fetchone cevaplarını sırayla döner."""

    def __init__(self, fetchone_results=(), fetchall_result=()):
        self.fetchone_results = list(fetchone_results)
        self.fetchall_result = [dict(row) for row in fetchall_result]
        self.queries = []
        self.lastrowid = 9

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchone(self):
        return self.fetchone_results.pop(0) if self.fetchone_results else None

    def fetchall(self):
        return self.fetchall_result

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.committed = False
        self.closed = False

    def cursor(self):
        return self._cursor

    def commit(self):
        self.committed = True

    def close(self):
        self.closed = True


def use_fake_db(monkeypatch, fetchone_results=(), fetchall_result=()):
    cursor = FakeCursor(fetchone_results, fetchall_result)
    connection = FakeConnection(cursor)
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return cursor, connection


def auth(role="Product Manager", user_id=3):
    return {"Authorization": "Bearer " + create_access_token(user_id, role)}


def queries_with(cursor, text):
    return [(q, p) for q, p in cursor.queries if text in q]


# Answers to the SELECTs of a successful create: category exists, serial is free, saved row
CREATE_OK = [{"id": 2}, None, dict(PRODUCT_ROW)]
# Answers to the SELECTs of a successful edit: product exists, category exists, serial is free, saved row
UPDATE_OK = [{"id": 9, "price": Decimal("249.99")}, {"id": 2}, None, dict(PRODUCT_ROW)]


# --- SHOP-227: cost field, 50% of price by default, only for the product manager ---

def test_new_product_without_cost_keeps_cost_empty(monkeypatch):
    # SHOP-255: no price yet, so no 50% either; the sales manager's first price fills it in
    cursor, _ = use_fake_db(monkeypatch, CREATE_OK)
    client.post("/products", json=BODY, headers=auth())
    _, params = queries_with(cursor, "INSERT INTO products")[0]
    assert params[-1] is None


def test_edit_without_cost_uses_half_of_the_current_price(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, UPDATE_OK)
    client.put("/products/9", json=BODY, headers=auth())
    _, params = queries_with(cursor, "UPDATE products SET")[0]
    assert params[-2] == Decimal("125.00")  # 249.99 / 2 = 124.995 → 125.00, same as the DB default


def test_edit_without_cost_on_unpriced_product_keeps_cost_empty(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [{"id": 9, "price": None}, {"id": 2}, None, dict(PRODUCT_ROW)])
    client.put("/products/9", json=BODY, headers=auth())
    _, params = queries_with(cursor, "UPDATE products SET")[0]
    assert params[-2] is None


def test_typed_cost_is_saved(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, CREATE_OK)
    client.post("/products", json={**BODY, "cost": 180.5}, headers=auth())
    _, params = queries_with(cursor, "INSERT INTO products")[0]
    assert params[-1] == Decimal("180.5")


def test_negative_cost_returns_422():
    response = client.post("/products", json={**BODY, "cost": -1}, headers=auth())
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "cost"


def test_catalog_hides_cost_from_visitors(monkeypatch):
    use_fake_db(monkeypatch, fetchall_result=[PRODUCT_ROW])
    product = client.get("/products").json()[0]
    assert "cost" not in product
    assert product["name"] == "Blue Train"


def test_catalog_hides_cost_from_customers(monkeypatch):
    use_fake_db(monkeypatch, fetchall_result=[PRODUCT_ROW])
    assert "cost" not in client.get("/products", headers=auth("Customer")).json()[0]


def test_product_manager_sees_cost_in_list(monkeypatch):
    use_fake_db(monkeypatch, fetchall_result=[PRODUCT_ROW])
    assert client.get("/products", headers=auth()).json()[0]["cost"] == 125.0


def test_product_detail_hides_cost_from_customers(monkeypatch):
    use_fake_db(monkeypatch, [dict(PRODUCT_ROW)])
    response = client.get("/products/9", headers=auth("Customer"))
    assert response.status_code == 200
    assert "cost" not in response.json()


def test_product_manager_sees_cost_in_detail(monkeypatch):
    # The edit form loads the product with GET /products/{id}; without cost it would reset it to 50%
    use_fake_db(monkeypatch, [dict(PRODUCT_ROW)])
    assert client.get("/products/9", headers=auth()).json()["cost"] == 125.0


def test_invalid_token_on_catalog_is_treated_as_visitor(monkeypatch):
    use_fake_db(monkeypatch, [dict(PRODUCT_ROW)])
    response = client.get("/products/9", headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 200
    assert "cost" not in response.json()


# --- SHOP-228: is_active, inactive products hidden from catalog and search ---

def test_catalog_only_lists_active_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/products")
    assert "products.is_active = TRUE" in cursor.queries[0][0]


def test_search_and_category_only_list_active_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/products", params={"search": "jazz", "category_name": "Vinyl"})
    query, params = cursor.queries[0]
    assert "products.is_active = TRUE AND products.price IS NOT NULL AND categories.name = %s AND" in query
    assert params == ["Vinyl", "%jazz%", "%jazz%"]


def test_customer_cannot_ask_for_inactive_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/products", params={"include_inactive": "true"}, headers=auth("Customer"))
    assert "products.is_active = TRUE" in cursor.queries[0][0]


def test_visitor_cannot_ask_for_inactive_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/products", params={"include_inactive": "true"})
    assert "products.is_active = TRUE" in cursor.queries[0][0]


def test_product_manager_list_includes_inactive_products(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, fetchall_result=[{**PRODUCT_ROW, "is_active": 0}])
    response = client.get("/products", params={"include_inactive": "true"}, headers=auth())
    assert "is_active = TRUE" not in cursor.queries[0][0]
    assert response.json()[0]["is_active"] == 0


def test_product_manager_catalog_without_flag_stays_active_only(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/products", headers=auth())
    assert "products.is_active = TRUE" in cursor.queries[0][0]


# --- SHOP-229: create and update endpoints with input validation ---

def test_create_product_returns_201_and_the_saved_product(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, CREATE_OK)
    response = client.post("/products", json=BODY, headers=auth())
    assert response.status_code == 201
    assert response.json()["id"] == 9
    assert response.json()["cost"] == 125.0
    _, params = queries_with(cursor, "INSERT INTO products")[0]
    assert params[:8] == ("Blue Train", "LP-BT", "SN-VR-0009", "John Coltrane jazz album on vinyl", 7,
                          "No warranty", "Groove Records", 2)
    assert connection.committed and connection.closed


def test_create_product_without_token_returns_401():
    assert client.post("/products", json=BODY).status_code == 401


def test_customer_cannot_create_product():
    assert client.post("/products", json=BODY, headers=auth("Customer")).status_code == 403


def test_sales_manager_cannot_create_product():
    assert client.post("/products", json=BODY, headers=auth("Sales Manager")).status_code == 403


# --- SHOP-255: the product manager no longer sets the price (requirement 11) ---

def test_create_saves_no_price_even_if_one_is_sent(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, CREATE_OK)
    response = client.post("/products", json={**BODY, "price": 10}, headers=auth())
    assert response.status_code == 201
    query, params = queries_with(cursor, "INSERT INTO products")[0]
    assert "price" not in query
    assert 10 not in params


def test_edit_does_not_change_the_price(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, UPDATE_OK)
    response = client.put("/products/9", json={**BODY, "price": 10}, headers=auth())
    assert response.status_code == 200
    query, _ = queries_with(cursor, "UPDATE products SET")[0]
    assert "price" not in query


def test_stock_cannot_be_negative():
    response = client.post("/products", json={**BODY, "quantity_in_stock": -1}, headers=auth())
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "quantity_in_stock"


def test_every_requirement_9_field_is_required():
    for field in ("name", "model", "serial_number", "description", "quantity_in_stock",
                  "warranty_status", "distributor", "category_id"):
        body = {k: v for k, v in BODY.items() if k != field}
        response = client.post("/products", json=body, headers=auth())
        assert response.status_code == 422, field
        assert response.json()["detail"][0]["loc"][-1] == field


def test_empty_name_returns_422():
    assert client.post("/products", json={**BODY, "name": ""}, headers=auth()).status_code == 422


def test_unknown_category_returns_422_on_category_field(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [None])
    response = client.post("/products", json=BODY, headers=auth())
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "category_id"]
    assert not queries_with(cursor, "INSERT")
    assert not connection.committed


def test_used_serial_number_returns_409(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 2}, {"id": 4}])
    response = client.post("/products", json=BODY, headers=auth())
    assert response.status_code == 409
    assert response.json() == {"detail": "Another product already uses this serial number"}
    assert not queries_with(cursor, "INSERT")
    assert not connection.committed


def test_update_product_saves_every_field(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, UPDATE_OK)
    response = client.put("/products/9", json={**BODY, "cost": 100}, headers=auth())
    assert response.status_code == 200
    assert response.json()["id"] == 9
    _, params = queries_with(cursor, "UPDATE products SET")[0]
    assert params[-2:] == (Decimal("100"), 9)  # cost, then WHERE id
    assert connection.committed


def test_update_does_not_touch_sold_count_or_active_state(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, UPDATE_OK)
    client.put("/products/9", json=BODY, headers=auth())
    query, _ = queries_with(cursor, "UPDATE products SET")[0]
    assert "sold_count" not in query
    assert "is_active" not in query


def test_update_missing_product_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    response = client.put("/products/999", json=BODY, headers=auth())
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}


def test_update_keeping_own_serial_number_is_allowed(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, UPDATE_OK)
    client.put("/products/9", json=BODY, headers=auth())
    _, params = queries_with(cursor, "serial_number = %s AND id <> %s")[0]
    assert params == ("SN-VR-0009", 9)  # the product itself does not count as a duplicate


def test_update_with_another_products_serial_returns_409(monkeypatch):
    use_fake_db(monkeypatch, [{"id": 9}, {"id": 2}, {"id": 4}])
    response = client.put("/products/9", json=BODY, headers=auth())
    assert response.status_code == 409


def test_customer_cannot_update_product():
    assert client.put("/products/9", json=BODY, headers=auth("Customer")).status_code == 403


# --- SHOP-230: deactivate product endpoint (soft delete) ---

def test_deactivate_product_returns_204_and_keeps_the_row(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 9}])
    response = client.delete("/products/9", headers=auth())
    assert response.status_code == 204
    assert response.content == b""
    assert queries_with(cursor, "UPDATE products SET is_active = FALSE WHERE id = %s")[0][1] == (9,)
    assert not queries_with(cursor, "DELETE")
    assert connection.committed and connection.closed


def test_deactivate_missing_product_returns_404(monkeypatch):
    _, connection = use_fake_db(monkeypatch, [None])
    response = client.delete("/products/999", headers=auth())
    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}
    assert not connection.committed


def test_customer_cannot_deactivate_product():
    assert client.delete("/products/9", headers=auth("Customer")).status_code == 403


def test_deactivate_without_token_returns_401():
    assert client.delete("/products/9").status_code == 401
