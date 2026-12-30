CREATE TABLE categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE products (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    name              VARCHAR(200)   NOT NULL,
    model             VARCHAR(100)   NOT NULL,
    serial_number     VARCHAR(100)   NOT NULL UNIQUE,
    description       TEXT           NOT NULL,
    quantity_in_stock INT            NOT NULL DEFAULT 0,
    price             DECIMAL(10, 2) NULL,     -- SHOP-255: NULL until the sales manager sets it
    warranty_status   VARCHAR(100)   NOT NULL,
    distributor       VARCHAR(200)   NOT NULL,
    sold_count        INT            NOT NULL DEFAULT 0,
    cost              DECIMAL(10, 2) NULL DEFAULT (price * 0.5), -- SHOP-227: 50% of price; SHOP-255: NULL until priced
    is_active         BOOLEAN        NOT NULL DEFAULT TRUE,          -- SHOP-228: FALSE = deactivated (SHOP-230)
    original_price    DECIMAL(10, 2) NULL,                           -- SHOP-271: price before the discount, NULL when none
    discount_rate     DECIMAL(5, 2)  NOT NULL DEFAULT 0,             -- SHOP-271: percent, 0 = no discount
    category_id       INT            NOT NULL, -- this line is for linking products to categories
    FOREIGN KEY (category_id) REFERENCES categories(id) -- we made category_id product's foreign key 
);

CREATE TABLE roles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(200) NOT NULL,
    tax_id        VARCHAR(20)  NOT NULL,
    email         VARCHAR(255) NOT NULL UNIQUE,
    home_address  TEXT         NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role_id       INT          NOT NULL DEFAULT 1,
    FOREIGN KEY (role_id) REFERENCES roles(id)
);

-- SHOP-83: kullanıcıların sepeti


CREATE TABLE orders (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    user_id          INT            NOT NULL,
    total_price      DECIMAL(10, 2) NOT NULL,
    status           VARCHAR(20)    NOT NULL DEFAULT 'processing',
    card_last4       CHAR(4)        NOT NULL,
    delivery_address TEXT           NOT NULL,
    created_at       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    delivered_at     DATETIME, --   added for shop-158 
    email_sent       BOOLEAN        NOT NULL DEFAULT FALSE,  -- SHOP-89: was the invoice PDF e-mailed?
    FOREIGN KEY (user_id) REFERENCES users(id)  -- orders should be connected to user
);

CREATE TABLE order_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT            NOT NULL,
    product_id INT            NOT NULL,
    quantity   INT            NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (order_id)   REFERENCES orders(id),    -- order items should be connected to order
    FOREIGN KEY (product_id) REFERENCES products(id)   -- order items should be connected to product
);

-- SHOP-83: kullanıcıların sepeti
CREATE TABLE cart_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    product_id INT NOT NULL,
    quantity   INT NOT NULL CHECK (quantity > 0),
    UNIQUE (user_id, product_id),
    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE deliveries (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    order_id    INT NOT NULL,
    product_id INT NOT NULL,
    quantity   INT NOT NULL,
    total_price DECIMAL(10, 2) NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    address TEXT NOT NULL,
    FOREIGN KEY (order_id)   REFERENCES orders(id),
    FOREIGN KEY (user_id)    REFERENCES users(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
);
CREATE TABLE reviews (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT NOT NULL,
    product_id     INT NOT NULL,
    rating         TINYINT NULL CHECK (rating BETWEEN 1 AND 5),  -- NULL: a comment without a rating yet
    comment        TEXT NULL,
    comment_status VARCHAR(20) NULL,  -- NULL (yorum yok) | 'pending' | 'approved' | 'rejected'
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, product_id),     -- her müşteri bir ürüne bir kez
    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);
-- SHOP-275 (story SHOP-257): products a customer saved to buy later
CREATE TABLE wishlist_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    product_id INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, product_id),     -- a product is in a wish list at most once
    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

-- SHOP-278 (story SHOP-258): "a product in your wish list is discounted"
CREATE TABLE notifications (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    product_id INT NOT NULL,
    message    VARCHAR(500)   NOT NULL,
    old_price  DECIMAL(10, 2) NOT NULL,
    new_price  DECIMAL(10, 2) NOT NULL,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    email_sent BOOLEAN NOT NULL DEFAULT FALSE,  -- SHOP-279
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE refund_requests(
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_item_id INT NOT NULL,
    user_id INT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    refund_amount DECIMAL(10, 2) NOT NULL,
    status  VARCHAR(20) NOT NULL DEFAULT 'requested' ,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at DATETIME NULL,
    FOREIGN KEY (order_item_id) REFERENCES order_items(id),
    FOREIGN KEY (user_id)       REFERENCES users(id)
);

-- SHOP-293 (story SHOP-262): live chat. A chat belongs to a customer (user_id) or to a guest (guest_session_id).
CREATE TABLE conversations (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    user_id          INT         NULL,
    guest_session_id VARCHAR(64) NULL,
    agent_id         INT         NULL,                       -- SHOP-298: the support agent who claimed it
    status           VARCHAR(20) NOT NULL DEFAULT 'waiting', -- 'waiting' | 'active' | 'closed'
    created_at       DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    claimed_at       DATETIME    NULL,
    closed_at        DATETIME    NULL,
    CHECK ((user_id IS NULL) <> (guest_session_id IS NULL)),  -- exactly one owner
    INDEX (status, created_at),
    INDEX (guest_session_id),
    FOREIGN KEY (user_id)  REFERENCES users(id),
    FOREIGN KEY (agent_id) REFERENCES users(id)
);

CREATE TABLE messages (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT         NOT NULL,
    sender_id       INT         NULL,      -- NULL: written by a guest
    sender_role     VARCHAR(20) NOT NULL,  -- 'customer' | 'agent'
    body            TEXT        NULL,      -- NULL: a file without a text (SHOP-311)
    created_at      DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id)       REFERENCES users(id)
);

-- SHOP-311: files sent in the chat. The file itself is in backend/uploads/chat under stored_name.
CREATE TABLE chat_attachments (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    message_id   INT          NOT NULL UNIQUE,
    file_name    VARCHAR(200) NOT NULL,
    stored_name  VARCHAR(64)  NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes   INT          NOT NULL,
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
);
