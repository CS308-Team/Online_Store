import pytest

import main


@pytest.fixture(autouse=True)
def no_login_block():
    """SHOP-313: the tests log in with wrong passwords on purpose; every test starts with a clean counter."""
    for email in ("customer@example.com", "nobody@example.com"):
        main.clear_login_failures(email, "testclient")
