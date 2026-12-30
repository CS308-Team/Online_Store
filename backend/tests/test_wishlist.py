# SHOP-276 (story SHOP-257): add, remove and list wish list endpoints
import pytest
from fastapi.testclient import TestClient

from main import app
from test_notifications import CUSTOMER_ID, auth, run_sql

client = TestClient(app)


@pytest.fixture(autouse=True)
def empty_wish_list():
    run_sql("DELETE FROM wishlist_items WHERE user_id = %s", (CUSTOMER_ID,))
    yield
    run_sql("DELETE FROM wishlist_items WHERE user_id = %s", (CUSTOMER_ID,))


def add(product_id):
    return client.post("/wishlist", json={"product_id": product_id}, headers=auth())


def listed():
    return [p["id"] for p in client.get("/wishlist", headers=auth()).json()]


def test_added_products_are_listed_newest_first():
    r = add(3)
    assert r.status_code == 201 and r.json() == {"product_id": 3, "in_wishlist": True}
    add(1)
    assert listed() == [1, 3]


def test_products_have_the_catalog_fields_without_the_cost():
    add(3)
    product = client.get("/wishlist", headers=auth()).json()[0]
    catalog = next(p for p in client.get("/products").json() if p["id"] == 3)
    assert product == catalog
    assert "cost" not in product


def test_adding_twice_changes_nothing():
    add(3)
    assert add(3).status_code == 201
    assert listed() == [3]


def test_remove():
    add(3)
    assert client.delete("/wishlist/3", headers=auth()).status_code == 204
    assert listed() == []
    assert client.delete("/wishlist/3", headers=auth()).status_code == 204  # already gone


def test_unknown_product_returns_404():
    assert add(999999).status_code == 404


@pytest.mark.parametrize("change", ["is_active = FALSE", "price = NULL"])
def test_products_not_on_sale_are_hidden_and_cannot_be_added(change):
    before = run_sql("SELECT is_active, price FROM products WHERE id = 3")[0]
    add(3)
    run_sql(f"UPDATE products SET {change} WHERE id = 3")
    try:
        assert listed() == []
        assert add(3).status_code == 404
    finally:
        run_sql("UPDATE products SET is_active = %s, price = %s WHERE id = 3", (before["is_active"], before["price"]))


def test_wish_list_is_only_for_customers():
    calls = [("GET", "/wishlist", None), ("POST", "/wishlist", {"product_id": 3}), ("DELETE", "/wishlist/3", None)]
    for method, url, body in calls:
        assert client.request(method, url, json=body).status_code == 401
        assert client.request(method, url, json=body, headers=auth("Support Agent", 4)).status_code == 403
