# SHOP-285, SHOP-286 (story SHOP-260): revenue, cost and profit between two dates, with a daily breakdown
from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient

from main import app
from test_invoice import auth_header, use_fake_db

client = TestClient(app)

DAY_ROWS = [  # what the GROUP BY query returns: only the days that have orders
    {"day": date(2026, 11, 10), "revenue": Decimal("100.00"), "cost": Decimal("50.000")},
    {"day": date(2026, 11, 12), "revenue": Decimal("80.00"), "cost": Decimal("90.000")},
]

PERIOD = "?start_date=2026-11-10&end_date=2026-11-12"


def sales_header(user_id=5):
    return auth_header(user_id=user_id, role="Sales Manager")


def get_report(monkeypatch, rows=DAY_ROWS, query_string=PERIOD):
    cursor, connection = use_fake_db(monkeypatch, item_rows=rows)
    response = client.get("/sales/revenue" + query_string, headers=sales_header())
    return response, cursor, connection


# --- SHOP-285: revenue, cost and profit ---

def test_totals_are_revenue_cost_and_profit(monkeypatch):
    response, _, _ = get_report(monkeypatch)
    assert response.status_code == 200
    body = response.json()
    assert body["start_date"] == "2026-11-10"
    assert body["end_date"] == "2026-11-12"
    assert body["revenue"] == 180.0
    assert body["cost"] == 140.0
    assert body["profit"] == 40.0


def test_a_loss_is_a_negative_profit(monkeypatch):
    rows = [{"day": date(2026, 11, 10), "revenue": Decimal("50.00"), "cost": Decimal("80.000")}]
    response, _, _ = get_report(monkeypatch, rows=rows, query_string="?start_date=2026-11-10&end_date=2026-11-10")
    assert response.json()["profit"] == -30.0


def test_no_orders_gives_zero_totals(monkeypatch):
    response, _, _ = get_report(monkeypatch, rows=[])
    body = response.json()
    assert body["revenue"] == 0
    assert body["cost"] == 0
    assert body["profit"] == 0


def test_cost_is_rounded_to_cents(monkeypatch):
    rows = [{"day": date(2026, 11, 10), "revenue": Decimal("66.67"), "cost": Decimal("33.335")}]
    response, _, _ = get_report(monkeypatch, rows=rows, query_string="?start_date=2026-11-10&end_date=2026-11-10")
    assert response.json()["cost"] == 33.34  # half up, like the discount prices


def test_cancelled_orders_are_not_counted(monkeypatch):
    _, cursor, _ = get_report(monkeypatch)
    query, params = cursor.queries[0]
    assert "orders.status <> %s" in query
    assert "cancelled" in params


def test_cost_falls_back_to_half_of_the_price(monkeypatch):
    _, cursor, _ = get_report(monkeypatch)
    query, _ = cursor.queries[0]
    assert "COALESCE(products.cost, order_items.unit_price * 0.5)" in query


def test_revenue_query_uses_the_date_range_and_the_prices_paid(monkeypatch):
    _, cursor, _ = get_report(monkeypatch)
    query, params = cursor.queries[0]
    assert "orders.created_at >= %s AND orders.created_at < %s" in query
    assert "order_items.unit_price * order_items.quantity" in query  # price paid, not today's price
    assert str(params[0]) == "2026-11-10 00:00:00"
    assert str(params[1]) == "2026-11-13 00:00:00"  # the end date is included


# --- SHOP-286: daily breakdown for the chart ---

def test_daily_breakdown_has_one_row_per_day_even_without_orders(monkeypatch):
    response, _, _ = get_report(monkeypatch)
    assert response.json()["days"] == [
        {"date": "2026-11-10", "revenue": 100.0, "cost": 50.0, "profit": 50.0},
        {"date": "2026-11-11", "revenue": 0.0, "cost": 0.0, "profit": 0.0},
        {"date": "2026-11-12", "revenue": 80.0, "cost": 90.0, "profit": -10.0},
    ]


def test_daily_rows_add_up_to_the_totals(monkeypatch):
    body = get_report(monkeypatch)[0].json()
    assert sum(Decimal(str(d["revenue"])) for d in body["days"]) == Decimal(str(body["revenue"]))
    assert sum(Decimal(str(d["cost"])) for d in body["days"]) == Decimal(str(body["cost"]))
    assert sum(Decimal(str(d["profit"])) for d in body["days"]) == Decimal(str(body["profit"]))


def test_one_day_range_has_one_row(monkeypatch):
    response, _, _ = get_report(monkeypatch, rows=[], query_string="?start_date=2026-11-10&end_date=2026-11-10")
    assert [d["date"] for d in response.json()["days"]] == ["2026-11-10"]


# --- validation ---

def test_start_after_end_returns_400_without_a_query(monkeypatch):
    response, cursor, _ = get_report(monkeypatch, query_string="?start_date=2026-11-12&end_date=2026-11-10")
    assert response.status_code == 400
    assert cursor.queries == []


def test_range_longer_than_366_days_returns_400(monkeypatch):
    response, cursor, _ = get_report(monkeypatch, query_string="?start_date=2025-01-01&end_date=2026-12-31")
    assert response.status_code == 400
    assert cursor.queries == []


def test_366_days_are_allowed_and_367_are_not(monkeypatch):
    allowed, _, _ = get_report(monkeypatch, rows=[], query_string="?start_date=2026-01-01&end_date=2027-01-01")
    assert allowed.status_code == 200
    assert len(allowed.json()["days"]) == 366

    too_long, _, _ = get_report(monkeypatch, rows=[], query_string="?start_date=2026-01-01&end_date=2027-01-02")
    assert too_long.status_code == 400


def test_missing_date_returns_422():
    assert client.get("/sales/revenue?start_date=2026-11-10", headers=sales_header()).status_code == 422


def test_invalid_date_returns_422():
    assert client.get("/sales/revenue?start_date=abc&end_date=2026-11-10", headers=sales_header()).status_code == 422


def test_revenue_report_closes_the_connection(monkeypatch):
    _, _, connection = get_report(monkeypatch)
    assert connection.closed


# --- access ---

def test_revenue_without_token_returns_401():
    assert client.get("/sales/revenue" + PERIOD).status_code == 401


def test_other_roles_cannot_see_the_revenue():
    for role in ["Customer", "Product Manager", "Support Agent"]:
        response = client.get("/sales/revenue" + PERIOD, headers=auth_header(role=role))
        assert response.status_code == 403, role
