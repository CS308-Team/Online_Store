# SHOP-282, SHOP-283 (story SHOP-259): the sales manager lists invoices of a date range
# and downloads any invoice PDF
from datetime import datetime
from decimal import Decimal

from fastapi.testclient import TestClient

from main import app
from test_invoice import auth_header, use_fake_db

client = TestClient(app)

RANGE_ROWS = [
    {"order_id": 13, "customer_name": "Second Customer", "created_at": datetime(2026, 11, 27, 9, 0, 0),
     "total_price": Decimal("39.99"), "status": "delivered"},
    {"order_id": 12, "customer_name": "Test Customer", "created_at": datetime(2026, 11, 26, 14, 30, 0),
     "total_price": Decimal("109.97"), "status": "processing"},
]

NOVEMBER = "?start_date=2026-11-01&end_date=2026-11-30"


def sales_header(user_id=5):
    return auth_header(user_id=user_id, role="Sales Manager")


# --- SHOP-282: GET /sales/invoices?start_date=...&end_date=... ---

def test_invoices_in_range_returns_order_customer_date_total_status(monkeypatch):
    use_fake_db(monkeypatch, item_rows=RANGE_ROWS)
    response = client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    assert response.status_code == 200
    assert response.json() == [
        {"order_id": 13, "customer_name": "Second Customer", "created_at": "2026-11-27T09:00:00",
         "total_price": 39.99, "status": "delivered"},
        {"order_id": 12, "customer_name": "Test Customer", "created_at": "2026-11-26T14:30:00",
         "total_price": 109.97, "status": "processing"},
    ]


def test_end_date_is_included(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=RANGE_ROWS)
    client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    _, params = cursor.queries[0]
    # 30 November is included, so the query stops before 1 December 00:00
    assert params == (datetime(2026, 11, 1), datetime(2026, 12, 1))


def test_one_day_range_covers_that_whole_day(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=[])
    client.get("/sales/invoices?start_date=2026-11-26&end_date=2026-11-26", headers=sales_header())
    _, params = cursor.queries[0]
    assert params == (datetime(2026, 11, 26), datetime(2026, 11, 27))


def test_invoices_in_range_covers_all_customers_newest_first(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=RANGE_ROWS)
    client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    query, _ = cursor.queries[0]
    assert "orders.user_id = %s" not in query
    assert "orders.created_at >= %s AND orders.created_at < %s" in query
    assert "ORDER BY orders.created_at DESC, orders.id DESC" in query


def test_invoices_in_range_never_return_password_or_card(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=RANGE_ROWS)
    client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    query, _ = cursor.queries[0]
    assert "password" not in query
    assert "card" not in query


def test_no_invoices_in_range_returns_empty_list(monkeypatch):
    use_fake_db(monkeypatch, item_rows=[])
    response = client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    assert response.status_code == 200
    assert response.json() == []


def test_start_after_end_returns_400_without_a_query(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    response = client.get("/sales/invoices?start_date=2026-12-01&end_date=2026-11-01", headers=sales_header())
    assert response.status_code == 400
    assert response.json() == {"detail": "start_date must not be after end_date"}
    assert cursor.queries == []


def test_missing_date_returns_422():
    response = client.get("/sales/invoices?start_date=2026-11-01", headers=sales_header())
    assert response.status_code == 422


def test_invalid_date_returns_422():
    response = client.get("/sales/invoices?start_date=yesterday&end_date=2026-11-30", headers=sales_header())
    assert response.status_code == 422


def test_invoices_in_range_close_the_connection(monkeypatch):
    _, connection = use_fake_db(monkeypatch, item_rows=RANGE_ROWS)
    client.get("/sales/invoices" + NOVEMBER, headers=sales_header())
    assert connection.closed


def test_invoices_in_range_without_token_returns_401():
    assert client.get("/sales/invoices" + NOVEMBER).status_code == 401


def test_other_roles_cannot_list_invoices_in_range():
    for role in ["Customer", "Product Manager", "Support Agent"]:
        response = client.get("/sales/invoices" + NOVEMBER, headers=auth_header(role=role))
        assert response.status_code == 403, role


# --- SHOP-283: the sales manager downloads any invoice PDF ---

def test_sales_manager_downloads_any_customers_invoice_pdf(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    response = client.get("/orders/12/invoice/pdf", headers=sales_header(user_id=5))
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == 'attachment; filename="invoice_12.pdf"'
    assert response.content.startswith(b"%PDF")
    order_query, order_params = cursor.queries[0]
    assert "orders.user_id = %s" not in order_query
    assert order_params == (12,)


def test_sales_manager_missing_invoice_pdf_returns_404(monkeypatch):
    use_fake_db(monkeypatch, order_row=None)
    response = client.get("/orders/999/invoice/pdf", headers=sales_header())
    assert response.status_code == 404
    assert response.json() == {"detail": "Invoice not found"}


def test_support_agent_cannot_open_an_invoice(monkeypatch):  # SHOP-341: only customers and managers
    cursor, _ = use_fake_db(monkeypatch)
    for path in ("/orders/12/invoice", "/orders/12/invoice/pdf"):
        response = client.get(path, headers=auth_header(user_id=8, role="Support Agent"))
        assert response.status_code == 403, path
    assert cursor.queries == []
