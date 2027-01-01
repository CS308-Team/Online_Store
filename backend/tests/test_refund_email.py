# SHOP-328 (story SHOP-310): the customer gets an e-mail with the refunded amount when a refund is approved,
# and sees the refund in GET /orders
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import invoice_mail
import main
from main import app, create_access_token

client = TestClient(app)

CUSTOMER_ID, GUITAR = 1, 8  # seed rows: Test Customer, Acoustic Guitar


def decide(refund_id, decision):
    headers = {"Authorization": f"Bearer {create_access_token(2, 'Sales Manager')}"}
    return client.patch(f"/refunds/{refund_id}/{decision}", headers=headers)


def run_sql(query, params=()):
    """Runs one statement; returns the rows of a SELECT, the new id of an INSERT."""
    connection = main.get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params)
            result = cursor.fetchall() or cursor.lastrowid
        connection.commit()
        return result
    finally:
        connection.close()


def refund_status(refund_id):
    return run_sql("SELECT status FROM refund_requests WHERE id = %s", (refund_id,))[0]["status"]


def guitar_stock():
    return run_sql("SELECT quantity_in_stock FROM products WHERE id = %s", (GUITAR,))[0]["quantity_in_stock"]


@pytest.fixture
def emails(monkeypatch):
    """Catches the refund e-mails instead of sending them."""
    sent = []
    monkeypatch.setattr(main, "send_refund_email", lambda customer, refund: sent.append((customer, refund)))
    return sent


@pytest.fixture
def refund():
    """A delivered order with 3 guitars bought for 1200.50 each, 2 of them waiting for a refund."""
    stock = guitar_stock()
    order_id = run_sql(
        "INSERT INTO orders (user_id, total_price, status, card_last4, delivery_address, delivered_at) "
        "VALUES (%s, 3601.50, 'delivered', '1111', 'Test Address', NOW())", (CUSTOMER_ID,))
    item_id = run_sql("INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
                      "VALUES (%s, %s, 3, 1200.50)", (order_id, GUITAR))
    refund_id = run_sql("INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount) "
                        "VALUES (%s, %s, 2, 2401.00)", (item_id, CUSTOMER_ID))
    yield {"id": refund_id, "order_id": order_id, "item_id": item_id, "stock": stock}
    run_sql("DELETE FROM refund_requests WHERE id = %s", (refund_id,))
    run_sql("DELETE FROM order_items WHERE id = %s", (item_id,))
    run_sql("DELETE FROM orders WHERE id = %s", (order_id,))
    run_sql("UPDATE products SET quantity_in_stock = %s WHERE id = %s", (stock, GUITAR))


def test_approval_emails_the_customer_the_refunded_amount(refund, emails):
    r = decide(refund["id"], "approve")
    assert r.status_code == 200
    assert r.json() == {"refund_id": refund["id"], "status": "approved"}
    assert len(emails) == 1
    customer, sent = emails[0]
    assert customer["email"] == "customer@example.com"
    assert sent["order_id"] == refund["order_id"]
    assert sent["product_name"] == "Acoustic Guitar"
    assert sent["quantity"] == 2
    assert sent["refund_amount"] == Decimal("2401.00")  # the price that was paid, not today's price


def test_refund_is_already_saved_when_the_email_goes_out(refund, monkeypatch):
    seen = []
    monkeypatch.setattr(main, "send_refund_email",
                        lambda customer, sent: seen.append((refund_status(refund["id"]), guitar_stock())))
    decide(refund["id"], "approve")
    assert seen == [("approved", refund["stock"] + 2)]


def test_failed_email_does_not_undo_the_refund(refund, monkeypatch, caplog):
    def broken(customer, sent):
        raise OSError("SMTP server down")
    monkeypatch.setattr(main, "send_refund_email", broken)
    r = decide(refund["id"], "approve")
    assert r.status_code == 200
    assert refund_status(refund["id"]) == "approved"
    assert guitar_stock() == refund["stock"] + 2
    assert f"Refund e-mail for refund {refund['id']} failed" in caplog.text


def test_approving_twice_sends_one_email(refund, emails):
    decide(refund["id"], "approve")
    assert decide(refund["id"], "approve").status_code == 400
    assert len(emails) == 1


def test_rejection_sends_no_approval_email(refund, emails):
    assert decide(refund["id"], "reject").status_code == 200
    assert emails == []


def test_unknown_refund_sends_no_email(emails):
    assert decide(999999, "approve").status_code == 404
    assert emails == []


def test_order_history_shows_the_decision(refund, emails):
    def my_refund():
        headers = {"Authorization": f"Bearer {create_access_token(CUSTOMER_ID, 'Customer')}"}
        orders = client.get("/orders", headers=headers).json()
        item = next(o for o in orders if o["order_id"] == refund["order_id"])["items"][0]
        assert item["order_item_id"] == refund["item_id"]
        assert len(item["refunds"]) == 1
        return item["refunds"][0]

    before = my_refund()
    assert (before["status"], before["decided_at"]) == ("requested", None)
    decide(refund["id"], "approve")
    after = my_refund()
    assert (after["refund_id"], after["quantity"], after["refund_amount"]) == (refund["id"], 2, 2401.0)
    assert after["status"] == "approved" and after["decided_at"] is not None


def test_refund_email_text(monkeypatch):
    sent = []
    monkeypatch.setattr(invoice_mail, "send_message", lambda message, settings: sent.append(message))
    invoice_mail.send_refund_email(
        {"name": "Anıl Yolcu", "email": "customer@example.com"},
        {"order_id": 12, "product_name": "Acoustic Guitar", "quantity": 2, "refund_amount": Decimal("2401.00")},
    )
    message = sent[0]
    assert message["To"] == "customer@example.com"
    assert message["Subject"] == "Your refund for order #12 is approved"
    body = message.get_content()
    assert "Hello Anıl Yolcu" in body
    assert "Product: Acoustic Guitar" in body
    assert "Quantity: 2" in body
    assert "Refunded amount: 2,401.00 TL" in body
