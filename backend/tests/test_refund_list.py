# SHOP-309 (SHOP-324): GET /refunds, the sales manager's refund requests
from datetime import datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

ROW = {
    "id": 4,
    "order_id": 12,
    "customer_name": "Ayse Demir",
    "product_name": "Vinyl Turntable",
    "quantity": 2,
    "refund_amount": Decimal("80.00"),
    "status": "requested",
    "created_at": datetime(2026, 12, 18, 10, 30),
}


class ListCursor:
    """Fake cursor: remembers every query and answers fetchall with the given rows."""

    def __init__(self, rows):
        self.rows = rows
        self.queries = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchall(self):
        return [dict(row) for row in self.rows]


class ListConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.closed = False

    def cursor(self):
        return self._cursor

    def close(self):
        self.closed = True


def use_list_db(monkeypatch, rows):
    connection = ListConnection(ListCursor(rows))
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return connection


def header_for(role, user_id=2):
    return {"Authorization": "Bearer " + create_access_token(user_id, role)}


def test_refund_list_without_token_returns_401():
    response = client.get("/refunds")
    assert response.status_code == 401


@pytest.mark.parametrize("role", ["Customer", "Product Manager", "Support Agent"])
def test_other_roles_get_403(monkeypatch, role):
    connection = use_list_db(monkeypatch, [ROW])

    response = client.get("/refunds", headers=header_for(role))

    assert response.status_code == 403
    assert connection._cursor.queries == []


def test_sales_manager_gets_requested_refunds_by_default(monkeypatch):
    connection = use_list_db(monkeypatch, [ROW])

    response = client.get("/refunds", headers=header_for("Sales Manager"))

    assert response.status_code == 200
    query, params = connection._cursor.queries[0]
    assert params == ("requested",)
    assert "refund_requests.status = %s" in query
    assert connection.closed


def test_status_can_be_chosen(monkeypatch):
    connection = use_list_db(monkeypatch, [])

    response = client.get("/refunds?status=approved", headers=header_for("Sales Manager"))

    assert response.status_code == 200
    assert connection._cursor.queries[0][1] == ("approved",)


@pytest.mark.parametrize("status", ["requested", "approved", "rejected"])
def test_every_refund_status_is_accepted(monkeypatch, status):
    connection = use_list_db(monkeypatch, [])

    response = client.get(f"/refunds?status={status}", headers=header_for("Sales Manager"))

    assert response.status_code == 200
    assert connection._cursor.queries[0][1] == (status,)


def test_unknown_status_returns_422_and_does_not_query(monkeypatch):
    connection = use_list_db(monkeypatch, [ROW])

    response = client.get("/refunds?status=abc", headers=header_for("Sales Manager"))

    assert response.status_code == 422
    assert connection._cursor.queries == []


def test_refund_rows_are_returned_with_the_fields_the_page_needs(monkeypatch):
    use_list_db(monkeypatch, [ROW])

    response = client.get("/refunds", headers=header_for("Sales Manager"))

    assert response.json() == [
        {
            "id": 4,
            "order_id": 12,
            "customer_name": "Ayse Demir",
            "product_name": "Vinyl Turntable",
            "quantity": 2,
            "refund_amount": "80.00",
            "status": "requested",
            "created_at": "2026-12-18T10:30:00",
        }
    ]


def test_no_refund_requests_returns_empty_list(monkeypatch):
    use_list_db(monkeypatch, [])

    response = client.get("/refunds", headers=header_for("Sales Manager"))

    assert response.status_code == 200
    assert response.json() == []


def test_several_rows_keep_the_order_of_the_query(monkeypatch):
    second = dict(ROW, id=5, product_name="Cassette")
    use_list_db(monkeypatch, [ROW, second])

    response = client.get("/refunds", headers=header_for("Sales Manager"))

    assert [r["id"] for r in response.json()] == [4, 5]


def test_query_joins_the_four_tables_and_lists_oldest_first(monkeypatch):
    connection = use_list_db(monkeypatch, [])

    client.get("/refunds", headers=header_for("Sales Manager"))

    query = connection._cursor.queries[0][0]
    for table in ("order_items", "orders", "products", "users"):
        assert f"JOIN {table} ON" in query
    assert "ORDER BY refund_requests.created_at" in query
    assert "DESC" not in query
