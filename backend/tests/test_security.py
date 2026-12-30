# SHOP-313 (requirement 17): passwords, card data, invoices and accounts
import pytest
import redis
from fastapi.testclient import TestClient

import main
from main import app
from test_notifications import auth, run_sql

client = TestClient(app)
EMAIL = "security-test@example.com"
ACCOUNT = {"name": "Security Test", "tax_id": "98765432109", "email": EMAIL,
           "home_address": "Istanbul", "password": "Correct123"}


@pytest.fixture
def account():
    main.clear_login_failures(EMAIL, "testclient")
    user_id = client.post("/register", json=ACCOUNT).json()["id"]
    yield user_id
    run_sql("DELETE FROM users WHERE id = %s", (user_id,))
    main.clear_login_failures(EMAIL, "testclient")


def login(password="Correct123", email=EMAIL):
    return client.post("/login", json={"email": email, "password": password})


def test_validation_errors_do_not_repeat_the_card_or_the_password():
    card = {"card_holder": "Test", "card_number": "41111111111111119", "expiry_month": 1, "expiry_year": 2030,
            "cvv": "98765"}
    r = client.post("/payment", json=card, headers=auth())
    assert r.status_code == 422
    assert card["card_number"] not in r.text and card["cvv"] not in r.text
    assert ["body", "card_number"] in [e["loc"] for e in r.json()["detail"]]  # the forms still find the field
    r = client.post("/register", json={**ACCOUNT, "password": "short!"})
    assert r.status_code == 422 and "short!" not in r.text


def test_only_the_last_four_card_digits_have_a_column():
    columns = run_sql("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS "
                      "WHERE TABLE_SCHEMA = DATABASE() AND (COLUMN_NAME LIKE '%%card%%' OR COLUMN_NAME LIKE '%%cvv%%')")
    assert [(c["TABLE_NAME"], c["COLUMN_NAME"]) for c in columns] == [("orders", "card_last4")]


def test_five_wrong_passwords_block_the_login(account):
    for _ in range(5):
        assert login("wrong").status_code == 401
    blocked = login()  # even with the right password
    assert blocked.status_code == 429 and blocked.headers["retry-after"] == "900"
    assert 0 < main.redis_client.ttl(main.login_key(EMAIL, "testclient")) <= 900
    assert login("wrong", "nobody@example.com").status_code == 401  # other accounts are not affected


def test_a_correct_login_resets_the_counter(account):
    for _ in range(4):
        login("wrong")
    assert login().status_code == 200
    for _ in range(4):
        assert login("wrong").status_code == 401


def test_login_works_without_redis(account, monkeypatch):
    def broken(*args, **kwargs):
        raise redis.ConnectionError("down")
    for name in ("get", "delete", "pipeline"):
        monkeypatch.setattr(main.redis_client, name, broken)
    assert login("wrong").status_code == 401
    assert login().status_code == 200


def test_private_answers_are_not_cached():
    assert client.get("/profile", headers=auth()).headers["cache-control"] == "no-store"
    assert "cache-control" not in client.get("/categories").headers
    assert client.get("/categories").headers["x-content-type-options"] == "nosniff"
