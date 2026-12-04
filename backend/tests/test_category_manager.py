# SHOP-231, SHOP-232 (story SHOP-161): product manager adds, renames and deletes categories
from fastapi.testclient import TestClient

from main import app
from test_product_manager import auth, queries_with, use_fake_db

client = TestClient(app)


# --- SHOP-231: create ---

def test_create_category_returns_201_with_id_and_name(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [None])  # name is free
    response = client.post("/categories", json={"name": "Cassettes"}, headers=auth())
    assert response.status_code == 201
    assert response.json() == {"id": 9, "name": "Cassettes"}
    assert queries_with(cursor, "INSERT INTO categories")[0][1] == ("Cassettes",)
    assert connection.committed and connection.closed


def test_create_category_trims_the_name(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [None])
    response = client.post("/categories", json={"name": "  Instruments  "}, headers=auth())
    assert response.json()["name"] == "Instruments"
    assert queries_with(cursor, "INSERT INTO categories")[0][1] == ("Instruments",)


def test_create_category_with_used_name_returns_409(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 2}])
    response = client.post("/categories", json={"name": "CDs"}, headers=auth())
    assert response.status_code == 409
    assert response.json() == {"detail": "There is already a category with this name"}
    assert not queries_with(cursor, "INSERT")
    assert not connection.committed


def test_empty_category_name_returns_422():
    assert client.post("/categories", json={"name": ""}, headers=auth()).status_code == 422


def test_blank_category_name_returns_422(monkeypatch):
    use_fake_db(monkeypatch)
    response = client.post("/categories", json={"name": "   "}, headers=auth())
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "name"]


def test_category_name_longer_than_100_returns_422():
    assert client.post("/categories", json={"name": "x" * 101}, headers=auth()).status_code == 422


def test_customer_cannot_create_category():
    assert client.post("/categories", json={"name": "Cassettes"}, headers=auth("Customer")).status_code == 403


def test_create_category_without_token_returns_401():
    assert client.post("/categories", json={"name": "Cassettes"}).status_code == 401


# --- SHOP-231: rename ---

def test_rename_category(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 3}, None])  # exists, name is free
    response = client.patch("/categories/3", json={"name": "Compact Discs"}, headers=auth())
    assert response.status_code == 200
    assert response.json() == {"id": 3, "name": "Compact Discs"}
    assert queries_with(cursor, "UPDATE categories")[0][1] == ("Compact Discs", 3)
    assert connection.committed


def test_rename_keeping_own_name_is_allowed(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [{"id": 3}, None])
    client.patch("/categories/3", json={"name": "CDs"}, headers=auth())
    _, params = queries_with(cursor, "name = %s AND id <> %s")[0]
    assert params == ("CDs", 3)  # the category itself does not count as a duplicate


def test_rename_to_another_categorys_name_returns_409(monkeypatch):
    _, connection = use_fake_db(monkeypatch, [{"id": 3}, {"id": 2}])
    response = client.patch("/categories/3", json={"name": "Vinyl Records"}, headers=auth())
    assert response.status_code == 409
    assert not connection.committed


def test_rename_missing_category_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    response = client.patch("/categories/999", json={"name": "Anything"}, headers=auth())
    assert response.status_code == 404
    assert response.json() == {"detail": "Category not found"}


def test_customer_cannot_rename_category():
    assert client.patch("/categories/3", json={"name": "X"}, headers=auth("Customer")).status_code == 403


# --- SHOP-231, SHOP-232: delete ---

def test_delete_empty_category_returns_204(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 4}, {"product_count": 0}])
    response = client.delete("/categories/4", headers=auth())
    assert response.status_code == 204
    assert response.content == b""
    assert queries_with(cursor, "DELETE FROM categories")[0][1] == (4,)
    assert connection.committed and connection.closed


def test_category_with_products_cannot_be_deleted(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 2}, {"product_count": 3}])
    response = client.delete("/categories/2", headers=auth())
    assert response.status_code == 409
    assert "still has products" in response.json()["detail"]
    assert not queries_with(cursor, "DELETE")
    assert not connection.committed


def test_product_count_includes_deactivated_products(monkeypatch):
    # Deactivated products still point to the category, so they block the delete too
    cursor, _ = use_fake_db(monkeypatch, [{"id": 2}, {"product_count": 0}])
    client.delete("/categories/2", headers=auth())
    query, params = queries_with(cursor, "COUNT(*)")[0]
    assert "is_active" not in query
    assert params == (2,)


def test_delete_missing_category_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    response = client.delete("/categories/999", headers=auth())
    assert response.status_code == 404
    assert response.json() == {"detail": "Category not found"}


def test_customer_cannot_delete_category():
    assert client.delete("/categories/2", headers=auth("Customer")).status_code == 403


def test_delete_category_without_token_returns_401():
    assert client.delete("/categories/2").status_code == 401
