# SHOP-321, SHOP-322: POST /orders/{id}/refunds
from datetime import datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)


class RefundCursor:
    """Fake cursor: remembers every query, fetchone answers one by one in the order main.py asks."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.queries = []
        self.lastrowid = 9

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchone(self):
        return self.answers.pop(0)


class RefundConnection:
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


def use_refund_db(monkeypatch, *answers):
    connection = RefundConnection(RefundCursor(answers))
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return connection


def make_item(status="delivered", days_ago=1, quantity=3, unit_price="40.00"):
    now = datetime.now()
    return {
        "id": 7,
        "quantity": quantity,
        "unit_price": Decimal(unit_price),
        "status": status,
        "created_at": now - timedelta(days=days_ago),
        "db_now": now,
    }


def already(count):
    """The answer of the 'how many were already requested' query (MySQL SUM gives a Decimal)."""
    return {"already_requested": Decimal(count)}


def auth_header(user_id=1):
    return {"Authorization": "Bearer " + create_access_token(user_id, "Customer")}


def ask_refund(quantity=1, headers=None, order_id=5, order_item_id=7):
    return client.post(
        f"/orders/{order_id}/refunds",
        json={"order_item_id": order_item_id, "quantity": quantity},
        headers=headers if headers is not None else auth_header(),
    )


def inserts(connection):
    return [q for q in connection._cursor.queries if q[0].lstrip().upper().startswith("INSERT")]


def test_refund_without_token_returns_401():
    response = client.post("/orders/5/refunds", json={"order_item_id": 7, "quantity": 1})
    assert response.status_code == 401


def test_refund_request_is_created(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    response = ask_refund(quantity=2)

    assert response.status_code == 201
    assert response.json() == {
        "refund_id": 9,
        "order_item_id": 7,
        "quantity": 2,
        "refund_amount": "80.00",
        "status": "requested",
    }
    assert connection.committed
    assert connection.closed
    assert len(inserts(connection)) == 1


def test_refund_amount_is_the_price_paid_times_quantity(monkeypatch):
    # SHOP-322: the amount comes from order_items.unit_price (the discounted price paid)
    connection = use_refund_db(monkeypatch, make_item(unit_price="25.50"), already(0))

    response = ask_refund(quantity=2)

    assert response.json()["refund_amount"] == "51.00"
    params = inserts(connection)[0][1]
    assert params == (7, 1, 2, Decimal("51.00"))


def test_refund_never_reads_the_current_product_price(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    ask_refund()

    for query, _ in connection._cursor.queries:
        assert "products" not in query


def test_item_is_looked_up_by_item_order_and_own_user(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    ask_refund(headers=auth_header(user_id=3), order_id=5, order_item_id=7)

    query, params = connection._cursor.queries[0]
    assert params == (7, 5, 3)
    assert "orders.user_id = %s" in query
    assert "order_items.order_id" in query


def test_unknown_or_foreign_item_returns_404(monkeypatch):
    connection = use_refund_db(monkeypatch, None)

    response = ask_refund()

    assert response.status_code == 404
    assert not connection.committed
    assert inserts(connection) == []
    assert connection.closed


@pytest.mark.parametrize("status", ["processing", "in-transit", "cancelled"])
def test_not_delivered_order_cannot_be_refunded(monkeypatch, status):
    connection = use_refund_db(monkeypatch, make_item(status=status))

    response = ask_refund()

    assert response.status_code == 400
    assert not connection.committed
    assert inserts(connection) == []
    assert connection.closed


def test_refund_after_30_days_returns_400(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(days_ago=31))

    response = ask_refund()

    assert response.status_code == 400
    assert not connection.committed
    assert inserts(connection) == []


def test_refund_on_day_29_is_allowed(monkeypatch):
    use_refund_db(monkeypatch, make_item(days_ago=29), already(0))

    response = ask_refund()

    assert response.status_code == 201


def test_quantity_above_what_was_bought_returns_400(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(quantity=3), already(0))

    response = ask_refund(quantity=4)

    assert response.status_code == 400
    assert not connection.committed
    assert inserts(connection) == []


def test_quantity_above_what_is_left_returns_400(monkeypatch):
    # bought 3, 2 already requested, so only 1 is left
    connection = use_refund_db(monkeypatch, make_item(quantity=3), already(2))

    response = ask_refund(quantity=2)

    assert response.status_code == 400
    assert not connection.committed
    assert inserts(connection) == []


def test_the_last_remaining_quantity_can_be_requested(monkeypatch):
    use_refund_db(monkeypatch, make_item(quantity=3), already(2))

    response = ask_refund(quantity=1)

    assert response.status_code == 201


def test_everything_already_requested_returns_400(monkeypatch):
    use_refund_db(monkeypatch, make_item(quantity=3), already(3))

    response = ask_refund(quantity=1)

    assert response.status_code == 400


def test_already_requested_counts_only_not_rejected_requests(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    ask_refund()

    query, params = connection._cursor.queries[1]
    assert "refund_requests" in query
    assert "<> 'rejected'" in query
    assert params == (7,)


@pytest.mark.parametrize("quantity", [0, -1])
def test_quantity_must_be_positive(monkeypatch, quantity):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    response = ask_refund(quantity=quantity)

    assert response.status_code == 422
    assert connection._cursor.queries == []


def test_missing_fields_return_422(monkeypatch):
    use_refund_db(monkeypatch, make_item(), already(0))

    response = client.post("/orders/5/refunds", json={"quantity": 1}, headers=auth_header())

    assert response.status_code == 422


def test_item_lookup_locks_the_row(monkeypatch):
    # SHOP-315: two refund requests for the same item must wait for each other
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    ask_refund()

    assert connection._cursor.queries[0][0].rstrip().endswith("FOR UPDATE")


def test_error_in_the_middle_rolls_back(monkeypatch):
    connection = use_refund_db(monkeypatch, make_item(), already(0))

    def broken_execute(query, params=None):
        if query.lstrip().upper().startswith("INSERT"):
            raise RuntimeError("database failed")
        connection._cursor.queries.append((query, params))

    connection._cursor.execute = broken_execute

    with pytest.raises(RuntimeError):
        ask_refund()

    assert connection.rolled_back
    assert not connection.committed
    assert connection.closed
