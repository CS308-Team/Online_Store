import logging
import os
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from fastapi import FastAPI, HTTPException
import pymysql

import bcrypt
import jwt
from dotenv import load_dotenv
from pydantic import BaseModel, EmailStr, Field
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from typing import Literal

from invoice_mail import build_invoice_pdf, money, send_discount_email, send_invoice_email

load_dotenv()

logger = logging.getLogger(__name__)

JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET is missing. Copy backend/.env.example to backend/.env and set it.")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
# Rol adları, roles tablosundakilerle birebir aynı (02_seed.sql)
CUSTOMER = "Customer"
SALES_MANAGER = "Sales Manager"
PRODUCT_MANAGER = "Product Manager"
SUPPORT_AGENT = "Support Agent"
# SHOP-156: an order moves processing -> in-transit -> delivered. Only these values are ever written.
# The DB has no CHECK on orders.status, so an endpoint that changes the status must validate it:
#     if new_status not in ORDER_STATUSES: raise HTTPException(status_code=400, ...)
ORDER_PROCESSING = "processing"
ORDER_IN_TRANSIT = "in-transit"
ORDER_DELIVERED = "delivered"
ORDER_CANCELLED = "cancelled"
ORDER_STATUSES = (ORDER_PROCESSING, ORDER_IN_TRANSIT, ORDER_DELIVERED, ORDER_CANCELLED)
app = FastAPI()


#this shows the restrictions of the user while they are entering their information in the signup page
class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    tax_id: str = Field(min_length=10, max_length=11)
    email: EmailStr
    home_address: str = Field(min_length=5)
    password: str = Field(min_length=8,max_length=72)

#card information restrictions 
class PaymentRequest(BaseModel):
    card_holder: str = Field(min_length=2, max_length=100)
    card_number: str = Field(pattern=r"^\d{16}$")
    expiry_month: int = Field(ge=1, le=12)
    expiry_year: int = Field(ge=2026)
    cvv: str = Field(pattern=r"^\d{3}$")

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class OrderItemRequest(BaseModel):
    product_id: int
    quantity: int = Field(ge=1)


class OrderRequest(BaseModel):
    items: list[OrderItemRequest] = Field(min_length=1)
    delivery_address: str = Field(min_length=5)
    payment: PaymentRequest

class OrderStatusUpdate(BaseModel):
    status : str = Field(pattern=r"^(processing|in-transit|delivered)$") #^ means that starting from the beginning , $to the end 
    #FASTAPI would return 422 error if the status is different than one of these 

class StockQuantity(BaseModel):
    stock : int = Field(ge=0)

# SHOP-268: the price the sales manager sets
class PriceRequest(BaseModel):
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)

# SHOP-271, SHOP-272: the products and the discount percent. 0 ends the discount;
# 100 is not allowed, a product is never free (the price stays above 0).
class DiscountRequest(BaseModel):
    product_ids: list[int] = Field(min_length=1)
    rate: Decimal = Field(ge=0, lt=100, max_digits=5, decimal_places=2)

# SHOP-229: requirement 9 fields plus category and cost. Lengths follow the products table.
# SHOP-255: no price here, requirement 11 gives the price to the sales manager (PATCH .../price).
class ProductRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    model: str = Field(min_length=1, max_length=100)
    serial_number: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=1)
    quantity_in_stock: int = Field(ge=0)
    warranty_status: str = Field(min_length=1, max_length=100)
    distributor: str = Field(min_length=1, max_length=200)
    category_id: int
    cost: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)  # SHOP-227: None = 50% of price

# SHOP-231: categories.name is VARCHAR(100) UNIQUE
class CategoryRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)

NEXT_STATUS = {"processing":"in-transit", "in-transit":"delivered"}


class RefundRequestCreate(BaseModel):
    order_item_id: int
    quantity: int = Field(gt=0)


def get_connection():
    return pymysql.connect(
        host="localhost",
        port=3308,
        user="store",
        password="store",
        database="store",
        cursorclass=pymysql.cursors.DictCursor,
    )

def is_card_expired(month: int, year: int) -> bool :
    today = datetime.now()
    if year < today.year:
        return True
    if year == today.year and month < today.month:
        return True
    return False

DECLINED_TEST_CARD = "4000000000000002"
def mock_bank_approves( card_number : str ) -> bool:
    if card_number == DECLINED_TEST_CARD:
        return False
    return True

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def check_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))

def create_access_token(user_id: int, role: str) -> str:
    payload = {
        "sub": str(user_id),   # kullanıcı id'si (PyJWT string olmasını istiyor)
        "role": role,          # kullanıcının rolü
        "exp": datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRE_MINUTES),  # bitiş süresi
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
# auto_error=False: başlık hiç yoksa FastAPI'nin 403'ü yerine kendi 401'imizi dönelim
bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    """'Authorization: Bearer <token>' başlığından kullanıcıyı okur. Yoksa ya da geçersizse 401."""
    if credentials is None:
        raise HTTPException(status_code=401, detail="Not logged in",
                            headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired",
                            headers={"WWW-Authenticate": "Bearer"})
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token",
                            headers={"WWW-Authenticate": "Bearer"})
    return {"id": int(payload["sub"]), "role": payload["role"]}


def get_optional_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    """Public endpoints: the logged-in user if the token is valid, otherwise None (never 401)."""
    if credentials is None:
        return None
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        return None
    return {"id": int(payload["sub"]), "role": payload["role"]}


def is_product_manager(user: dict | None) -> bool:
    return user is not None and user["role"] == PRODUCT_MANAGER


def sees_unpriced(user: dict | None) -> bool:
    """SHOP-255: a new product has no price until the sales manager sets one.
    Only the two managers see it before that; customers and visitors never do."""
    return user is not None and user["role"] in (PRODUCT_MANAGER, SALES_MANAGER)

class CartItemRequest(BaseModel):
    product_id: int
    quantity: int = Field(ge=1)

class CartQuantityRequest(BaseModel):
    quantity: int = Field(ge=1)

class CartMergeRequest(BaseModel):
    items: list[CartItemRequest]
    # SHOP-163: puan (1–5) zorunlu, yorum isteğe bağlı
class ReviewRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)

class CommentRequest(BaseModel):
    # SHOP-361: a comment added later to a saved rating
    comment: str = Field(min_length=1, max_length=1000)

class ModerateRequest(BaseModel):
    action: Literal["approve", "reject"]


NOT_ON_SALE = "This product has no price yet and cannot be bought"


def get_stock(cursor, product_id: int) -> int:
    cursor.execute("SELECT quantity_in_stock, price FROM products WHERE id = %s", (product_id,))
    row = cursor.fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Product not found")
    if row["price"] is None:
        raise HTTPException(status_code=400, detail=NOT_ON_SALE)  # SHOP-255
    return row["quantity_in_stock"]

def get_cart_quantity(cursor, user_id: int, product_id: int) -> int:
    cursor.execute("SELECT quantity FROM cart_items WHERE user_id = %s AND product_id = %s",
                   (user_id, product_id))
    row = cursor.fetchone()
    return row["quantity"] if row else 0

def save_cart_quantity(cursor, user_id: int, product_id: int, quantity: int):
    # Satır yoksa ekler, varsa miktarı günceller (UNIQUE sayesinde)
    cursor.execute(
        "INSERT INTO cart_items (user_id, product_id, quantity) VALUES (%s, %s, %s) "
        "ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)",
        (user_id, product_id, quantity),
    )

