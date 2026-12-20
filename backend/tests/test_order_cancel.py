# SHOP-261 (subtasks SHOP-288, SHOP-289): PATCH /orders/{id}/cancel
import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

ITEMS = [{"product_id": 3, "quantity": 2}, {"product_id": 4, "quantity": 1}]


class CancelCursor:
    """Fake cursor: remembers every query, answers fetchone with the order and fetchall with its items."""

    def __init__(self, order, items):
        self.order = order
        self.items = items
        self.queries = []

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchone(self):
        return dict(self.order) if self.order else None

    def fetchall(self):
        return [dict(item) for item in self.items]


class CancelConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def cursor(self):
        return self._cursor

    def begin(self):
        pass

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


def use_cancel_db(monkeypatch, order, items=ITEMS):
    connection = CancelConnection(CancelCursor(order, items))
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return connection


def auth_header(user_id=1):
    return {"Authorization": "Bearer " + create_access_token(user_id, "Customer")}

def test_cancel_without_token_returns_401():
    response = client.patch("/orders/5/cancel")
    assert response.status_code == 401


def test_processing_order_is_cancelled(monkeypatch):
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id": 1})

    response = client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    assert response.status_code == 200
    assert response.json() == {"order_id": 5, "status": "cancelled", "returned_items": 2}
    assert connection.committed
    assert connection.closed

def test_items_go_back_to_stock(monkeypatch):
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id" : 1})

    client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    stock_updates = []

    for queries, params in connection._cursor.queries :
        if queries.startswith("UPDATE products"):
            stock_updates.append(params)

    assert stock_updates == [(2, 2, 3), (1, 1, 4)]


def test_order_is_marked_cancelled_and_delivery_closed(monkeypatch):
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id": 1})

    client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    queries = connection._cursor.queries
    assert ("UPDATE orders SET status = %s WHERE id = %s", ("cancelled", 5)) in queries
    assert any(query.startswith("UPDATE deliveries") and params == (5,) for query, params in queries)


def test_order_row_is_locked_before_anything_changes(monkeypatch):
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id": 1})

    client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    first_query, first_params = connection._cursor.queries[0]
    assert "FOR UPDATE" in first_query
    assert first_params == (5,)


def cancel_with_status(monkeypatch, status):
    connection = use_cancel_db(monkeypatch, {"status": status, "user_id": 1})
    response = client.patch("/orders/5/cancel", headers=auth_header(user_id=1))
    return response, connection


def assert_nothing_changed(connection):
    assert not connection.committed
    assert connection.rolled_back
    assert connection.closed
    assert not any(query.startswith("UPDATE") for query, params in connection._cursor.queries)


def test_in_transit_order_cannot_be_cancelled(monkeypatch):
    response, connection = cancel_with_status(monkeypatch, "in-transit")

    assert response.status_code == 400
    assert response.json() == {"detail": "Only processing orders can be cancelled"}
    assert_nothing_changed(connection)


def test_delivered_order_cannot_be_cancelled(monkeypatch):
    response, connection = cancel_with_status(monkeypatch, "delivered")

    assert response.status_code == 400
    assert_nothing_changed(connection)


def test_cancelled_order_cannot_be_cancelled_again(monkeypatch):
    # a second cancel must not give the stock back a second time
    response, connection = cancel_with_status(monkeypatch, "cancelled")

    assert response.status_code == 400
    assert_nothing_changed(connection)


def test_unknown_order_returns_404(monkeypatch):
    connection = use_cancel_db(monkeypatch, None)

    response = client.patch("/orders/999/cancel", headers=auth_header(user_id=1))

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}
    assert_nothing_changed(connection)


def test_other_customers_order_returns_404(monkeypatch):
    # the order belongs to user 2, the logged-in user is 1: same answer as a missing order
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id": 2})

    response = client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}
    assert_nothing_changed(connection)


def test_failure_in_the_middle_rolls_everything_back(monkeypatch):
    connection = use_cancel_db(monkeypatch, {"status": "processing", "user_id": 1})
    cursor = connection._cursor
    original_execute = cursor.execute

    def failing_execute(query, params=None):
        if query.startswith("UPDATE deliveries"):
            raise RuntimeError("database went away")
        original_execute(query, params)

    cursor.execute = failing_execute

    with pytest.raises(RuntimeError):
        client.patch("/orders/5/cancel", headers=auth_header(user_id=1))

    assert connection.rolled_back
    assert not connection.committed
    assert connection.closed
