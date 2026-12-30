from fastapi.testclient import TestClient
from main import app #we say app since we said app = = FastAPI() in the main so that now we get our app 

client = TestClient(app)

def test_home():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "Hello from the online store!"}


def test_get_product_by_id():

    response = client.get("/products/3")

    assert response.status_code == 200
    assert response.json()["name"] == "Kind of Blue"

def test_get_product_not_found():
    response = client.get("/products/99")
    assert response.status_code == 404

def test_list_products_returns_all_products():

    response = client.get("/products")

    assert response.status_code == 200
    assert len(response.json()) == 8

def test_filter_by_category():

    response = client.get("/products?category_name=Turntables")

    assert len(response.json()) == 2
    assert response.json()[0]["name"] == "Classic Turntable"

def test_filter_by_unknown_category_returns_empty_list():

    response= client.get("/products?category_name=Guitars")

    assert response.json() == []

def test_list_categories():
    response = client.get("/categories")

    assert len(response.json()) == 5

def test_default_order_is_by_product_id():

    response = client.get("/products")

    ids = [product["id"] for product in response.json()]
    assert ids == sorted(ids)

def test_sort_by_price_ascending():

    response = client.get("/products?sort=price_asc")

    assert response.status_code == 200
    prices = [float(product["price"]) for product in response.json()]
    assert prices == sorted(prices)
    assert response.json()[0]["name"] == "Jazz Classics CD"

def test_sort_by_price_descending():

    response = client.get("/products?sort=price_desc")

    assert response.status_code == 200
    prices = [float(product["price"]) for product in response.json()]
    assert prices == sorted(prices, reverse=True)
    assert response.json()[0]["name"] == "Bluetooth Turntable"

def test_sort_by_popularity():

    response = client.get("/products?sort=popularity")

    assert response.status_code == 200
    sold_counts = [product["sold_count"] for product in response.json()]
    assert sold_counts == sorted(sold_counts, reverse=True)
    assert response.json()[0]["name"] == "The Dark Side of the Moon"

def test_sort_works_with_category_filter():

    response = client.get("/products?category_name=Cassettes&sort=price_asc")

    assert response.status_code == 200
    names = [product["name"] for product in response.json()]
    assert names == ["Rumours", "Abbey Road"]

def test_invalid_sort_returns_400():

    response = client.get("/products?sort=abc")

    assert response.status_code == 400
    assert "price_asc" in response.json()["detail"]

def test_sort_rejects_sql_in_value():

    response = client.get("/products?sort=products.price; DROP TABLE products")

    assert response.status_code == 400
    assert len(client.get("/products").json()) == 8

def search_names(**params):
    response = client.get("/products", params=params)

    assert response.status_code == 200
    return [product["name"] for product in response.json()]

def test_search_matches_name():

    assert search_names(search="Guitar") == ["Acoustic Guitar"]

def test_search_matches_description():

    assert search_names(search="Miles Davis") == ["Kind of Blue"]

def test_search_matches_name_or_description():

    # "Kind of Blue" by its description, "Jazz Classics CD" by its name
    assert search_names(search="jazz") == [
        "Kind of Blue",
        "Jazz Classics CD",
    ]

def test_search_is_case_insensitive():

    assert search_names(search="JAZZ") == search_names(search="jazz")
    assert search_names(search="JAZZ") == ["Kind of Blue", "Jazz Classics CD"]

def test_search_with_no_match_returns_empty_list():

    assert search_names(search="xyz") == []

def test_blank_search_returns_all_products():

    assert len(search_names(search="   ")) == 8

def test_search_keeps_out_of_stock_products():

    response = client.get("/products", params={"search": "Bluetooth"})

    products = response.json()
    assert [product["name"] for product in products] == ["Bluetooth Turntable"]
    assert all(product["quantity_in_stock"] == 0 for product in products)

def test_search_is_sql_injection_safe():

    assert search_names(search="' OR 1=1 -- ") == []
    assert search_names(search="'; DROP TABLE products; -- ") == []
    assert len(search_names()) == 8

def test_search_treats_like_wildcards_as_text():

    assert search_names(search="%") == []
    assert search_names(search="_") == []

def test_search_works_with_category_filter():

    assert search_names(search="jazz", category_name="Vinyl") == ["Kind of Blue"]

def test_search_works_with_sort():

    assert search_names(search="jazz", sort="price_asc") == [
        "Jazz Classics CD",
        "Kind of Blue",
    ]


# SHOP-243: the five store categories
def test_categories_are_the_five_store_categories():
    names = [category["name"] for category in client.get("/categories").json()]
    assert names == ["Vinyl", "Turntables", "Cassettes", "CDs", "Instruments"]


def test_every_store_category_has_products():
    for name in ["Vinyl", "Turntables", "Cassettes", "CDs", "Instruments"]:
        assert search_names(category_name=name) != [], name


# SHOP-244: newest sort and limit for the home page shelf
def test_sort_newest_puts_the_highest_id_first():
    ids = [product["id"] for product in client.get("/products?sort=newest").json()]
    assert ids == sorted(ids, reverse=True)
    assert len(ids) == 8


def test_limit_returns_at_most_that_many_products():
    response = client.get("/products?sort=newest&limit=4")
    assert response.status_code == 200
    assert [product["id"] for product in response.json()] == [8, 7, 6, 5]


def test_limit_larger_than_catalog_returns_everything():
    assert len(client.get("/products?limit=50").json()) == 8


def test_limit_works_with_filters():
    assert search_names(category_name="Vinyl", sort="price_asc", limit=1) == ["Kind of Blue"]


def test_limit_must_be_positive():
    assert client.get("/products?limit=0").status_code == 422
    assert client.get("/products?limit=-1").status_code == 422
    assert client.get("/products?limit=abc").status_code == 422


def test_invalid_sort_message_lists_newest():
    assert "newest" in client.get("/products?sort=oldest").json()["detail"]
# SHOP-164
def test_products_include_rating_summary():
    for product in client.get("/products").json():
        assert "average_rating" in product
        assert "review_count" in product


def test_product_detail_includes_rating_summary():
    product = client.get("/products/3").json()
    assert "average_rating" in product
    assert product["review_count"] >= 0
