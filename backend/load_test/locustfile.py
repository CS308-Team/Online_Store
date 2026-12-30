"""SHOP-346: a simple load test, many users with different roles at the same time.

How to run (the backend must already be running, e.g. `uvicorn main:app` in another terminal):

    cd backend
    source venv/bin/activate
    pip install locust
    locust -f load_test/locustfile.py --host http://localhost:8000

Then open http://localhost:8089, try 30 users and a spawn rate of 5 per second.

For the final demo, without the browser (30 users, 1 minute) and with the results in CSV files:

    locust -f load_test/locustfile.py --host http://localhost:8000 \
        --headless -u 30 -r 5 -t 1m --csv load_test/results

The users do not log in: they get a token signed with JWT_SECRET from backend/.env, so the test does not
touch the login rate limit. The users are the seed users (1 customer, 2 sales manager, 3 product manager,
4 support agent). The test only reads (no orders), so the stock is never changed.
"""
import os
import random
from datetime import datetime, timedelta, timezone

import jwt
from dotenv import load_dotenv
from locust import HttpUser, between, task

load_dotenv()
JWT_SECRET = os.getenv("JWT_SECRET")

TODAY = datetime.now().date()
DATE_RANGE = {"start_date": str(TODAY - timedelta(days=30)), "end_date": str(TODAY)}


def token_for(user_id, role):
    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=2),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


class RoleUser(HttpUser):
    abstract = True
    wait_time = between(0.5, 2)
    user_id = 1
    role = "Customer"

    def on_start(self):
        self.client.headers.update({"Authorization": "Bearer " + token_for(self.user_id, self.role)})
        self.product_ids = [1]
        response = self.client.get("/products", name="GET /products (start)")
        try:
            data = response.json()
            items = data if isinstance(data, list) else data.get("items", [])
            self.product_ids = [product["id"] for product in items] or [1]
        except Exception:
            pass

    def must_be_forbidden(self, path, name, **kwargs):
        """A user of another role must get 403 even when the server is busy."""
        with self.client.get(path, name=name, catch_response=True, **kwargs) as response:
            if response.status_code == 403:
                response.success()
            else:
                response.failure(f"expected 403, got {response.status_code}")


class Customer(RoleUser):
    weight = 6
    user_id, role = 1, "Customer"

    @task(5)
    def browse_products(self):
        self.client.get("/products")

    @task(3)
    def product_detail(self):
        self.client.get(f"/products/{random.choice(self.product_ids)}", name="GET /products/{id}")

    @task(2)
    def my_orders(self):
        self.client.get("/orders")

    @task(2)
    def my_cart(self):
        self.client.get("/cart")

    @task(1)
    def my_notifications(self):
        self.client.get("/notifications")

    @task(1)
    def cannot_see_the_sales_report(self):
        self.must_be_forbidden("/sales/revenue", "GET /sales/revenue (customer, 403)", params=DATE_RANGE)


class SalesManager(RoleUser):
    weight = 1
    user_id, role = 2, "Sales Manager"

    @task(3)
    def revenue_report(self):
        self.client.get("/sales/revenue", params=DATE_RANGE)

    @task(3)
    def invoices_in_range(self):
        self.client.get("/sales/invoices", params=DATE_RANGE)

    @task(2)
    def refund_requests(self):
        self.client.get("/refunds")


class ProductManager(RoleUser):
    weight = 1
    user_id, role = 3, "Product Manager"

    @task(3)
    def deliveries(self):
        self.client.get("/deliveries/orders")

    @task(2)
    def products(self):
        self.client.get("/products")

    @task(1)
    def cannot_see_refunds(self):
        self.must_be_forbidden("/refunds", "GET /refunds (product manager, 403)")


class SupportAgent(RoleUser):
    weight = 1
    user_id, role = 4, "Support Agent"

    @task(3)
    def products(self):
        self.client.get("/products")

    @task(1)
    def cannot_see_deliveries(self):
        self.must_be_forbidden("/deliveries/orders", "GET /deliveries/orders (support agent, 403)")
