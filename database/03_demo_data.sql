-- SHOP-218 / SHOP-250: demo data for the progress demo.
-- Runs after 01_schema.sql and 02_seed.sql (MySQL runs init files in alphabetical order).
-- Built on the five store categories and 8 products from 02_seed.sql (SHOP-243):
--   1 Classic Turntable   249.99  stock 5      5 Jazz Classics CD     12.99  stock 15
--   2 Bluetooth Turntable 279.99  stock 0      6 Rumours (cassette)   14.99  stock 0
--   3 Kind of Blue         34.99  stock 20     7 Abbey Road (cassette) 16.99 stock 8
--   4 Dark Side of the Moon 39.99 stock 12     8 Acoustic Guitar     129.99  stock 6
-- Stock and sold_count in 02_seed.sql already include these past orders, so they are not changed here.


-- Two more customers, so reviews come from different people.
-- Same password as the other test users: Test1234 (same bcrypt hash).
INSERT INTO users
    (id, name, tax_id, email, home_address, password_hash, role_id)
VALUES
    (5, 'Ayse Demir',  '5555555555', 'ayse@example.com',   'Kadikoy, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (6, 'Mehmet Kaya', '6666666666', 'mehmet@example.com', 'Besiktas, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1);


-- Orders in every status.
--   1-3 delivered  -> reviews, invoices, completed deliveries
--   4-5 in-transit -> product manager marks them delivered in the demo
--   6-7 processing -> product manager moves them forward in the demo
INSERT INTO orders
    (id, user_id, total_price, status, card_last4, delivery_address, created_at, delivered_at, email_sent)
VALUES
    (1, 1,  51.98, 'delivered',  '1111', 'Tuzla, Istanbul',    '2026-11-10 14:20:00', '2026-11-13 11:00:00', TRUE),
    (2, 5, 284.98, 'delivered',  '4242', 'Kadikoy, Istanbul',  '2026-11-15 19:05:00', '2026-11-18 16:30:00', TRUE),
    (3, 6, 209.97, 'delivered',  '5555', 'Besiktas, Istanbul', '2026-11-20 09:45:00', '2026-11-24 13:15:00', TRUE),
    (4, 1,  25.98, 'in-transit', '1111', 'Tuzla, Istanbul',    '2026-11-28 21:10:00', NULL, TRUE),
    (5, 5,  39.99, 'in-transit', '4242', 'Kadikoy, Istanbul',  '2026-11-30 10:00:00', NULL, TRUE),
    (6, 1, 249.99, 'processing', '1111', 'Tuzla, Istanbul',    '2026-12-02 17:40:00', NULL, TRUE),
    (7, 6,  86.97, 'processing', '5555', 'Besiktas, Istanbul', '2026-12-03 12:25:00', NULL, TRUE);


INSERT INTO order_items
    (order_id, product_id, quantity, unit_price)
VALUES
    (1, 3, 1,  34.99),
    (1, 7, 1,  16.99),
    (2, 3, 1,  34.99),
    (2, 1, 1, 249.99),
    (3, 4, 2,  39.99),
    (3, 8, 1, 129.99),
    (4, 5, 2,  12.99),
    (5, 4, 1,  39.99),
    (6, 1, 1, 249.99),
    (7, 3, 2,  34.99),
    (7, 7, 1,  16.99);


-- One delivery row per ordered product (SHOP-210). Delivered orders are completed (SHOP-223).
INSERT INTO deliveries
    (order_id, user_id, product_id, quantity, total_price, address, completed)
VALUES
    (1, 1, 3, 1,  34.99, 'Tuzla, Istanbul',    TRUE),
    (1, 1, 7, 1,  16.99, 'Tuzla, Istanbul',    TRUE),
    (2, 5, 3, 1,  34.99, 'Kadikoy, Istanbul',  TRUE),
    (2, 5, 1, 1, 249.99, 'Kadikoy, Istanbul',  TRUE),
    (3, 6, 4, 2,  79.98, 'Besiktas, Istanbul', TRUE),
    (3, 6, 8, 1, 129.99, 'Besiktas, Istanbul', TRUE),
    (4, 1, 5, 2,  25.98, 'Tuzla, Istanbul',    FALSE),
    (5, 5, 4, 1,  39.99, 'Kadikoy, Istanbul',  FALSE),
    (6, 1, 1, 1, 249.99, 'Tuzla, Istanbul',    FALSE),
    (7, 6, 3, 2,  69.98, 'Besiktas, Istanbul', FALSE),
    (7, 6, 7, 1,  16.99, 'Besiktas, Istanbul', FALSE);


-- Reviews only for delivered products. Every comment status appears once or more:
--   approved (visible), pending (product manager approves it in the demo),
--   rejected (never visible), NULL (rating only, no comment).
-- Left on purpose: Test Customer has NOT reviewed Abbey Road (product 7, order 1),
-- so the customer can write a review live in the demo.
INSERT INTO reviews
    (user_id, product_id, rating, comment, comment_status, created_at)
VALUES
    (1, 3, 5, 'A timeless jazz record, the pressing sounds great.', 'approved', '2026-11-14 10:00:00'),
    (5, 3, 4, 'Great album, the sleeve arrived a little bent.',       'pending',  '2026-11-19 20:15:00'),
    (5, 1, 5, NULL,                                                   NULL,       '2026-11-19 20:20:00'),
    (6, 4, 3, 'Buy this, it is the best record ever!!! Visit my shop.', 'rejected', '2026-11-25 08:30:00'),
    (6, 8, 4, 'Nice guitar for beginners, the strings needed tuning.',   'approved', '2026-11-25 08:40:00');
