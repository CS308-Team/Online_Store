# SHOP-315 (SHOP-343, SHOP-344, SHOP-345): many requests at the same moment, against the REAL database.
#
# The other tests use a fake database. A fake cannot check FOR UPDATE, so these tests talk to MySQL:
# docker compose must be running. Every test makes its own users, products and orders and deletes
# them at the end, so the seed data is never touched.
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token, get_connection

CREATED = {"users": [], "products": [], "orders": []}


# ---------- helpers ----------

def marks(values):
    return ", ".join(["%s"] * len(values))


def token(user_id, role):
    return {"Authorization": "Bearer " + create_access_token(user_id, role)}


def run_together(jobs):
    """Runs every job in its own thread and starts them at the same moment (a barrier).
    A job is a function that gets its own TestClient and returns the response."""
    barrier = threading.Barrier(len(jobs))

    def worker(job):
        client = TestClient(app, raise_server_exceptions=False)  # a crash shows up as a 500, not an exception
        barrier.wait(timeout=15)
        return job(client)

    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        futures = [pool.submit(worker, job) for job in jobs]
        return [future.result() for future in futures]


def codes(responses):
    return sorted(response.status_code for response in responses)


def make_user():
    unique = uuid.uuid4().hex[:12]
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO users (name, tax_id, email, home_address, password_hash, role_id) "
                "VALUES (%s, '9999999999', %s, 'Test address 1', 'not-a-real-hash', 1)",
                (f"Concurrency {unique}", f"concurrency-{unique}@example.com"),
            )
            user_id = cursor.lastrowid
        connection.commit()
    finally:
        connection.close()
    CREATED["users"].append(user_id)
    return user_id


def make_product(stock, price="10.00"):
    unique = uuid.uuid4().hex[:12]
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM categories ORDER BY id LIMIT 1")
            category_id = cursor.fetchone()["id"]
            cursor.execute(
                "INSERT INTO products (name, model, serial_number, description, quantity_in_stock, price, "
                "warranty_status, distributor, category_id) "
                "VALUES (%s, 'CT-1', %s, 'Concurrency test product', %s, %s, '1 year', 'Test', %s)",
                (f"Concurrency product {unique}", f"SN-CT-{unique}", stock, Decimal(price), category_id),
            )
            product_id = cursor.lastrowid
        connection.commit()
    finally:
        connection.close()
    CREATED["products"].append(product_id)
    return product_id


def read_product(product_id):
    """(quantity_in_stock, sold_count)"""
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT quantity_in_stock, sold_count FROM products WHERE id = %s", (product_id,))
            row = cursor.fetchone()
    finally:
        connection.close()
    return row["quantity_in_stock"], row["sold_count"]


def read_one(query, params=()):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params)
            return cursor.fetchone()
    finally:
        connection.close()


def order_status(order_id):
    return read_one("SELECT status FROM orders WHERE id = %s", (order_id,))["status"]


def make_delivered_order(user_id, product_id, quantity=1, unit_price="10.00"):
    """A delivered order (bought today) with one item. Returns (order_id, order_item_id)."""
    price = Decimal(unit_price)
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO orders (user_id, total_price, status, card_last4, delivery_address, delivered_at) "
                "VALUES (%s, %s, 'delivered', '1111', 'Test address 1', NOW())",
                (user_id, price * quantity),
            )
            order_id = cursor.lastrowid
            cursor.execute(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (%s, %s, %s, %s)",
                (order_id, product_id, quantity, price),
            )
            item_id = cursor.lastrowid
            cursor.execute(
                "INSERT INTO deliveries (order_id, user_id, product_id, quantity, total_price, address, completed) "
                "VALUES (%s, %s, %s, %s, %s, 'Test address 1', TRUE)",
                (order_id, user_id, product_id, quantity, price * quantity),
            )
        connection.commit()
    finally:
        connection.close()
    CREATED["orders"].append(order_id)
    return order_id, item_id


def make_refund(item_id, user_id, quantity=1, amount="10.00"):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount) "
                "VALUES (%s, %s, %s, %s)",
                (item_id, user_id, quantity, Decimal(amount)),
            )
            refund_id = cursor.lastrowid
        connection.commit()
    finally:
        connection.close()
    return refund_id


def refund_status(refund_id):
    return read_one("SELECT status FROM refund_requests WHERE id = %s", (refund_id,))["status"]


def checkout_job(user_id, product_id, quantity=1):
    body = {
        "items": [{"product_id": product_id, "quantity": quantity}],
        "delivery_address": "Test address 1",
        "payment": {
            "card_holder": "Test User", "card_number": "4111111111111111",
            "expiry_month": 12, "expiry_year": 2030, "cvv": "123",
        },
    }
    return lambda client: client.post("/orders", json=body, headers=token(user_id, "Customer"))


