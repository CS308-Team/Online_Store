# SHOP-301 (story SHOP-264): sales manager and support agent role checks, 403 for every other role
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

import main
from main import app, create_access_token

client = TestClient(app)

ROLES = ["Customer", "Sales Manager", "Product Manager", "Support Agent"]

PERIOD = "start_date=2026-11-01&end_date=2026-11-30"

# every endpoint that only the sales manager may use: (method, url, json body)
SALES_MANAGER_ENDPOINTS = [
    ("patch", "/products/1/price", {"price": "10.00"}),
    ("post", "/products/discount", {"product_ids": [1], "rate": 10}),
    ("get", f"/sales/invoices?{PERIOD}", None),
    ("get", f"/sales/revenue?{PERIOD}", None),
]


def auth(role, user_id=1):
    return {"Authorization": "Bearer " + create_access_token(user_id, role)}


def call(method, url, body, headers=None):
    return getattr(client, method)(url, json=body, headers=headers) if body is not None \
        else getattr(client, method)(url, headers=headers)


def test_sales_manager_endpoints_need_a_token():
    for method, url, body in SALES_MANAGER_ENDPOINTS:
        assert call(method, url, body).status_code == 401, url


def test_sales_manager_endpoints_reject_every_other_role():
    for method, url, body in SALES_MANAGER_ENDPOINTS:
        for role in ROLES:
            if role == "Sales Manager":
                continue
            assert call(method, url, body, auth(role)).status_code == 403, (url, role)


def test_role_names_match_the_roles_table():
    assert main.SALES_MANAGER == "Sales Manager"
    assert main.SUPPORT_AGENT == "Support Agent"


# The support agent endpoints (live chat) are not built yet, so the support agent check is tried on
# a small route of its own. It uses the same require_role helper the real endpoints will use.
support_app = FastAPI()


@support_app.get("/support-only")
def support_only(current_user: dict = Depends(main.require_role(main.SUPPORT_AGENT))):
    return {"role": current_user["role"]}


support_client = TestClient(support_app)


def test_support_agent_check_lets_a_support_agent_in():
    response = support_client.get("/support-only", headers=auth("Support Agent"))
    assert response.status_code == 200
    assert response.json() == {"role": "Support Agent"}


def test_support_agent_check_rejects_every_other_role():
    for role in ["Customer", "Sales Manager", "Product Manager"]:
        assert support_client.get("/support-only", headers=auth(role)).status_code == 403, role


def test_support_agent_check_needs_a_token():
    assert support_client.get("/support-only").status_code == 401


def test_support_agent_check_rejects_a_tampered_token():
    token = create_access_token(1, "Customer")
    assert support_client.get("/support-only", headers={"Authorization": "Bearer " + token + "x"}).status_code == 401