def read_cart(cursor, user_id: int):
    cursor.execute(
        "SELECT cart_items.product_id, cart_items.quantity, products.name, products.price, "
        "products.quantity_in_stock "
        "FROM cart_items JOIN products ON cart_items.product_id = products.id "
        "WHERE cart_items.user_id = %s ORDER BY cart_items.id",
        (user_id,),
    )
    return cursor.fetchall()



def require_role(*allowed_roles: str):
    """Endpoint'te kullanım: Depends(require_role(PRODUCT_MANAGER)). Rol uymuyorsa 403."""
    def checker(current_user: dict = Depends(get_current_user)):
        if current_user["role"] not in allowed_roles:
            raise HTTPException(status_code=403, detail="You do not have permission for this action")
        return current_user
    return checker


@app.get("/")
def home():
    return {"message": "Hello from the online store!"}

# ORDER BY cannot use SQL parameters, so only these fixed strings may reach the query.
# products.id is the tie-breaker that keeps equal prices/sales in a stable order.
SORT_OPTIONS = {
    "price_asc": "products.price ASC, products.id ASC",
    "price_desc": "products.price DESC, products.id ASC",
    "popularity": "products.sold_count DESC, products.id ASC",
    "newest": "products.id DESC",  # SHOP-244: products have no added date, a higher id is newer
}
DEFAULT_ORDER = "products.id ASC"
# SHOP-164: her ürünün ortalama puanı ve değerlendirme sayısı.

RATING_JOIN = (
    "LEFT JOIN (SELECT product_id, AVG(rating) AS average_rating, COUNT(rating) AS review_count "
    "FROM reviews GROUP BY product_id) AS ratings ON ratings.product_id = products.id "
)
RATING_COLUMNS = (
    "ROUND(ratings.average_rating, 1) AS average_rating, "
    "COALESCE(ratings.review_count, 0) AS review_count"
)


# %, _ and \ are special in LIKE, so escape them to search for the text as typed.
def escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@app.get("/products")
def list_products(
    category_name: str | None = None,
    sort: str | None = None,
    search: str | None = None,
    include_inactive: bool = False,
    limit: int | None = Query(default=None, ge=1, le=100),  # SHOP-244: home page shelf asks for 8
    viewer: dict | None = Depends(get_optional_user),
):
    manager = is_product_manager(viewer)
    if sort is not None and sort not in SORT_OPTIONS:
        allowed = ", ".join(SORT_OPTIONS)
        raise HTTPException(
            status_code=400,
            detail=f"Invalid sort option. Allowed values: {allowed}",
        )

    order_by = SORT_OPTIONS[sort] if sort is not None else DEFAULT_ORDER

    query = (
        "SELECT products.*, categories.name AS category, " + RATING_COLUMNS + " "
        "FROM products "
        "JOIN categories ON products.category_id = categories.id "
        + RATING_JOIN
    )
    conditions = []
    params = []
    # SHOP-228: deactivated products never reach the catalog or search.
    # Only the product manager's list (SHOP-175) asks for them with include_inactive=true.
    if not (include_inactive and manager):
        conditions.append("products.is_active = TRUE")
    if not sees_unpriced(viewer):
        conditions.append("products.price IS NOT NULL")  # SHOP-255: not on sale until priced
    if category_name is not None:
        conditions.append("categories.name = %s")
        params.append(category_name)
    if search is not None:
        pattern = f"%{escape_like(search.strip())}%"
        conditions.append("(products.name LIKE %s OR products.description LIKE %s)")
        params += [pattern, pattern]
    if conditions:
        query += "WHERE " + " AND ".join(conditions) + " "
    query += f"ORDER BY {order_by}"
    if limit is not None:
        query += " LIMIT %s"
        params.append(limit)

    connection = get_connection()
    with connection.cursor() as cursor:
        cursor.execute(query, params)
        products = cursor.fetchall()
    connection.close()
    if not manager:
        for product in products:
            product.pop("cost", None)  # SHOP-227: cost is only for the product manager
    return products

@app.get("/products/{product_id:int}") # endpoint
def get_product(product_id: int, viewer: dict | None = Depends(get_optional_user)):
    connection = get_connection()
    with connection.cursor() as cursor:
        cursor.execute(
    "SELECT products.*, " + RATING_COLUMNS + " FROM products "
    + RATING_JOIN + "WHERE products.id = %s",
    (product_id,),
)
        product = cursor.fetchone()
    connection.close()

    if product is None or (product["price"] is None and not sees_unpriced(viewer)):
        raise HTTPException(status_code=404, detail="Product not found")  # SHOP-255
    if not is_product_manager(viewer):
        product.pop("cost", None)  # SHOP-227: cost is only for the product manager
    return product

@app.get("/categories")
def list_categories():
    connection = get_connection()
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM categories ORDER BY id ASC")
        categories = cursor.fetchall()
    connection.close()
    return categories

@app.post("/register", status_code=201)
def register(data: RegisterRequest):
    email = data.email.lower()                       # (a)
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            # (b) Bu e-posta zaten kayıtlı mı?
            cursor.execute("SELECT id FROM users WHERE email = %s", (email,))
            if cursor.fetchone() is not None:
                raise HTTPException(status_code=409, detail="This e-mail is already registered")

            
            # SHOP-81: yeni kullanıcılar Customer rolüyle başlar
            cursor.execute("SELECT id FROM roles WHERE name = %s", (CUSTOMER,))
            customer_role_id = cursor.fetchone()["id"]
            # (c) Kullanıcıyı hash'lenmiş şifreyle ve Customer rolüyle kaydet
            cursor.execute( 
                
                
                
                "INSERT INTO users (name, tax_id, email, home_address, password_hash) "
                "VALUES (%s, %s, %s, %s, %s)",
                (data.name, data.tax_id, email, data.home_address,
                 hash_password(data.password)),
            )
            user_id = cursor.lastrowid               # (d)
        connection.commit()                          # (e)
    finally:
        connection.close()                           # (f)

    # (g) Şifreyi veya hash'i asla geri gönderme
    return {"id": user_id, "name": data.name, "email": email}


@app.post("/login")
def login(data: LoginRequest):
    email = data.email.lower()        # register'da da küçük harfle kaydediyoruz
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT users.id, users.password_hash, roles.name AS role "
                "FROM users JOIN roles ON users.role_id = roles.id "
                "WHERE users.email = %s",
                (email,),
            )
            user = cursor.fetchone()
    finally:
        connection.close()

    # Yanlış e-posta ve yanlış şifre için aynı mesaj
    if user is None or not check_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid e-mail or password",
                            headers={"WWW-Authenticate": "Bearer"})

    return {
        "access_token": create_access_token(user["id"], user["role"]),
        "token_type": "bearer",
        "role": user["role"],
    }
# SHOP-81: giriş yapmış herhangi bir kullanıcı
@app.get("/me")
def me(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT users.id, users.name, users.email, users.tax_id, users.home_address, "
                "roles.name AS role "
                "FROM users JOIN roles ON users.role_id = roles.id WHERE users.id = %s",
                (current_user["id"],),
            )
            user = cursor.fetchone()
    finally:
        connection.close()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user

# SHOP-91: müşteri kendi profilini görür (şifre asla dönmez)
@app.get("/profile")
def get_profile(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT name, email, home_address FROM users WHERE id = %s",
                (current_user["id"],),
            )
            profile = cursor.fetchone()
    finally:
        connection.close()
    if profile is None:
        raise HTTPException(status_code=404, detail="User not found")
    return profile