def checkout_now(user_id, product_id, quantity=1):
    response = checkout_job(user_id, product_id, quantity)(TestClient(app))
    assert response.status_code == 201
    order_id = response.json()["order_id"]
    CREATED["orders"].append(order_id)
    return order_id


def cancel_job(user_id, order_id):
    return lambda client: client.patch(f"/orders/{order_id}/cancel", headers=token(user_id, "Customer"))


def status_job(order_id, new_status="in-transit"):
    return lambda client: client.patch(
        f"/orders/{order_id}/status", json={"status": new_status}, headers=token(1, "Product Manager"))


def stock_job(product_id, stock):
    return lambda client: client.patch(
        f"/products/{product_id}/stock", json={"stock": stock}, headers=token(1, "Product Manager"))


def approve_job(refund_id):
    return lambda client: client.patch(f"/refunds/{refund_id}/approve", headers=token(2, "Sales Manager"))


def reject_job(refund_id):
    return lambda client: client.patch(f"/refunds/{refund_id}/reject", headers=token(2, "Sales Manager"))


def refund_request_job(user_id, order_id, item_id, quantity=1):
    return lambda client: client.post(
        f"/orders/{order_id}/refunds",
        json={"order_item_id": item_id, "quantity": quantity},
        headers=token(user_id, "Customer"),
    )


def clean_up():
    users, products = CREATED["users"], CREATED["products"]
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            order_ids = set(CREATED["orders"])
            if products:
                cursor.execute(
                    f"SELECT DISTINCT order_id FROM order_items WHERE product_id IN ({marks(products)})",
                    tuple(products))
                order_ids |= {row["order_id"] for row in cursor.fetchall()}
            if users:
                cursor.execute(f"SELECT id FROM orders WHERE user_id IN ({marks(users)})", tuple(users))
                order_ids |= {row["id"] for row in cursor.fetchall()}
            order_ids = sorted(order_ids)
            if order_ids:
                cursor.execute(
                    "DELETE FROM refund_requests WHERE order_item_id IN "
                    f"(SELECT id FROM order_items WHERE order_id IN ({marks(order_ids)}))",
                    tuple(order_ids))
            if users:
                cursor.execute(f"DELETE FROM refund_requests WHERE user_id IN ({marks(users)})", tuple(users))
                cursor.execute(f"DELETE FROM cart_items WHERE user_id IN ({marks(users)})", tuple(users))
            if order_ids:
                cursor.execute(f"DELETE FROM deliveries WHERE order_id IN ({marks(order_ids)})", tuple(order_ids))
                cursor.execute(f"DELETE FROM order_items WHERE order_id IN ({marks(order_ids)})", tuple(order_ids))
                cursor.execute(f"DELETE FROM orders WHERE id IN ({marks(order_ids)})", tuple(order_ids))
            if products:
                cursor.execute(f"DELETE FROM products WHERE id IN ({marks(products)})", tuple(products))
            if users:
                cursor.execute(f"DELETE FROM users WHERE id IN ({marks(users)})", tuple(users))
        connection.commit()
    finally:
        connection.close()
    for key in CREATED:
        CREATED[key] = []


@pytest.fixture(autouse=True)
def prepare_and_clean_up(monkeypatch):
    # no real e-mail while 20 orders are made
    monkeypatch.setattr(main, "email_invoice", lambda order_id, user_id: False)
    yield
    clean_up()


# ---------- SHOP-343: checkout at the same time ----------

def test_two_customers_buy_the_last_item_at_the_same_time():
    product = make_product(stock=1)
    customers = [make_user(), make_user()]

    responses = run_together([checkout_job(user, product) for user in customers])

    assert codes(responses) == [201, 409]          # one order, one "Not enough stock"
    assert read_product(product) == (0, 1)         # stock 0, never -1; sold once
    assert read_one("SELECT COUNT(*) AS n FROM order_items WHERE product_id = %s", (product,))["n"] == 1


def test_many_customers_for_a_few_items():
    product = make_product(stock=3)
    customers = [make_user() for _ in range(8)]

    responses = run_together([checkout_job(user, product) for user in customers])

    assert codes(responses) == [201] * 3 + [409] * 5
    assert read_product(product) == (0, 3)
    assert read_one("SELECT COUNT(*) AS n FROM order_items WHERE product_id = %s", (product,))["n"] == 3


def test_two_clicks_of_the_same_customer_on_the_last_item():
    product = make_product(stock=1)
    customer = make_user()

    responses = run_together([checkout_job(customer, product), checkout_job(customer, product)])

    assert codes(responses) == [201, 409]
    assert read_product(product) == (0, 1)


# ---------- SHOP-344: stock update, refund approval and checkout on the same product ----------

