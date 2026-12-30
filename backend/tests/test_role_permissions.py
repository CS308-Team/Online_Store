# SHOP-341, SHOP-342 (story SHOP-314): every endpoint is open only to the roles written in API_ROLES.md.
# The database is replaced by an error, so a refused request is proven to stop before reading anything
# and an allowed one changes nothing.
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

ROLES = ["Customer", "Sales Manager", "Product Manager", "Support Agent"]
ROLES_FILE = Path(__file__).parent.parent / "API_ROLES.md"


def read_table():
    """{(method, path): who is allowed} from the table in API_ROLES.md."""
    rows = re.findall(r"^\| (\w+) \| `(\S+)` \| ([^|]+) \|", ROLES_FILE.read_text(encoding="utf-8"), re.MULTILINE)
    table = {(method, path): allowed for method, path, allowed in rows}
    assert len(table) == len(rows), "an endpoint is listed twice"
    return table


ALLOWED = read_table()
PROTECTED = [(method, path, ROLES if allowed == "Logged in" else allowed.split(", "))
             for (method, path), allowed in ALLOWED.items() if allowed not in ("Everyone", "Chat sides")]


class DatabaseReached(Exception):
    pass


@pytest.fixture(autouse=True)
def no_database(monkeypatch):
    def reached():
        raise DatabaseReached
    monkeypatch.setattr(main, "get_connection", reached)


def status_of(method, path, role=None):
    """The status code, or None when the request passed the role check and reached the database."""
    headers = {"Authorization": "Bearer " + create_access_token(1, role)} if role else {}
    try:
        return client.request(method, re.sub(r"\{\w+\}", "1", path), headers=headers).status_code
    except DatabaseReached:
        return None


def test_every_endpoint_is_in_the_list():
    in_code = set()
    for route in app.routes:
        if hasattr(route, "dependant"):  # leaves out /docs and /openapi.json
            path = re.sub(r":\w+\}", "}", route.path)
            in_code |= {(method, path) for method in getattr(route, "methods", None) or {"WS"}}
    assert in_code == set(ALLOWED)


def test_the_list_uses_only_real_role_names():
    assert {role for _, _, roles in PROTECTED for role in roles} == set(ROLES)


@pytest.mark.parametrize("method, path, allowed", PROTECTED, ids=lambda value: str(value))
def test_only_the_listed_roles_get_in(method, path, allowed):
    assert status_of(method, path) == 401
    for role in ROLES:
        if role in allowed:
            assert status_of(method, path, role) in (None, 200, 422), role  # past the check; 422: no body was sent
        else:
            assert status_of(method, path, role) == 403, role


@pytest.mark.parametrize("path", [path for (_, path), allowed in ALLOWED.items() if allowed == "Everyone"])
def test_public_endpoints_need_no_login(path):
    methods = [method for (method, p), allowed in ALLOWED.items() if p == path and allowed == "Everyone"]
    for method in methods:
        assert status_of(method, path) in (None, 200, 422)


def test_a_role_that_does_not_exist_gets_nothing():
    for method, path, allowed in PROTECTED:
        if allowed != ROLES:
            assert status_of(method, path, "Admin") == 403, path


def test_a_new_account_is_always_a_customer():
    assert "role" not in main.RegisterRequest.model_fields
    assert "role_id" not in main.RegisterRequest.model_fields
