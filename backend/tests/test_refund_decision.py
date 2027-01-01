# SHOP-309 (SHOP-325, SHOP-326): PATCH /refunds/{id}/approve and /reject
import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

REQUESTED = {"status": "requested", "quantity": 2, "product_id": 3}


class DecisionCursor:
    """Fake cursor: remembers every query, fetchone answers with the refund request.
    fail_on: raise an error when a query contains this text (to test the rollback)."""

    def __init__(self, refund, fail_on=None):
        self.refund = refund
        self.fail_on = fail_on
        self.queries = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=None):
        if self.fail_on and self.fail_on in query:
            raise RuntimeError("database failed")
        self.queries.append((query, params))

    def fetchone(self):
        return dict(self.refund) if self.refund else None


class DecisionConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.began = False
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def cursor(self):
        return self._cursor

    def begin(self):
        self.began = True

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


def use_decision_db(monkeypatch, refund, fail_on=None):
    connection = DecisionConnection(DecisionCursor(refund, fail_on))
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return connection


def header_for(role="Sales Manager", user_id=2):
    return {"Authorization": "Bearer " + create_access_token(user_id, role)}


def updates(connection, table):
    return [q for q in connection._cursor.queries if q[0].startswith(f"UPDATE {table}")]


# ---------- approve (SHOP-325) ----------

def test_approve_without_token_returns_401():
    assert client.patch("/refunds/4/approve").status_code == 401


@pytest.mark.parametrize("role", ["Customer", "Product Manager", "Support Agent"])
def test_approve_other_roles_get_403(monkeypatch, role):
    connection = use_decision_db(monkeypatch, REQUESTED)

    response = client.patch("/refunds/4/approve", headers=header_for(role))

    assert response.status_code == 403
    assert connection._cursor.queries == []


def test_approve_returns_the_product_to_stock_and_marks_the_refund(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED)

    response = client.patch("/refunds/4/approve", headers=header_for())

    assert response.status_code == 200
    assert response.json() == {"refund_id": 4, "status": "approved"}
    stock = updates(connection, "products")
    assert len(stock) == 1
    assert "quantity_in_stock = quantity_in_stock + %s" in stock[0][0]
    assert stock[0][1] == (2, 3)  # 2 items back to product 3
    marked = updates(connection, "refund_requests")
    assert len(marked) == 1
    assert "status = 'approved'" in marked[0][0]
    assert "decided_at = NOW()" in marked[0][0]
    assert marked[0][1] == (4,)
    assert connection.began
    assert connection.committed
    assert not connection.rolled_back
    assert connection.closed


def test_approve_locks_the_refund_row(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED)

    client.patch("/refunds/4/approve", headers=header_for())

    query, params = connection._cursor.queries[0]
    assert "FOR UPDATE" in query
    assert params == (4,)


def test_approve_unknown_refund_returns_404(monkeypatch):
    connection = use_decision_db(monkeypatch, None)

    response = client.patch("/refunds/99/approve", headers=header_for())

    assert response.status_code == 404
    assert not connection.committed
    assert connection.rolled_back
    assert updates(connection, "products") == []
    assert connection.closed


@pytest.mark.parametrize("status", ["approved", "rejected"])
def test_approve_a_decided_refund_returns_400_and_changes_nothing(monkeypatch, status):
    connection = use_decision_db(monkeypatch, dict(REQUESTED, status=status))

    response = client.patch("/refunds/4/approve", headers=header_for())

    assert response.status_code == 400
    assert not connection.committed
    assert connection.rolled_back
    assert updates(connection, "products") == []
    assert updates(connection, "refund_requests") == []


def test_approve_failure_in_the_middle_rolls_everything_back(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED, fail_on="UPDATE refund_requests")

    with pytest.raises(RuntimeError):
        client.patch("/refunds/4/approve", headers=header_for())

    assert connection.rolled_back
    assert not connection.committed
    assert connection.closed


# ---------- reject (SHOP-326) ----------

def test_reject_without_token_returns_401():
    assert client.patch("/refunds/4/reject").status_code == 401


@pytest.mark.parametrize("role", ["Customer", "Product Manager", "Support Agent"])
def test_reject_other_roles_get_403(monkeypatch, role):
    connection = use_decision_db(monkeypatch, REQUESTED)

    response = client.patch("/refunds/4/reject", headers=header_for(role))

    assert response.status_code == 403
    assert connection._cursor.queries == []


def test_reject_marks_the_refund_and_leaves_the_stock_alone(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED)

    response = client.patch("/refunds/4/reject", headers=header_for())

    assert response.status_code == 200
    assert response.json() == {"refund_id": 4, "status": "rejected"}
    assert updates(connection, "products") == []
    marked = updates(connection, "refund_requests")
    assert len(marked) == 1
    assert "status = 'rejected'" in marked[0][0]
    assert "decided_at = NOW()" in marked[0][0]
    assert marked[0][1] == (4,)
    assert connection.committed
    assert not connection.rolled_back
    assert connection.closed


def test_reject_locks_the_refund_row(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED)

    client.patch("/refunds/4/reject", headers=header_for())

    query, params = connection._cursor.queries[0]
    assert "FOR UPDATE" in query
    assert params == (4,)


def test_reject_unknown_refund_returns_404(monkeypatch):
    connection = use_decision_db(monkeypatch, None)

    response = client.patch("/refunds/99/reject", headers=header_for())

    assert response.status_code == 404
    assert not connection.committed
    assert connection.rolled_back


@pytest.mark.parametrize("status", ["approved", "rejected"])
def test_reject_a_decided_refund_returns_400_and_changes_nothing(monkeypatch, status):
    connection = use_decision_db(monkeypatch, dict(REQUESTED, status=status))

    response = client.patch("/refunds/4/reject", headers=header_for())

    assert response.status_code == 400
    assert not connection.committed
    assert updates(connection, "refund_requests") == []
    assert updates(connection, "products") == []


def test_reject_failure_rolls_back(monkeypatch):
    connection = use_decision_db(monkeypatch, REQUESTED, fail_on="UPDATE refund_requests")

    with pytest.raises(RuntimeError):
        client.patch("/refunds/4/reject", headers=header_for())

    assert connection.rolled_back
    assert not connection.committed
    assert connection.closed
