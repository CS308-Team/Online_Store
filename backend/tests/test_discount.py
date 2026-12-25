# SHOP-271, SHOP-272 (story SHOP-256): sales manager discounts selected products
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from main import app, create_access_token
from test_product_manager import queries_with, use_fake_db

client = TestClient(app)

GUITAR, LAST_VINYL = 8, 7


def auth(role):
    return {"Authorization": f"Bearer {create_access_token(1, role)}"}


def discount(product_ids, rate, role="Sales Manager"):
    return client.post("/products/discount", json={"product_ids": product_ids, "rate": rate},
                       headers=auth(role))


def product(product_id):
    return client.get(f"/products/{product_id}").json()


def money(value):
    return Decimal(str(value))


@pytest.fixture
def prices():
    """Remembers the two products' prices and puts them back after the test (this also ends the discount)."""
    before = {pid: product(pid)["price"] for pid in (GUITAR, LAST_VINYL)}
    yield {pid: money(price) for pid, price in before.items()}
    for pid, price in before.items():
        client.patch(f"/products/{pid}/price", json={"price": price}, headers=auth("Sales Manager"))


def expected(price, rate):
    return (price * (100 - Decimal(rate)) / 100).quantize(Decimal("0.01"))


def test_discount_sets_the_new_price_and_keeps_the_original(prices):
    r = discount([GUITAR, LAST_VINYL], 20)
    assert r.status_code == 200
    assert [row["product_id"] for row in r.json()] == [LAST_VINYL, GUITAR]
    for pid in (GUITAR, LAST_VINYL):
        saved = product(pid)
        assert money(saved["price"]) == expected(prices[pid], 20)
        assert money(saved["original_price"]) == prices[pid]
        assert money(saved["discount_rate"]) == 20


def test_discounted_price_shows_in_catalog(prices):
    discount([GUITAR], 50)
    guitar = next(p for p in client.get("/products").json() if p["id"] == GUITAR)
    assert money(guitar["price"]) == expected(prices[GUITAR], 50)
    assert money(guitar["original_price"]) == prices[GUITAR]


def test_second_discount_is_taken_from_the_original_price(prices):
    discount([GUITAR], 20)
    discount([GUITAR], 10)
    saved = product(GUITAR)
    assert money(saved["price"]) == expected(prices[GUITAR], 10)  # not 20% then 10% more
    assert money(saved["original_price"]) == prices[GUITAR]


def test_rate_zero_ends_the_discount(prices):
    discount([GUITAR], 30)
    r = discount([GUITAR], 0)
    assert r.status_code == 200
    saved = product(GUITAR)
    assert money(saved["price"]) == prices[GUITAR]
    assert saved["original_price"] is None
    assert money(saved["discount_rate"]) == 0


def test_new_price_from_price_screen_ends_the_discount(prices):
    discount([GUITAR], 30)
    client.patch(f"/products/{GUITAR}/price", json={"price": "500.00"}, headers=auth("Sales Manager"))
    saved = product(GUITAR)
    assert money(saved["price"]) == Decimal("500.00")
    assert saved["original_price"] is None
    assert money(saved["discount_rate"]) == 0


def test_rate_with_decimals_is_rounded_to_cents(prices):
    discount([GUITAR], "12.5")
    assert money(product(GUITAR)["price"]) == expected(prices[GUITAR], "12.5")


def test_same_product_twice_is_discounted_once(prices):
    r = discount([GUITAR, GUITAR], 10)
    assert len(r.json()) == 1
    assert money(product(GUITAR)["price"]) == expected(prices[GUITAR], 10)


def test_product_without_price_cannot_be_discounted(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, fetchall_result=[{"id": 9, "price": None, "original_price": None}])
    r = discount([9], 10)
    assert r.status_code == 400
    assert not queries_with(cursor, "UPDATE products SET")  # the SELECT has FOR UPDATE
    assert not connection.committed


def test_discount_that_would_make_the_price_zero_returns_400(monkeypatch):
    # 0.01 with 99% off rounds to 0.00
    _, connection = use_fake_db(monkeypatch, fetchall_result=[{"id": 9, "price": Decimal("0.01"), "original_price": None}])
    assert discount([9], 99).status_code == 400
    assert not connection.committed


# --- SHOP-272: rate must be 0 or more and below 100 ---

def test_rate_100_returns_422():
    assert discount([GUITAR], 100).status_code == 422


def test_negative_rate_returns_422():
    assert discount([GUITAR], -5).status_code == 422


def test_rate_with_more_than_two_decimals_returns_422():
    assert discount([GUITAR], "10.555").status_code == 422


def test_missing_rate_or_products_returns_422():
    h = auth("Sales Manager")
    assert client.post("/products/discount", json={"product_ids": [GUITAR]}, headers=h).status_code == 422
    assert client.post("/products/discount", json={"rate": 10}, headers=h).status_code == 422
    assert discount([], 10).status_code == 422


def test_unknown_product_returns_404_and_changes_nothing(prices):
    r = discount([GUITAR, 999999], 20)
    assert r.status_code == 404
    assert "999999" in r.json()["detail"]
    assert money(product(GUITAR)["price"]) == prices[GUITAR]


def test_other_roles_cannot_discount():
    for role in ["Customer", "Product Manager", "Support Agent"]:
        assert discount([GUITAR], 10, role).status_code == 403


def test_no_token_cannot_discount():
    r = client.post("/products/discount", json={"product_ids": [GUITAR], "rate": 10})
    assert r.status_code == 401