# SHOP-81: rol kontrolünü denemek için örnek. Sadece Product Manager girebilir.
@app.get("/product-manager/check")
def product_manager_check(current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    return {"message": "Welcome, Product Manager", "user_id": current_user["id"]}

# SHOP-83: sepeti listele
@app.get("/cart")
def get_cart(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            return read_cart(cursor, current_user["id"])
    finally:
        connection.close()

# SHOP-83: sepete ekle (varsa miktarı artırır)
@app.post("/cart/items", status_code=201)
def add_to_cart(data: CartItemRequest, current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            stock = get_stock(cursor, data.product_id)
            new_qty = get_cart_quantity(cursor, current_user["id"], data.product_id) + data.quantity
            if new_qty > stock:
                raise HTTPException(status_code=400, detail=f"Only {stock} left in stock")
            save_cart_quantity(cursor, current_user["id"], data.product_id, new_qty)
            connection.commit()
            return read_cart(cursor, current_user["id"])
    finally:
        connection.close()

# SHOP-83: miktarı değiştir
@app.patch("/cart/items/{product_id:int}")
def change_quantity(product_id: int, data: CartQuantityRequest,
                    current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            if get_cart_quantity(cursor, current_user["id"], product_id) == 0:
                raise HTTPException(status_code=404, detail="Product is not in the cart")
            stock = get_stock(cursor, product_id)
            if data.quantity > stock:
                raise HTTPException(status_code=400, detail=f"Only {stock} left in stock")
            save_cart_quantity(cursor, current_user["id"], product_id, data.quantity)
            connection.commit()
            return read_cart(cursor, current_user["id"])
    finally:
        connection.close()

# SHOP-83: sepetten çıkar
@app.delete("/cart/items/{product_id:int}")
def remove_from_cart(product_id: int, current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM cart_items WHERE user_id = %s AND product_id = %s",
                           (current_user["id"], product_id))
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Product is not in the cart")
            connection.commit()
            return read_cart(cursor, current_user["id"])
    finally:
        connection.close()
# SHOP-83: girişten sonra misafir sepetini kullanıcının sepetine kat
@app.post("/cart/merge")
def merge_cart(data: CartMergeRequest, current_user: dict = Depends(get_current_user)):
    # Misafir listesinde aynı ürün iki kez varsa önce topla
    guest_totals = {}
    for item in data.items:
        guest_totals[item.product_id] = guest_totals.get(item.product_id, 0) + item.quantity

    adjusted = []  # stok yüzünden azaltılan ürünler
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            for product_id, guest_qty in guest_totals.items():
                cursor.execute("SELECT quantity_in_stock, price FROM products WHERE id = %s", (product_id,))
                row = cursor.fetchone()
                if row is None or row["price"] is None:
                    continue  # silinmiş ürün ya da elle gönderilmiş fiyatsız ürün id'si (SHOP-255): atla
                stock = row["quantity_in_stock"]
                wanted = get_cart_quantity(cursor, current_user["id"], product_id) + guest_qty
                final = min(wanted, stock)
                if final < wanted:
                    adjusted.append({"product_id": product_id, "requested": wanted, "added": final})
                if final > 0:
                    save_cart_quantity(cursor, current_user["id"], product_id, final)
            connection.commit()
            return {"cart": read_cart(cursor, current_user["id"]), "adjusted": adjusted}
    finally:
        connection.close()


# SHOP-84: only logged-in customers can pay
@app.post("/payment")
def pay(data: PaymentRequest, current_user: dict = Depends(get_current_user)):
    if is_card_expired(data.expiry_month, data.expiry_year):
        raise HTTPException(status_code=400, detail="Card has expired")
    if not mock_bank_approves(data.card_number):
        raise HTTPException(status_code=402, detail= "Payment declined by the bank")
    card_last4 = data.card_number[-4:]
    return {"status": "approved", "card_last4" : card_last4 }

@app.post("/orders", status_code=201)
def create_order(data: OrderRequest, current_user: dict = Depends(get_current_user)):
    if is_card_expired(data.payment.expiry_month, data.payment.expiry_year):
        raise HTTPException(status_code=400, detail="Card has expired")
    if not mock_bank_approves(data.payment.card_number):
        raise HTTPException(status_code=402, detail="Payment declined by the bank")

    connection = get_connection()
    cursor = connection.cursor()
    try:
        connection.begin()

        total = 0
        prices = {}
        for item in data.items:
            cursor.execute(
                "SELECT price, quantity_in_stock FROM products WHERE id = %s FOR UPDATE",
                (item.product_id,),
            )
            product = cursor.fetchone()
            if product is None:
                raise HTTPException(status_code=404, detail="Product not found")
            if product["price"] is None:
                raise HTTPException(status_code=400, detail=NOT_ON_SALE)  # SHOP-255
            if product["quantity_in_stock"] < item.quantity:
                raise HTTPException(status_code=409, detail="Not enough stock")
            prices[item.product_id] = product["price"]
            total += product["price"] * item.quantity
            

        cursor.execute(       
            "INSERT INTO orders (user_id, total_price, status, card_last4, delivery_address) "
            "VALUES (%s, %s, %s, %s, %s)",
            (current_user["id"], total, ORDER_PROCESSING, data.payment.card_number[-4:],
             data.delivery_address),
        )
        order_id = cursor.lastrowid

        for item in data.items:
            cursor.execute(
                "INSERT INTO deliveries (order_id, user_id, product_id , quantity, total_price, address)"
                "VALUES (%s, %s, %s, %s, %s, %s)",
                (order_id, current_user["id"], item.product_id ,item.quantity , prices[item.product_id] * item.quantity ,data.delivery_address),    
            )
            cursor.execute(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
                "VALUES (%s, %s, %s, %s)",
                (order_id, item.product_id, item.quantity, prices[item.product_id]),
            )
            cursor.execute(
                "UPDATE products SET quantity_in_stock = quantity_in_stock - %s, "
                "sold_count = sold_count + %s WHERE id = %s",
                (item.quantity, item.quantity, item.product_id),
            )

        cursor.execute("DELETE FROM cart_items WHERE user_id = %s", (current_user["id"],))

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    # SHOP-155: runs after the commit, so a failed e-mail cannot cancel the order
    email_sent = email_invoice(order_id, current_user["id"])
    return {"order_id": order_id, "total_price": total, "status": ORDER_PROCESSING, "email_sent": email_sent}
# SHOP-84, SHOP-157 (story SHOP-90): a customer only ever sees their own orders, newest first.
# Same field names as the invoice, so the order history page and the invoice page share one shape.
@app.get("/orders")
def list_my_orders(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            # id DESC breaks ties: two orders placed in the same second still come newest first
            cursor.execute(
                "SELECT id AS order_id, created_at, status, total_price, delivery_address "
                "FROM orders WHERE user_id = %s ORDER BY created_at DESC, id DESC",
                (current_user["id"],),
            )
            orders = cursor.fetchall()

            # One query for the items of all orders, instead of one query per order
            cursor.execute(
                "SELECT order_items.order_id, order_items.product_id, products.name AS product_name, "
                "order_items.quantity, order_items.unit_price "
                "FROM order_items "
                "JOIN orders ON order_items.order_id = orders.id "
                "JOIN products ON order_items.product_id = products.id "
                "WHERE orders.user_id = %s ORDER BY order_items.id",
                (current_user["id"],),
            )
            items = cursor.fetchall()
    finally:
        connection.close()

    items_by_order = {}
    for item in items:
        order_id = item.pop("order_id")
        items_by_order.setdefault(order_id, []).append(item)
    for order in orders:
        order["items"] = items_by_order.get(order["order_id"], [])
    return orders

@app.patch("/orders/{order_id:int}/status")
def change_status(order_id : int,  status_data : OrderStatusUpdate, current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT status FROM orders WHERE orders.id = %s FOR UPDATE", (order_id,)) # FOR UPDATE to avoide crashed if 2 manager press the same button at the same time
            order_stat = cursor.fetchone()
            if order_stat is None:
                raise HTTPException(status_code = 404 , detail= "Order not found")
            checker = False
            for key, value in NEXT_STATUS.items():
                if status_data.status == value and order_stat["status"] == key:
                    checker = True
            if checker == False:
                raise HTTPException(status_code = 400 , detail= "Transition is not possible")
            cursor.execute("UPDATE orders SET status = %s WHERE orders.id = %s ", (status_data.status,order_id))
            if status_data.status == "delivered":
                cursor.execute("UPDATE orders SET delivered_at = NOW() WHERE orders.id = %s ", (order_id,))
                cursor.execute("UPDATE deliveries SET completed = TRUE WHERE deliveries.order_id = %s", (order_id,))
            connection.commit()
    finally:
        connection.close()
    return {"old_status": order_stat["status"], "new_status": status_data.status}

@app.patch("/orders/{order_id:int}/cancel")
def cancel_order(order_id: int, current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        connection.begin()

        # lock the order row so a status change at the same time has to wait
        cursor.execute("SELECT status, user_id FROM orders WHERE id = %s FOR UPDATE", (order_id,))
        order = cursor.fetchone()
        if order is None or order["user_id"] != current_user["id"]:
            raise HTTPException(status_code=404, detail="Order not found")
        if order["status"] != ORDER_PROCESSING:
            raise HTTPException(status_code=400, detail="Only processing orders can be cancelled")

        # give the products back to the stock (fixed order avoids deadlocks)
        cursor.execute(
            "SELECT product_id, quantity FROM order_items WHERE order_id = %s ORDER BY product_id",
            (order_id,),
        )
        items = cursor.fetchall()
        for item in items:
            cursor.execute(
                "UPDATE products SET quantity_in_stock = quantity_in_stock + %s, "
                "sold_count = sold_count - %s WHERE id = %s",
                (item["quantity"], item["quantity"], item["product_id"]),
            )

        cursor.execute("UPDATE orders SET status = %s WHERE id = %s", (ORDER_CANCELLED, order_id))
        cursor.execute("UPDATE deliveries SET completed = TRUE WHERE order_id = %s", (order_id,))

        connection.commit()
        return {"order_id": order_id, "status": ORDER_CANCELLED, "returned_items": len(items)}
    
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def read_invoice(cursor, order_id: int, user_id: int | None) -> dict | None:
    """Invoice of one order if it belongs to user_id, otherwise None. Used by the endpoint and the e-mail.
    user_id=None reads the order whoever placed it (product manager, SHOP-226)."""
    query = (
        "SELECT orders.id, orders.created_at, orders.status, orders.total_price, "
        "orders.card_last4, orders.delivery_address, orders.email_sent, "
        "users.name, users.email, users.tax_id, users.home_address "
        "FROM orders JOIN users ON orders.user_id = users.id "
        "WHERE orders.id = %s"
    )
    params = (order_id,)
    if user_id is not None:
        query += " AND orders.user_id = %s"
        params = (order_id, user_id)
    cursor.execute(query, params)
    order = cursor.fetchone()
    if order is None:
        return None

    cursor.execute(
        "SELECT order_items.product_id, products.name AS product_name, "
        "order_items.quantity, order_items.unit_price "
        "FROM order_items JOIN products ON order_items.product_id = products.id "
        "WHERE order_items.order_id = %s ORDER BY order_items.id",
        (order_id,),
    )
    items = cursor.fetchall()

    return {
        "order_id": order["id"],
        "created_at": order["created_at"],
        "status": order["status"],
        "total_price": order["total_price"],
        "card_last4": order["card_last4"],
        "delivery_address": order["delivery_address"],
        "customer": {
            "name": order["name"],
            "email": order["email"],
            "tax_id": order["tax_id"],
            "home_address": order["home_address"],
        },
        "items": items,
        "email_sent": bool(order["email_sent"]),  # SHOP-89: shown by the frontend's e-mail notice
    }


def find_invoice(order_id: int, current_user: dict) -> dict:
    """SHOP-151, SHOP-226, SHOP-283: a customer gets only their own invoice, a product manager and a
    sales manager get any invoice. Another customer's order answers 404 like a missing one, so order
    ids cannot be probed."""
    owner_id = None if current_user["role"] in (PRODUCT_MANAGER, SALES_MANAGER) else current_user["id"]
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            invoice = read_invoice(cursor, order_id, owner_id)
    finally:
        connection.close()

    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return invoice


# SHOP-150, SHOP-151 (story SHOP-88), SHOP-226 (story SHOP-159): invoice of one order.
@app.get("/orders/{order_id:int}/invoice")
def get_invoice(order_id: int, current_user: dict = Depends(get_current_user)):
    return find_invoice(order_id, current_user)


# SHOP-226 (story SHOP-159): the same invoice as a PDF download, same access rule as above.
@app.get("/orders/{order_id:int}/invoice/pdf")
def download_invoice_pdf(order_id: int, current_user: dict = Depends(get_current_user)):
    invoice = find_invoice(order_id, current_user)
    return Response(
        content=build_invoice_pdf(invoice),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="invoice_{order_id}.pdf"'},
    )


# SHOP-225 (story SHOP-159): every invoice for the product manager, newest first.
@app.get("/invoices")
def list_invoices(current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT orders.id AS order_id, users.name AS customer_name, "
                "orders.created_at, orders.total_price "
                "FROM orders JOIN users ON orders.user_id = users.id "
                "ORDER BY orders.created_at DESC, orders.id DESC"
            )
            invoices = cursor.fetchall()
    finally:
        connection.close()
    return invoices


# SHOP-282 (story SHOP-259): the sales manager lists the invoices of a date range.
# Both dates are included: 2026-11-30 also lists every order of the 30th.
MAX_REPORT_DAYS = 366


def check_date_range(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    """Returns (start, end_exclusive) for 'created_at >= start AND created_at < end_exclusive'."""
    if start_date > end_date:
        raise HTTPException(status_code=400, detail="start_date must not be after end_date")
    start = datetime.combine(start_date, datetime.min.time())
    end_exclusive = datetime.combine(end_date + timedelta(days=1), datetime.min.time())
    return start, end_exclusive


@app.get("/sales/invoices")
def list_invoices_in_range(start_date: date, end_date: date,
                           current_user: dict = Depends(require_role(SALES_MANAGER))):
    start, end_exclusive = check_date_range(start_date, end_date)
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT orders.id AS order_id, users.name AS customer_name, "
                "orders.created_at, orders.total_price, orders.status "
                "FROM orders JOIN users ON orders.user_id = users.id "
                "WHERE orders.created_at >= %s AND orders.created_at < %s "
                "ORDER BY orders.created_at DESC, orders.id DESC",
                (start, end_exclusive),
            )
            invoices = cursor.fetchall()
    finally:
        connection.close()
    return invoices


# SHOP-285, SHOP-286 (story SHOP-260): revenue, cost and profit between two dates, plus one row per
# day for the chart. Cancelled orders are not income. profit < 0 is a loss.
# The cost of a product defaults to 50% of its price (SHOP-227); the COALESCE covers a product
# whose cost is NULL.
@app.get("/sales/revenue")
def revenue_report(start_date: date, end_date: date,
                   current_user: dict = Depends(require_role(SALES_MANAGER))):
    start, end_exclusive = check_date_range(start_date, end_date)
    if (end_date - start_date).days >= MAX_REPORT_DAYS:
        raise HTTPException(status_code=400, detail=f"The date range can be at most {MAX_REPORT_DAYS} days")

    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT DATE(orders.created_at) AS day, "
                "SUM(order_items.unit_price * order_items.quantity) AS revenue, "
                "SUM(COALESCE(products.cost, order_items.unit_price * 0.5) * order_items.quantity) AS cost "
                "FROM orders "
                "JOIN order_items ON order_items.order_id = orders.id "
                "JOIN products ON products.id = order_items.product_id "
                "WHERE orders.created_at >= %s AND orders.created_at < %s AND orders.status <> %s "
                "GROUP BY DATE(orders.created_at) ORDER BY day",
                (start, end_exclusive, ORDER_CANCELLED),
            )
            rows = cursor.fetchall()
    finally:
        connection.close()

    rows_by_day = {row["day"]: row for row in rows}
    days = []
    total_revenue = Decimal("0")
    total_cost = Decimal("0")
    day = start_date
    while day <= end_date:  # days without orders are listed too, so the chart has no gaps
        row = rows_by_day.get(day)
        revenue = to_cents(row["revenue"]) if row else Decimal("0.00")
        cost = to_cents(row["cost"]) if row else Decimal("0.00")
        days.append({"date": day, "revenue": revenue, "cost": cost, "profit": revenue - cost})
        total_revenue += revenue
        total_cost += cost
        day += timedelta(days=1)

    return {
        "start_date": start_date,
        "end_date": end_date,
        "revenue": total_revenue,
        "cost": total_cost,
        "profit": total_revenue - total_cost,
        "days": days,
    }


# SHOP-152, SHOP-153, SHOP-155 (story SHOP-89): build the PDF and e-mail it after the order is saved.
# Never raises: the order is already committed, so an e-mail problem must not turn it into an error.
def email_invoice(order_id: int, user_id: int) -> bool:
    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                invoice = read_invoice(cursor, order_id, user_id)
                if invoice is None:
                    return False
                send_invoice_email(invoice, build_invoice_pdf(invoice))
                cursor.execute("UPDATE orders SET email_sent = TRUE WHERE id = %s", (order_id,))
            connection.commit()
        finally:
            connection.close()
        return True
    except Exception:
        logger.exception("Invoice e-mail for order %s failed; the order is kept", order_id)
        return False


@app.get("/deliveries")
def list_deliveries(status: str| None = None , current_user: dict = Depends(require_role(PRODUCT_MANAGER))): # None = None shows the default 
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            if status is None:
                cursor.execute("SELECT d.*, o.status FROM deliveries d LEFT JOIN orders o ON d.order_id = o.id " \
                "ORDER BY d.id ")
                deliveries = cursor.fetchall()
            else:
                cursor.execute("SELECT d.*, o.status FROM deliveries d LEFT JOIN orders o ON d.order_id = o.id " \
                "WHERE o.status = %s ORDER BY d.id ", (status,))
                deliveries = cursor.fetchall()

    finally:
        connection.close()
    return deliveries

def has_delivered(cursor, user_id, product_id) -> bool:
    cursor.execute(
        "SELECT 1 FROM deliveries d JOIN orders o ON o.id = d.order_id "
        "WHERE d.user_id = %s AND d.product_id = %s "
        "AND (d.completed = TRUE OR o.status = 'delivered') LIMIT 1",
        (user_id, product_id))
    return cursor.fetchone() is not None


@app.post("/products/{product_id:int}/reviews", status_code=201)
def create_review(product_id: int, data: ReviewRequest,
                  current_user: dict = Depends(require_role(CUSTOMER))):
    comment = (data.comment or "").strip() or None      # boş yorum = yorum yok
    comment_status = "pending" if comment else None
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM products WHERE id = %s", (product_id,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Product not found")
            if not has_delivered(cursor, current_user["id"], product_id):
                raise HTTPException(status_code=403,
                                    detail="You can only review products delivered to you")
            cursor.execute("SELECT id, rating, comment_status FROM reviews WHERE user_id = %s AND product_id = %s",
                           (current_user["id"], product_id))
            existing = cursor.fetchone()
            if existing is not None and existing["rating"] is not None:
                raise HTTPException(status_code=409, detail="You have already reviewed this product")
            if existing is not None:
                # the customer commented first (no rating yet): add the rating to that review
                cursor.execute("UPDATE reviews SET rating = %s WHERE id = %s", (data.rating, existing["id"]))
                connection.commit()
                return {"id": existing["id"], "rating": data.rating, "comment_status": existing["comment_status"]}
            cursor.execute(
                "INSERT INTO reviews (user_id, product_id, rating, comment, comment_status) "
                "VALUES (%s, %s, %s, %s, %s)",
                (current_user["id"], product_id, data.rating, comment, comment_status),
            )
            review_id = cursor.lastrowid
        connection.commit()
    finally:
        connection.close()
    return {"id": review_id, "rating": data.rating, "comment_status": comment_status}

@app.get("/products/{product_id:int}/reviews")
def list_reviews(product_id: int):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM products WHERE id = %s", (product_id,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Product not found")
            cursor.execute(
                "SELECT AVG(rating) AS average, COUNT(rating) AS count "   # a comment without a rating is not counted
                "FROM reviews WHERE product_id = %s",
                (product_id,),
            )
            stats = cursor.fetchone()
            cursor.execute(
                "SELECT reviews.id, users.name AS user_name, reviews.rating, "
                "reviews.comment, reviews.created_at "
                "FROM reviews JOIN users ON reviews.user_id = users.id "
                "WHERE reviews.product_id = %s AND reviews.comment_status = 'approved' "
                "ORDER BY reviews.created_at DESC",
                (product_id,),
            )
            reviews = cursor.fetchall()
    finally:
        connection.close()
    average = round(float(stats["average"]), 1) if stats["average"] is not None else None
    return {"average_rating": average, "rating_count": stats["count"], "reviews": reviews}



@app.get("/products/{product_id:int}/my-review")
def my_review(product_id: int, current_user: dict = Depends(require_role(CUSTOMER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            delivered = has_delivered(cursor, current_user["id"], product_id)
            cursor.execute(
                "SELECT id, rating, comment, comment_status, created_at "
                "FROM reviews WHERE user_id = %s AND product_id = %s",
                (current_user["id"], product_id),
            )
            review = cursor.fetchone()
    finally:
        connection.close()
    return {"delivered": delivered, "review": review}

@app.patch("/products/{product_id:int}/my-review")
def add_comment(product_id: int, data: CommentRequest,
                current_user: dict = Depends(require_role(CUSTOMER))):
    """SHOP-361: rating and comment are separate, and either can come first.
    The comment waits for a product manager (comment_status = 'pending').
    A new comment is allowed when there is none yet or the last one was rejected.
    Without a saved review, the comment starts a new review with no rating (rating = NULL)."""
    comment = data.comment.strip()
    if not comment:
        raise HTTPException(status_code=422, detail="Comment cannot be empty")
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, rating, comment_status FROM reviews WHERE user_id = %s AND product_id = %s",
                (current_user["id"], product_id),
            )
            review = cursor.fetchone()
            if review is None:
                # comment before any rating: only for products delivered to this customer
                if not has_delivered(cursor, current_user["id"], product_id):
                    raise HTTPException(status_code=403,
                                        detail="You can only comment on products delivered to you")
                cursor.execute(
                    "INSERT INTO reviews (user_id, product_id, rating, comment, comment_status) "
                    "VALUES (%s, %s, NULL, %s, 'pending')",
                    (current_user["id"], product_id, comment),
                )
                review = {"id": cursor.lastrowid, "rating": None}
            elif review["comment_status"] in ("pending", "approved"):
                raise HTTPException(status_code=409, detail="You have already commented on this product")
            else:
                cursor.execute(
                    "UPDATE reviews SET comment = %s, comment_status = 'pending' WHERE id = %s",
                    (comment, review["id"]),
                )
        connection.commit()
    finally:
        connection.close()
    return {"id": review["id"], "rating": review["rating"], "comment": comment, "comment_status": "pending"}

@app.get("/reviews/pending/count")
def count_pending_reviews(current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) AS count FROM reviews WHERE comment_status = 'pending'")
            return {"count": cursor.fetchone()["count"]}
    finally:
        connection.close()

@app.get("/reviews/pending")
def list_pending_reviews(current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT reviews.id, reviews.product_id, products.name AS product_name, "
                "users.name AS user_name, reviews.rating, reviews.comment, reviews.created_at "
                "FROM reviews "
                "JOIN products ON reviews.product_id = products.id "
                "JOIN users ON reviews.user_id = users.id "
                "WHERE reviews.comment_status = 'pending' "
                "ORDER BY reviews.created_at ASC",
            )
            return cursor.fetchall()
    finally:
        connection.close()

@app.patch("/reviews/{review_id:int}")
def moderate_review(review_id: int, data: ModerateRequest,
                    current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    new_status = "approved" if data.action == "approve" else "rejected"
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT comment_status FROM reviews WHERE id = %s", (review_id,))
            review = cursor.fetchone()
            if review is None:
                raise HTTPException(status_code=404, detail="Review not found")
            if review["comment_status"] is None:
                raise HTTPException(status_code=400, detail="This review has no comment to moderate")
            cursor.execute("UPDATE reviews SET comment_status = %s WHERE id = %s",
                           (new_status, review_id))
        connection.commit()
    finally:
        connection.close()
    return {"id": review_id, "comment_status": new_status}


@app.patch("/products/{product_id:int}/stock")
def stock_update(product_id:int, stock_data : StockQuantity ,current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT quantity_in_stock FROM products WHERE products.id = %s FOR UPDATE" , (product_id,))
            products = cursor.fetchone()

            if products is None:
                raise HTTPException(status_code = 404 , detail= "Product not found")

            cursor.execute( "UPDATE products SET quantity_in_stock = %s WHERE id = %s", (stock_data.stock, product_id),)
            connection.commit()
            return {"product_id": product_id, "old_stock": products["quantity_in_stock"], "new_stock": stock_data.stock}
    finally:
        connection.close()


# SHOP-268 (story SHOP-255): requirement 11, the sales manager sets the price.
@app.patch("/products/{product_id:int}/price")
def price_update(product_id: int, data: PriceRequest,
                 current_user: dict = Depends(require_role(SALES_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT price FROM products WHERE id = %s FOR UPDATE", (product_id,))
            product = cursor.fetchone()
            if product is None:
                raise HTTPException(status_code=404, detail="Product not found")
            # SHOP-227: a product added without a cost gets 50% of its first price.
            # SHOP-256: a new price ends a running discount, the typed price is what customers pay.
            cursor.execute(
                "UPDATE products SET price = %s, cost = COALESCE(cost, %s), "
                "original_price = NULL, discount_rate = 0 WHERE id = %s",
                (data.price, half_of(data.price), product_id),
            )
            connection.commit()
            return {"product_id": product_id, "old_price": product["price"], "new_price": data.price}
    finally:
        connection.close()


def to_cents(amount: Decimal) -> Decimal:
    return amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def half_of(price: Decimal) -> Decimal:
    return to_cents(price * Decimal("0.5"))


# SHOP-271 (story SHOP-256): requirement 11, the sales manager gives the products and the rate,
# the system sets the new price. price stays what customers pay, so carts, orders and
# order_items.unit_price use the discounted price, and a refund after the campaign
# returns what was paid (requirement 16).
@app.post("/products/discount")
def apply_discount(data: DiscountRequest, background_tasks: BackgroundTasks,
                   current_user: dict = Depends(require_role(SALES_MANAGER))):
    product_ids = sorted(set(data.product_ids))  # same order every time, so two requests cannot deadlock
    placeholders = ", ".join(["%s"] * len(product_ids))
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                f"SELECT id, name, price, original_price, is_active FROM products WHERE id IN ({placeholders}) "
                "ORDER BY id FOR UPDATE",
                product_ids,
            )
            products = cursor.fetchall()
            missing = sorted(set(product_ids) - {p["id"] for p in products})
            if missing:
                raise HTTPException(status_code=404, detail=f"Products not found: {missing}")
            unpriced = [p["id"] for p in products if p["price"] is None]
            if unpriced:
                raise HTTPException(status_code=400, detail=f"Products without a price: {unpriced}")

            results = []
            notification_ids = []
            for product in products:
                # Always from the price before any discount: 20% then 10% means 10% off, not 28%
                base = product["original_price"] if product["original_price"] is not None else product["price"]
                if data.rate == 0:
                    new_price, original_price = base, None  # discount ends, back to the original price
                else:
                    new_price, original_price = to_cents(base * (100 - data.rate) / 100), base
                    if new_price <= 0:
                        raise HTTPException(status_code=400,
                                            detail=f"Product {product['id']} would cost 0 after the discount")
                cursor.execute(
                    "UPDATE products SET price = %s, original_price = %s, discount_rate = %s WHERE id = %s",
                    (new_price, original_price, data.rate, product["id"]),
                )
                new_ids = notify_wish_lists(cursor, product, new_price, data.rate)
                notification_ids += new_ids
                results.append({"product_id": product["id"], "old_price": product["price"],
                                "new_price": new_price, "original_price": original_price,
                                "discount_rate": data.rate, "notified_users": len(new_ids)})
            connection.commit()
    finally:
        connection.close()
    # SHOP-279: after the commit and after the response, so a failed e-mail cannot undo the discount
    if notification_ids:
        background_tasks.add_task(email_discount_notifications, notification_ids)
    return results


def notify_wish_lists(cursor, product: dict, new_price: Decimal, rate: Decimal) -> list[int]:
    """SHOP-278 (story SHOP-258): requirement 11, one notification for every user whose wish list
    has the product. Only when the price went down ("so that I can buy it cheaper"): ending a
    discount or making it smaller sends nothing, and neither does a deactivated product."""
    if new_price >= product["price"] or not product["is_active"]:
        return []
    message = (f"{product['name']} in your wish list is now {rate.normalize():f}% off: "
               f"{money(new_price)} (was {money(product['price'])})")
    cursor.execute("SELECT user_id FROM wishlist_items WHERE product_id = %s ORDER BY user_id",
                   (product["id"],))
    ids = []
    for row in cursor.fetchall():
        cursor.execute(
            "INSERT INTO notifications (user_id, product_id, message, old_price, new_price) "
            "VALUES (%s, %s, %s, %s, %s)",
            (row["user_id"], product["id"], message, product["price"], new_price),
        )
        ids.append(cursor.lastrowid)
    return ids


def email_discount_notifications(notification_ids: list[int]) -> None:
    """SHOP-279: one e-mail per user for the products of one discount. Runs in the background;
    a failure is only logged, the discount and the notifications stay."""
    placeholders = ", ".join(["%s"] * len(notification_ids))
    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT notifications.id, notifications.user_id, notifications.old_price, "
                    "notifications.new_price, products.name, users.name AS customer_name, users.email "
                    "FROM notifications JOIN products ON notifications.product_id = products.id "
                    "JOIN users ON notifications.user_id = users.id "
                    f"WHERE notifications.id IN ({placeholders}) ORDER BY notifications.user_id, notifications.id",
                    notification_ids,
                )
                by_user = {}
                for row in cursor.fetchall():
                    by_user.setdefault(row["user_id"], []).append(row)
                for user_id, rows in by_user.items():
                    try:
                        send_discount_email({"name": rows[0]["customer_name"], "email": rows[0]["email"]}, rows)
                    except Exception:
                        logger.exception("Discount e-mail to user %s failed; the notification is kept", user_id)
                        continue
                    sent = [row["id"] for row in rows]
                    cursor.execute(
                        f"UPDATE notifications SET email_sent = TRUE WHERE id IN ({', '.join(['%s'] * len(sent))})",
                        sent,
                    )
                    connection.commit()
        finally:
            connection.close()
    except Exception:
        logger.exception("Discount e-mails could not be sent")


# SHOP-278: the logged-in user's own notifications, newest first (header list, SHOP-277)
@app.get("/notifications")
def list_notifications(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, product_id, message, old_price, new_price, is_read, created_at "
                "FROM notifications WHERE user_id = %s ORDER BY id DESC",
                (current_user["id"],),
            )
            return cursor.fetchall()
    finally:
        connection.close()


# SHOP-278: number on the header badge
@app.get("/notifications/unread/count")
def count_unread_notifications(current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) AS unread FROM notifications WHERE user_id = %s AND is_read = FALSE",
                           (current_user["id"],))
            return cursor.fetchone()
    finally:
        connection.close()


# SHOP-278: mark one notification as read. Someone else's notification answers 404, as if it did not exist.
@app.patch("/notifications/{notification_id:int}/read")
def mark_notification_read(notification_id: int, current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM notifications WHERE id = %s AND user_id = %s",
                           (notification_id, current_user["id"]))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Notification not found")
            cursor.execute("UPDATE notifications SET is_read = TRUE WHERE id = %s", (notification_id,))
            connection.commit()
    finally:
        connection.close()
    return {"id": notification_id, "is_read": True}


def product_cost(data: ProductRequest, price: Decimal | None) -> Decimal | None:
    """SHOP-227: the cost the product manager typed, or 50% of the price when left empty.
    SHOP-255: a product with no price yet keeps NULL, the first price fills it in."""
    if data.cost is not None:
        return data.cost
    return half_of(price) if price is not None else None


def check_product_fields(cursor, data: ProductRequest, product_id: int = 0):
    """SHOP-229: the category must exist (422, shown next to the field) and the serial number
    must not belong to another product (409). product_id is the product being edited, 0 when new."""
    cursor.execute("SELECT id FROM categories WHERE id = %s", (data.category_id,))
    if cursor.fetchone() is None:
        raise HTTPException(status_code=422, detail=[{
            "type": "value_error", "loc": ["body", "category_id"],
            "msg": "Category not found", "input": data.category_id,
        }])
    cursor.execute(
        "SELECT id FROM products WHERE serial_number = %s AND id <> %s",
        (data.serial_number, product_id),
    )
    if cursor.fetchone() is not None:
        raise HTTPException(status_code=409, detail="Another product already uses this serial number")


def product_values(data: ProductRequest, price: Decimal | None) -> tuple:
    return (data.name, data.model, data.serial_number, data.description, data.quantity_in_stock,
            data.warranty_status, data.distributor, data.category_id, product_cost(data, price))


# SHOP-229 (story SHOP-160): product manager adds a product.
# SHOP-255: it is saved without a price and stays hidden from customers until the sales manager prices it.
@app.post("/products", status_code=201)
def create_product(data: ProductRequest, current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            check_product_fields(cursor, data)
            cursor.execute(
                "INSERT INTO products (name, model, serial_number, description, quantity_in_stock, "
                "warranty_status, distributor, category_id, cost) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                product_values(data, None),
            )
            product_id = cursor.lastrowid
            connection.commit()
            cursor.execute("SELECT * FROM products WHERE id = %s", (product_id,))
            return cursor.fetchone()
    finally:
        connection.close()


# SHOP-229 (story SHOP-160): product manager edits a product. Same body as create.
# SHOP-255: the price is left as it is, only the sales manager changes it.
@app.put("/products/{product_id:int}")
def update_product(product_id: int, data: ProductRequest,
                   current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, price FROM products WHERE id = %s FOR UPDATE", (product_id,))
            product = cursor.fetchone()
            if product is None:
                raise HTTPException(status_code=404, detail="Product not found")
            check_product_fields(cursor, data, product_id)
            cursor.execute(
                "UPDATE products SET name = %s, model = %s, serial_number = %s, description = %s, "
                "quantity_in_stock = %s, warranty_status = %s, distributor = %s, "
                "category_id = %s, cost = %s WHERE id = %s",
                product_values(data, product["price"]) + (product_id,),
            )
            connection.commit()
            cursor.execute("SELECT * FROM products WHERE id = %s", (product_id,))
            return cursor.fetchone()
    finally:
        connection.close()


# SHOP-230 (story SHOP-160): soft delete. The row stays with is_active = FALSE,
# so orders, invoices and deliveries that point to it keep working.
@app.delete("/products/{product_id:int}", status_code=204)
def deactivate_product(product_id: int, current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM products WHERE id = %s", (product_id,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Product not found")
            cursor.execute("UPDATE products SET is_active = FALSE WHERE id = %s", (product_id,))
            connection.commit()
    finally:
        connection.close()
    return Response(status_code=204)


def category_name(cursor, data: CategoryRequest, category_id: int = 0) -> str:
    """SHOP-231: trimmed name, 422 if blank, 409 if another category already has it (case ignored)."""
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail=[{
            "type": "value_error", "loc": ["body", "name"], "msg": "Category name is required", "input": data.name,
        }])
    cursor.execute("SELECT id FROM categories WHERE name = %s AND id <> %s", (name, category_id))
    if cursor.fetchone() is not None:
        raise HTTPException(status_code=409, detail="There is already a category with this name")
    return name


# SHOP-231 (story SHOP-161): product manager adds a category.
@app.post("/categories", status_code=201)
def create_category(data: CategoryRequest, current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            name = category_name(cursor, data)
            cursor.execute("INSERT INTO categories (name) VALUES (%s)", (name,))
            category_id = cursor.lastrowid
            connection.commit()
    finally:
        connection.close()
    return {"id": category_id, "name": name}


# SHOP-231 (story SHOP-161): product manager renames a category.
@app.patch("/categories/{category_id:int}")
def rename_category(category_id: int, data: CategoryRequest,
                    current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM categories WHERE id = %s FOR UPDATE", (category_id,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Category not found")
            name = category_name(cursor, data, category_id)
            cursor.execute("UPDATE categories SET name = %s WHERE id = %s", (name, category_id))
            connection.commit()
    finally:
        connection.close()
    return {"id": category_id, "name": name}


# SHOP-231, SHOP-232 (story SHOP-161): product manager deletes a category that has no products.
# Deactivated products still belong to their category, so they block the delete too.
@app.delete("/categories/{category_id:int}", status_code=204)
def delete_category(category_id: int, current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM categories WHERE id = %s FOR UPDATE", (category_id,))
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Category not found")
            cursor.execute("SELECT COUNT(*) AS product_count FROM products WHERE category_id = %s", (category_id,))
            if cursor.fetchone()["product_count"] > 0:
                raise HTTPException(
                    status_code=409,
                    detail="This category still has products, so it cannot be deleted. "
                           "Move its products to another category first.",
                )
            cursor.execute("DELETE FROM categories WHERE id = %s", (category_id,))
            connection.commit()
    finally:
        connection.close()
    return Response(status_code=204)

@app.post("/orders/{order_id}/refunds", status_code= 201)
def refund_orders( order_id: int, body: RefundRequestCreate, current_user=Depends(get_current_user)):
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT order_items.id, order_items.quantity, order_items.unit_price, " \
                    "orders.status, orders.created_at " \
                    "FROM order_items " \
                    "JOIN orders ON orders.id = order_items.order_id " \
                    "WHERE order_items.id = %s AND orders.id = %s AND orders.user_id = %s ",
                    (body.order_item_id, order_id, current_user["id"])
                )
                item = cursor.fetchone()

                if item is None:
                    raise HTTPException(status_code=404, detail="Order item not found")
                
                if item["status"] != ORDER_DELIVERED:
                    raise HTTPException(status_code=400, detail="Only delivered products can be refunded")

                if datetime.now() - item["created_at"] > timedelta(days=30):
                    raise HTTPException(status_code=400, detail="Refund window of 30 days has passed")

                cursor.execute(
                    "SELECT COALESCE(SUM(quantity), 0) AS already_requested "
                    "FROM refund_requests "
                    "WHERE order_item_id = %s AND status <> 'rejected'",
                    (body.order_item_id,),
                )
                already_requested = cursor.fetchone()["already_requested"]

                if body.quantity > item["quantity"] - already_requested:
                    raise HTTPException(status_code=400, detail="Refund quantity exceeds what can still be returned")

                refund_amount = item["unit_price"] * body.quantity
                cursor.execute(
                    "INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount) "
                    "VALUES (%s, %s, %s, %s)",
                    (body.order_item_id, current_user["id"], body.quantity, refund_amount),
                )
                refund_id = cursor.lastrowid

            connection.commit()
            return {
                "refund_id": refund_id,
                "order_item_id": body.order_item_id,
                "quantity": body.quantity,
                "refund_amount": str(refund_amount),
                "status": "requested",
            }

        finally:
            connection.close()
           
       
@app.get("/deliveries/orders")
def list_delivery_orders(status: str | None = None,
                         current_user: dict = Depends(require_role(PRODUCT_MANAGER))):
    query = (
        "SELECT o.id AS order_id, o.status, o.created_at, o.delivered_at, o.total_price, "
        "u.id AS customer_id, u.name AS customer_name, d.address, d.completed, "
        "d.product_id, p.name AS product_name, d.quantity, d.total_price AS line_total "
        "FROM deliveries d "
        "JOIN orders o ON d.order_id = o.id "
        "JOIN users u ON d.user_id = u.id "
        "JOIN products p ON d.product_id = p.id "
    )
    params = ()
    if status is not None:
        query += "WHERE o.status = %s "
        params = (status,)
    query += "ORDER BY o.id, d.id"
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params)
            rows = cursor.fetchall()
    finally:
        connection.close()
    
    orders = {}
    for row in rows:
        if row["order_id"] not in orders:
            orders[row["order_id"]] = {
                "order_id": row["order_id"],
                "status": row["status"],
                "created_at": row["created_at"],
                "delivered_at": row["delivered_at"],
                "total_price": row["total_price"],
                "customer_id": row["customer_id"],
                "customer_name": row["customer_name"],
                "address": row["address"],
                "completed": row["completed"],
                "items": [],
            }
        orders[row["order_id"]]["items"].append({
            "product_id": row["product_id"],
            "product_name": row["product_name"],
            "quantity": row["quantity"],
            "total_price": row["line_total"],
        })
    return list(orders.values())

@app.get("/refunds")
def list_refunds(
    status: Literal["requested", "approved", "rejected"] = "requested" ,
    current_user: dict = Depends(require_role(SALES_MANAGER))):
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT refund_requests.id, orders.id AS order_id, "
                "users.name AS customer_name, products.name AS product_name, "
                "refund_requests.quantity, refund_requests.refund_amount, "
                "refund_requests.status, refund_requests.created_at "
                "FROM refund_requests "
                "JOIN order_items ON order_items.id = refund_requests.order_item_id "
                "JOIN orders ON orders.id = order_items.order_id "
                "JOIN products ON products.id = order_items.product_id "
                "JOIN users ON users.id = refund_requests.user_id "
                "WHERE refund_requests.status = %s "
                "ORDER BY refund_requests.created_at",
                (status,),
            )
            rows = cursor.fetchall()

            return [
            {
                "id": row["id"],
                "order_id": row["order_id"],
                "customer_name": row["customer_name"],
                "product_name": row["product_name"],
                "quantity": row["quantity"],
                "refund_amount": str(row["refund_amount"]),
                "status": row["status"],
                "created_at": row["created_at"],
            }
            for row in rows
        ]
    finally:
        connection.close()

@app.patch("/refunds/{refund_id:int}/approve")
def approve_refund(refund_id: int, current_user: dict = Depends(require_role(SALES_MANAGER))):
    connection = get_connection()
    try:
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT refund_requests.status, refund_requests.quantity, order_items.product_id "
                "FROM refund_requests "
                "JOIN order_items ON order_items.id = refund_requests.order_item_id "
                "WHERE refund_requests.id = %s FOR UPDATE",
                (refund_id,),
            )
            refund = cursor.fetchone()

            if refund is None:
                raise HTTPException(status_code=404, detail="Refund request not found")

            if refund["status"] != "requested":
                raise HTTPException(status_code=400, detail="Only requested refunds can be approved")

            cursor.execute(
                "UPDATE products SET quantity_in_stock = quantity_in_stock + %s WHERE id = %s",
                (refund["quantity"], refund["product_id"]),
            )
            cursor.execute(
                "UPDATE refund_requests SET status = 'approved', decided_at = NOW() WHERE id = %s",
                (refund_id,),
            )

        connection.commit()
        return {"refund_id": refund_id, "status": "approved"}
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@app.patch("/refunds/{refund_id:int}/reject")
def reject_refund(refund_id: int, current_user: dict = Depends(require_role(SALES_MANAGER))):
    connection = get_connection()
    try:
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT status FROM refund_requests WHERE id = %s FOR UPDATE",
                (refund_id,),
            )
            refund = cursor.fetchone()

            if refund is None:
                raise HTTPException(status_code=404, detail="Refund request not found")

            if refund["status"] != "requested":
                raise HTTPException(status_code=400, detail="Only requested refunds can be rejected")

            cursor.execute(
                "UPDATE refund_requests SET status = 'rejected', decided_at = NOW() WHERE id = %s",
                (refund_id,),
            )

        connection.commit()
        return {"refund_id": refund_id, "status": "rejected"}
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

