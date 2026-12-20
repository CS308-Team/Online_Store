# SHOP-225, SHOP-226 (story SHOP-159): product manager views invoices
from datetime import datetime
from decimal import Decimal

from fastapi.testclient import TestClient

from main import app
from test_invoice import auth_header, use_fake_db

client = TestClient(app)

INVOICE_LIST_ROWS = [
    {"order_id": 13, "customer_name": "Second Customer",
     "created_at": datetime(2026, 11, 27, 9, 0, 0), "total_price": Decimal("39.99")},
    {"order_id": 12, "customer_name": "Test Customer",
     "created_at": datetime(2026, 11, 26, 14, 30, 0), "total_price": Decimal("109.97")},
]


def manager_header(user_id=7):
    return auth_header(user_id=user_id, role="Product Manager")


# --- SHOP-225: invoice list endpoint for product manager ---

def test_invoice_list_returns_order_no_customer_date_total(monkeypatch):
    use_fake_db(monkeypatch, item_rows=INVOICE_LIST_ROWS)
    response = client.get("/invoices", headers=manager_header())
    assert response.status_code == 200
    assert response.json() == [
        {"order_id": 13, "customer_name": "Second Customer",
         "created_at": "2026-11-27T09:00:00", "total_price": 39.99},
        {"order_id": 12, "customer_name": "Test Customer",
         "created_at": "2026-11-26T14:30:00", "total_price": 109.97},
    ]


def test_invoice_list_covers_all_customers_newest_first(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=INVOICE_LIST_ROWS)
    client.get("/invoices", headers=manager_header())
    query, params = cursor.queries[0]
    assert "user_id = %s" not in query  # tüm müşterilerin siparişleri
    assert "ORDER BY orders.created_at DESC, orders.id DESC" in query
    assert params is None


def test_invoice_list_never_returns_password_or_card(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, item_rows=INVOICE_LIST_ROWS)
    client.get("/invoices", headers=manager_header())
    query, _ = cursor.queries[0]
    assert "password" not in query
    assert "card" not in query


def test_invoice_list_empty_returns_empty_list(monkeypatch):
    use_fake_db(monkeypatch, item_rows=[])
    response = client.get("/invoices", headers=manager_header())
    assert response.status_code == 200
    assert response.json() == []


def test_invoice_list_closes_the_connection(monkeypatch):
    _, connection = use_fake_db(monkeypatch, item_rows=INVOICE_LIST_ROWS)
    client.get("/invoices", headers=manager_header())
    assert connection.closed


def test_invoice_list_without_token_returns_401():
    assert client.get("/invoices").status_code == 401


def test_customer_cannot_see_invoice_list():
    assert client.get("/invoices", headers=auth_header(role="Customer")).status_code == 403


def test_sales_manager_cannot_see_invoice_list():
    assert client.get("/invoices", headers=auth_header(role="Sales Manager")).status_code == 403


# --- SHOP-226: product manager can open and download any invoice ---

def test_product_manager_reads_any_customers_invoice(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    response = client.get("/orders/12/invoice", headers=manager_header(user_id=7))
    assert response.status_code == 200
    assert response.json()["customer"]["name"] == "Test Customer"
    order_query, order_params = cursor.queries[0]
    assert "orders.user_id = %s" not in order_query
    assert order_params == (12,)  # yöneticinin kendi id'si filtrelenmiyor


def test_product_manager_missing_invoice_returns_404(monkeypatch):
    use_fake_db(monkeypatch, order_row=None)
    response = client.get("/orders/999/invoice", headers=manager_header())
    assert response.status_code == 404
    assert response.json() == {"detail": "Invoice not found"}


def test_customer_invoice_still_filtered_by_own_id(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/orders/12/invoice", headers=auth_header(user_id=42))
    order_query, order_params = cursor.queries[0]
    assert "orders.user_id = %s" in order_query
    assert order_params == (12, 42)


def test_sales_manager_reads_any_customers_invoice(monkeypatch):  # SHOP-283
    cursor, _ = use_fake_db(monkeypatch)
    client.get("/orders/12/invoice", headers=auth_header(user_id=5, role="Sales Manager"))
    order_query, order_params = cursor.queries[0]
    assert "orders.user_id = %s" not in order_query
    assert order_params == (12,)  # the sales manager's own id is not used as a filter


def test_product_manager_downloads_invoice_pdf(monkeypatch):
    use_fake_db(monkeypatch)
    response = client.get("/orders/12/invoice/pdf", headers=manager_header())
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == 'attachment; filename="invoice_12.pdf"'
    assert response.content.startswith(b"%PDF")


def test_customer_downloads_own_invoice_pdf(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch)
    response = client.get("/orders/12/invoice/pdf", headers=auth_header(user_id=42))
    assert response.status_code == 200
    assert response.content.startswith(b"%PDF")
    _, order_params = cursor.queries[0]
    assert order_params == (12, 42)


def test_customer_cannot_download_someone_elses_pdf(monkeypatch):
    use_fake_db(monkeypatch, order_row=None)
    response = client.get("/orders/12/invoice/pdf", headers=auth_header(user_id=99))
    assert response.status_code == 404
    assert response.json() == {"detail": "Invoice not found"}


def test_invoice_pdf_without_token_returns_401():
    assert client.get("/orders/12/invoice/pdf").status_code == 401


def test_invoice_pdf_closes_the_connection(monkeypatch):
    _, connection = use_fake_db(monkeypatch)
    client.get("/orders/12/invoice/pdf", headers=manager_header())
    assert connection.closed
