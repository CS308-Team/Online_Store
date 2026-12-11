# SHOP-163: ürün puanlama ve yorum endpoint'leri
# Gerçek veritabanı yerine sırayla cevap veren sahte bir cursor kullanılır.
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)


class ScriptedCursor:
    """fetchone/fetchall çağrılarına sırayla verilen cevapları döner, SQL'leri kaydeder."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.queries = []
        self.lastrowid = 1

    def execute(self, query, params=None):
        self.queries.append((query, params))

    def fetchone(self):
        return self.answers.pop(0)

    def fetchall(self):
        return self.answers.pop(0)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.committed = False

    def cursor(self):
        return self._cursor

    def commit(self):
        self.committed = True

    def close(self):
        pass


def use_fake_db(monkeypatch, answers):
    cursor = ScriptedCursor(answers)
    connection = FakeConnection(cursor)
    monkeypatch.setattr(main, "get_connection", lambda: connection)
    return cursor, connection


def customer(user_id=5):
    return {"Authorization": "Bearer " + create_access_token(user_id, "Customer")}


def product_manager(user_id=6):
    return {"Authorization": "Bearer " + create_access_token(user_id, "Product Manager")}


PRODUCT = {"id": 3}
DELIVERED = {"1": 1}
NOT_DELIVERED = None
NO_REVIEW = None


# ---- POST /products/{id}/reviews ----

def test_review_without_token_returns_401():
    assert client.post("/products/3/reviews", json={"rating": 5}).status_code == 401


def test_product_manager_cannot_review():
    response = client.post("/products/3/reviews", json={"rating": 5}, headers=product_manager())
    assert response.status_code == 403


def test_rating_must_be_between_1_and_5():
    for rating in (0, 6):
        response = client.post("/products/3/reviews", json={"rating": rating}, headers=customer())
        assert response.status_code == 422


def test_review_of_unknown_product_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    response = client.post("/products/999/reviews", json={"rating": 5}, headers=customer())
    assert response.status_code == 404


def test_cannot_review_a_product_that_was_not_delivered(monkeypatch):
    use_fake_db(monkeypatch, [PRODUCT, NOT_DELIVERED])
    response = client.post("/products/3/reviews", json={"rating": 5}, headers=customer())
    assert response.status_code == 403


def test_cannot_review_the_same_product_twice(monkeypatch):
    use_fake_db(monkeypatch, [PRODUCT, DELIVERED, {"id": 1, "rating": 4, "comment_status": None}])
    response = client.post("/products/3/reviews", json={"rating": 5}, headers=customer())
    assert response.status_code == 409


def test_comment_waits_for_approval(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [PRODUCT, DELIVERED, NO_REVIEW])
    response = client.post("/products/3/reviews",
                           json={"rating": 4, "comment": "Great record"}, headers=customer())
    assert response.status_code == 201
    assert response.json()["comment_status"] == "pending"
    insert_params = cursor.queries[-1][1]
    assert insert_params == (5, 3, 4, "Great record", "pending")
    assert connection.committed


def test_rating_without_comment_needs_no_approval(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [PRODUCT, DELIVERED, NO_REVIEW])
    response = client.post("/products/3/reviews",
                           json={"rating": 5, "comment": "   "}, headers=customer())
    assert response.status_code == 201
    assert response.json()["comment_status"] is None
    assert cursor.queries[-1][1][3] is None  # boş yorum NULL kaydedilir


# ---- GET /products/{id}/reviews ----

def test_public_list_shows_average_and_only_approved_comments(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [
        PRODUCT,
        {"average": 4.333, "count": 3},
        [{"id": 1, "user_name": "Ayse", "rating": 5, "comment": "Nice",
          "created_at": "2026-12-01T10:00:00"}],
    ])
    response = client.get("/products/3/reviews")
    assert response.status_code == 200
    body = response.json()
    assert body["average_rating"] == 4.3
    assert body["rating_count"] == 3
    assert len(body["reviews"]) == 1
    assert "comment_status = 'approved'" in cursor.queries[-1][0]


def test_public_list_without_ratings(monkeypatch):
    use_fake_db(monkeypatch, [PRODUCT, {"average": None, "count": 0}, []])
    body = client.get("/products/3/reviews").json()
    assert body == {"average_rating": None, "rating_count": 0, "reviews": []}


def test_public_list_of_unknown_product_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    assert client.get("/products/999/reviews").status_code == 404


# ---- GET /products/{id}/my-review ----

def test_my_review_reports_delivery_and_existing_review(monkeypatch):
    review = {"id": 1, "rating": 4, "comment": "Good", "comment_status": "pending",
              "created_at": "2026-12-01T10:00:00"}
    use_fake_db(monkeypatch, [DELIVERED, review])
    body = client.get("/products/3/my-review", headers=customer()).json()
    assert body["delivered"] is True
    assert body["review"]["comment_status"] == "pending"


def test_my_review_for_product_not_delivered(monkeypatch):
    use_fake_db(monkeypatch, [NOT_DELIVERED, NO_REVIEW])
    body = client.get("/products/5/my-review", headers=customer()).json()
    assert body == {"delivered": False, "review": None}


# ---- Product Manager: GET /reviews/pending, PATCH /reviews/{id} ----

def test_customer_cannot_see_pending_reviews():
    assert client.get("/reviews/pending", headers=customer()).status_code == 403


def test_product_manager_sees_pending_reviews(monkeypatch):
    pending = [{"id": 1, "product_id": 3, "product_name": "Kind of Blue", "user_name": "Ayse",
                "rating": 5, "comment": "Nice", "created_at": "2026-12-01T10:00:00"}]
    use_fake_db(monkeypatch, [pending])
    response = client.get("/reviews/pending", headers=product_manager())
    assert response.status_code == 200
    assert response.json()[0]["product_name"] == "Kind of Blue"


def test_product_manager_approves_a_comment(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"comment_status": "pending"}])
    response = client.patch("/reviews/1", json={"action": "approve"}, headers=product_manager())
    assert response.status_code == 200
    assert response.json() == {"id": 1, "comment_status": "approved"}
    assert cursor.queries[-1][1] == ("approved", 1)
    assert connection.committed


def test_product_manager_rejects_a_comment(monkeypatch):
    use_fake_db(monkeypatch, [{"comment_status": "pending"}])
    response = client.patch("/reviews/1", json={"action": "reject"}, headers=product_manager())
    assert response.json()["comment_status"] == "rejected"


def test_unknown_action_returns_422():
    response = client.patch("/reviews/1", json={"action": "delete"}, headers=product_manager())
    assert response.status_code == 422


def test_moderating_unknown_review_returns_404(monkeypatch):
    use_fake_db(monkeypatch, [None])
    response = client.patch("/reviews/999", json={"action": "approve"}, headers=product_manager())
    assert response.status_code == 404


def test_rating_without_comment_cannot_be_moderated(monkeypatch):
    use_fake_db(monkeypatch, [{"comment_status": None}])
    response = client.patch("/reviews/1", json={"action": "approve"}, headers=product_manager())
    assert response.status_code == 400


def test_customer_cannot_moderate():
    response = client.patch("/reviews/1", json={"action": "approve"}, headers=customer())
    assert response.status_code == 403


def test_product_manager_gets_pending_count(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [{"count": 3}])
    response = client.get("/reviews/pending/count", headers=product_manager())
    assert response.status_code == 200
    assert response.json() == {"count": 3}
    assert "comment_status = 'pending'" in cursor.queries[-1][0]


def test_customer_cannot_see_pending_count():
    assert client.get("/reviews/pending/count", headers=customer()).status_code == 403


# ---- PATCH /products/{id}/my-review (SHOP-361: comment added after the rating) ----

def test_comment_without_token_returns_401():
    assert client.patch("/products/3/my-review", json={"comment": "Nice"}).status_code == 401


def test_product_manager_cannot_comment():
    response = client.patch("/products/3/my-review", json={"comment": "Nice"}, headers=product_manager())
    assert response.status_code == 403


def test_empty_comment_returns_422(monkeypatch):
    use_fake_db(monkeypatch, [])
    response = client.patch("/products/3/my-review", json={"comment": "   "}, headers=customer())
    assert response.status_code == 422


def test_too_long_comment_returns_422():
    response = client.patch("/products/3/my-review", json={"comment": "x" * 1001}, headers=customer())
    assert response.status_code == 422


def test_comment_before_rating_starts_a_review_without_rating(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [NO_REVIEW, DELIVERED])
    response = client.patch("/products/3/my-review", json={"comment": "  Nice  "}, headers=customer(5))
    assert response.status_code == 200
    assert response.json() == {"id": 1, "rating": None, "comment": "Nice", "comment_status": "pending"}
    insert, params = cursor.queries[-1]
    assert insert.startswith("INSERT INTO reviews")
    assert "NULL" in insert
    assert params == (5, 3, "Nice")
    assert connection.committed is True


def test_comment_before_rating_needs_a_delivered_product(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [NO_REVIEW, NOT_DELIVERED])
    response = client.patch("/products/3/my-review", json={"comment": "Nice"}, headers=customer())
    assert response.status_code == 403
    assert connection.committed is False


def test_rating_added_after_a_comment(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [PRODUCT, DELIVERED, {"id": 9, "rating": None, "comment_status": "pending"}])
    response = client.post("/products/3/reviews", json={"rating": 5}, headers=customer())
    assert response.status_code == 201
    assert response.json() == {"id": 9, "rating": 5, "comment_status": "pending"}
    update, params = cursor.queries[-1]
    assert update.startswith("UPDATE reviews SET rating")
    assert params == (5, 9)
    assert connection.committed is True


def test_average_ignores_comments_without_rating(monkeypatch):
    cursor, _ = use_fake_db(monkeypatch, [PRODUCT, {"average": 4.0, "count": 1}, []])
    client.get("/products/3/reviews")
    assert "COUNT(rating)" in cursor.queries[1][0]


def test_comment_added_to_rating_waits_for_approval(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 9, "rating": 4, "comment_status": None}])
    response = client.patch("/products/3/my-review", json={"comment": "  Lovely record  "}, headers=customer(5))
    assert response.status_code == 200
    assert response.json() == {"id": 9, "rating": 4, "comment": "Lovely record", "comment_status": "pending"}
    assert cursor.queries[0][1] == (5, 3)
    update, params = cursor.queries[1]
    assert update.startswith("UPDATE reviews SET comment")
    assert params == ("Lovely record", 9)
    assert connection.committed is True


def test_second_comment_returns_409(monkeypatch):
    for status in ("pending", "approved"):
        cursor, connection = use_fake_db(monkeypatch, [{"id": 9, "rating": 4, "comment_status": status}])
        response = client.patch("/products/3/my-review", json={"comment": "Again"}, headers=customer())
        assert response.status_code == 409
        assert connection.committed is False


def test_new_comment_allowed_after_rejected_one(monkeypatch):
    cursor, connection = use_fake_db(monkeypatch, [{"id": 9, "rating": 2, "comment_status": "rejected"}])
    response = client.patch("/products/3/my-review", json={"comment": "Second try"}, headers=customer())
    assert response.status_code == 200
    assert response.json()["comment_status"] == "pending"
    assert connection.committed is True