def test_checkouts_and_refund_approvals_keep_the_stock_exact():
    product = make_product(stock=20)
    customers = [make_user() for _ in range(3)]
    refunds = []
    for _ in range(4):
        _, item_id = make_delivered_order(customers[0], product)
        refunds.append(make_refund(item_id, customers[0]))

    jobs = [checkout_job(customers[i % 3], product) for i in range(6)] + [approve_job(r) for r in refunds]
    responses = run_together(jobs)

    assert codes(responses[:6]) == [201] * 6
    assert codes(responses[6:]) == [200] * 4
    assert read_product(product) == (20 - 6 + 4, 6)   # 6 bought, 4 returned
    assert all(refund_status(r) == "approved" for r in refunds)


def test_stock_update_during_checkouts_and_approvals_never_breaks_the_stock():
    product = make_product(stock=20)
    customers = [make_user() for _ in range(3)]
    refunds = []
    for _ in range(3):
        _, item_id = make_delivered_order(customers[0], product)
        refunds.append(make_refund(item_id, customers[0]))

    jobs = ([stock_job(product, 50)]
            + [checkout_job(customers[i % 3], product) for i in range(5)]
            + [approve_job(r) for r in refunds])
    responses = run_together(jobs)

    assert all(response.status_code < 500 for response in responses)   # no crash, no deadlock
    assert responses[0].status_code == 200
    assert codes(responses[1:6]) == [201] * 5
    assert codes(responses[6:]) == [200] * 3
    stock, _ = read_product(product)
    # the manager's 50 can land anywhere between the other requests: 50 - 5 (all after) ... 50 + 3
    assert 45 <= stock <= 53


def test_two_approvals_of_the_same_refund_return_the_stock_once():
    product = make_product(stock=5)
    customer = make_user()
    _, item_id = make_delivered_order(customer, product)
    refund = make_refund(item_id, customer)

    responses = run_together([approve_job(refund), approve_job(refund)])

    assert codes(responses) == [200, 400]
    assert read_product(product)[0] == 6
    assert refund_status(refund) == "approved"


def test_approve_and_reject_the_same_refund_at_the_same_time():
    product = make_product(stock=5)
    customer = make_user()
    _, item_id = make_delivered_order(customer, product)
    refund = make_refund(item_id, customer)

    responses = run_together([approve_job(refund), reject_job(refund)])

    assert codes(responses) == [200, 400]
    final = refund_status(refund)
    assert final in ("approved", "rejected")
    assert read_product(product)[0] == (6 if final == "approved" else 5)


@pytest.mark.parametrize("bought, requests_at_once", [(1, 2), (3, 5)])
def test_refund_requests_at_the_same_time_never_exceed_the_bought_quantity(bought, requests_at_once):
    product = make_product(stock=5)
    customer = make_user()
    order_id, item_id = make_delivered_order(customer, product, quantity=bought)

    responses = run_together([refund_request_job(customer, order_id, item_id) for _ in range(requests_at_once)])

    assert codes(responses) == [201] * bought + [400] * (requests_at_once - bought)
    total = read_one("SELECT COALESCE(SUM(quantity), 0) AS n FROM refund_requests WHERE order_item_id = %s",
                     (item_id,))["n"]
    assert total == bought


# ---------- SHOP-345: cancel and status update on the same order ----------

def test_cancel_and_status_update_on_the_same_order_at_the_same_time():
    product = make_product(stock=10)
    customer = make_user()

    for _ in range(5):                                   # several rounds, the winner can change
        order_id = checkout_now(customer, product)
        stock_before, sold_before = read_product(product)

        cancel, update = run_together([cancel_job(customer, order_id), status_job(order_id)])

        assert codes([cancel, update]) == [200, 400]     # exactly one of them wins
        final = order_status(order_id)
        assert final in ("cancelled", "in-transit")
        assert (cancel.status_code == 200) == (final == "cancelled")
        stock_after, sold_after = read_product(product)
        if final == "cancelled":
            assert (stock_after, sold_after) == (stock_before + 1, sold_before - 1)   # item came back, once
        else:
            assert (stock_after, sold_after) == (stock_before, sold_before)


def test_two_cancels_at_the_same_time_return_the_stock_once():
    product = make_product(stock=10)
    customer = make_user()
    order_id = checkout_now(customer, product, quantity=2)
    assert read_product(product) == (8, 2)

    responses = run_together([cancel_job(customer, order_id), cancel_job(customer, order_id)])

    assert codes(responses) == [200, 400]
    assert read_product(product) == (10, 0)              # 10, not 12
    assert order_status(order_id) == "cancelled"


def test_two_managers_press_the_same_status_button():
    product = make_product(stock=10)
    customer = make_user()
    order_id = checkout_now(customer, product)

    responses = run_together([status_job(order_id), status_job(order_id)])

    assert codes(responses) == [200, 400]
    assert order_status(order_id) == "in-transit"
