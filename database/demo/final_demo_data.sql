-- DEMO DATA for the FINAL DEMO (CS 308 Final Demo Instructions). One self-contained file:
-- it holds the catalog, customers, orders and reviews of the earlier demo plus the final-demo scenario.
-- Load it on a fresh database (phase_1_demo_data.sql is NOT needed any more):
--   docker compose down -v && docker compose up -d      (wait until the database is ready)
--   docker compose exec -T db mysql -ustore -pstore store < database/demo/final_demo_data.sql
-- Run pytest BEFORE loading the demo data: the tests expect the 8 seed products and an empty chat.
-- The automatic seed (02_seed.sql) stays at 8 products because the product tests count them.
-- Stock and sold_count are the current values; the orders below do not change them.
--
-- ============================ THE PRODUCTS OF THE SCENARIO ============================
--   Product A  Studio Turntable (id 17)   wish list + 20% discount. Nobody has it in a wish list yet.
--   Product B  Kind of Blue (id 3)        bought 45 days ago, delivered  -> the return is refused
--   Product C  Thriller (id 9)            bought 10 days ago, delivered  -> invoice, chat, refund
--   Product D  Ukulele (id 32)            bought 1 day ago, processing   -> the customer cancels it
--   Product E  (not here)                 the product manager adds it live, the sales manager sets its price
--   Product F  Retro Cassette Walkman (36) the product manager removes it live
-- B, C and D are three orders of ONE customer: Demo Customer (user 13). Dates are relative to NOW(),
-- so "more than 30 days" and "less than 30 days" are true on the day you load the file.
--
-- ============================ ACCOUNTS (password Test1234) ============================
--   Customer         demo.customer@example.com  <- CHANGE it to a real inbox (UPDATE below): the discount
--                                                   e-mail and the invoice go to this address
--   Product manager  product@example.com
--   Sales manager    sales@example.com
--   Support agent    support@example.com
--
-- Stock and sold_count in PART 1 are the current values: these orders do not change them
-- (except the approved refund below, which puts 1 Blue Train back in stock).


-- ######################## PART 1: catalog, customers, old orders, reviews ########################
-- ----------------------------------------------------------------------
-- 27 more products (ids 9-35). Every category has in-stock and out-of-stock products;
-- product 35 is deactivated (hidden from the catalog, still visible in order 8).
INSERT INTO products
    (id, name, model, serial_number, description, quantity_in_stock, price, warranty_status,
     distributor, sold_count, category_id, cost, is_active)
VALUES
    (9, 'Thriller', 'LP-THR', 'SN-VR-0003', 'Michael Jackson pop album on vinyl', 18, 32.99, 'No warranty', 'Groove Records', 140, 1, 16.50, TRUE),
    (10, 'Back in Black', 'LP-BIB', 'SN-VR-0004', 'AC/DC hard rock album on vinyl', 1, 31.99, 'No warranty', 'Groove Records', 88, 1, 16.00, TRUE),
    (11, 'Blue Train', 'LP-BTR', 'SN-VR-0005', 'John Coltrane jazz album on vinyl', 7, 36.99, 'No warranty', 'Groove Records', 41, 1, 18.50, TRUE),
    (12, 'Nevermind', 'LP-NVM', 'SN-VR-0006', 'Nirvana grunge album on vinyl', 0, 33.99, 'No warranty', 'Groove Records', 76, 1, 17.00, TRUE),
    (13, 'Random Access Memories', 'LP-RAM', 'SN-VR-0007', 'Daft Punk electronic double album on vinyl', 6, 44.99, 'No warranty', 'Groove Records', 52, 1, 22.50, TRUE),
    (14, 'A Love Supreme', 'LP-ALS', 'SN-VR-0008', 'John Coltrane spiritual jazz album on vinyl', 5, 35.99, 'No warranty', 'Groove Records', 29, 1, 18.00, TRUE),
    (15, 'Purple Rain', 'LP-PRN', 'SN-VR-0009', 'Prince funk and rock album on vinyl', 11, 30.99, 'No warranty', 'Groove Records', 47, 1, 15.50, TRUE),
    (16, 'OK Computer', 'LP-OKC', 'SN-VR-0010', 'Radiohead alternative rock album on vinyl', 10, 34.49, 'No warranty', 'Groove Records', 63, 1, 17.24, TRUE),
    (17, 'Studio Turntable', 'ST-300', 'SN-TT-0003', 'Direct-drive turntable with pitch control for DJs', 4, 399.99, '2 years', 'Harmony Audio', 14, 2, 200.00, TRUE),
    (18, 'Portable Suitcase Turntable', 'PT-50', 'SN-TT-0004', 'Battery-powered turntable with built-in speakers', 12, 89.99, '1 year', 'SoundWave Trading', 33, 2, 45.00, TRUE),
    (19, 'Audiophile Turntable', 'AT-900', 'SN-TT-0005', 'Belt-drive turntable with carbon tonearm and heavy platter', 2, 749.00, '3 years', 'Clear Sound', 6, 2, 520.00, TRUE),
    (20, 'USB Turntable', 'UT-120', 'SN-TT-0006', 'Turntable that records vinyl to a computer over USB', 0, 159.99, '1 year', 'SoundWave Trading', 18, 2, 80.00, TRUE),
    (21, 'Appetite for Destruction', 'CS-AFD', 'SN-CS-0003', 'Guns N'' Roses hard rock album on cassette', 6, 15.99, 'No warranty', 'Groove Records', 22, 3, 8.00, TRUE),
    (22, 'Like a Prayer', 'CS-LAP', 'SN-CS-0004', 'Madonna pop album on cassette', 9, 13.99, 'No warranty', 'Groove Records', 17, 3, 7.00, TRUE),
    (23, 'Blank Cassette Pack', 'CS-BLK5', 'SN-CS-0005', 'Five 90-minute blank cassettes for home recording', 40, 9.99, 'No warranty', 'SoundWave Trading', 60, 3, 3.50, TRUE),
    (24, 'Portable Cassette Player', 'CP-10', 'SN-CS-0006', 'Pocket cassette player with headphone output', 7, 39.99, '1 year', 'SoundWave Trading', 25, 3, 20.00, TRUE),
    (25, 'Bad', 'CD-BAD', 'SN-CD-0002', 'Michael Jackson pop album on CD', 14, 11.99, 'No warranty', 'Groove Records', 36, 4, 6.00, TRUE),
    (26, 'The Joshua Tree', 'CD-TJT', 'SN-CD-0003', 'U2 rock album on CD', 10, 10.99, 'No warranty', 'Groove Records', 28, 4, 5.50, TRUE),
    (27, 'Classical Piano Favorites', 'CD-CPF', 'SN-CD-0004', 'Chopin and Beethoven piano pieces on CD', 20, 9.99, 'No warranty', 'Groove Records', 19, 4, 5.00, TRUE),
    (28, 'Turkish Pop Hits of the 90s', 'CD-TP90', 'SN-CD-0005', 'Compilation of Turkish pop songs on CD', 0, 12.49, 'No warranty', 'Groove Records', 44, 4, 6.24, TRUE),
    (29, 'Back to Black', 'CD-BTB', 'SN-CD-0006', 'Amy Winehouse soul album on CD', 8, 11.49, 'No warranty', 'Groove Records', 39, 4, 5.74, TRUE),
    (30, 'Electric Guitar', 'EG-200', 'SN-IN-0002', 'Solid-body electric guitar with two humbuckers', 3, 349.99, '2 years', 'Harmony Audio', 12, 5, 175.00, TRUE),
    (31, 'Digital Piano', 'DP-88', 'SN-IN-0003', '88-key digital piano with weighted keys', 2, 599.00, '3 years', 'Clear Sound', 7, 5, 410.00, TRUE),
    (32, 'Ukulele', 'UK-21', 'SN-IN-0004', 'Soprano ukulele in mahogany, ideal for beginners', 15, 49.99, '1 year', 'Harmony Audio', 31, 5, 25.00, TRUE),
    (33, 'Cajon Drum', 'CJ-10', 'SN-IN-0005', 'Birch cajon with snare wires', 5, 89.00, '1 year', 'Groove Instruments', 9, 5, 44.50, TRUE),
    (34, 'Bass Guitar', 'BG-4', 'SN-IN-0006', 'Four-string electric bass guitar', 0, 289.99, '2 years', 'Harmony Audio', 5, 5, 145.00, TRUE),
    (35, 'Vintage Belt Turntable', 'OT-90', 'SN-TT-0007', 'Discontinued belt-drive turntable', 3, 199.99, '1 year', 'Harmony Audio', 40, 2, 100.00, FALSE);

-- ----------------------------------------------------------------------
-- 8 more customers. Password for all: Test1234
INSERT INTO users
    (id, name, tax_id, email, home_address, password_hash, role_id)
VALUES
    (5, 'Ayse Demir', '5555555555', 'ayse@example.com', 'Kadikoy, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (6, 'Mehmet Kaya', '6666666666', 'mehmet@example.com', 'Besiktas, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (7, 'Elif Sahin', '7777777777', 'elif@example.com', 'Cankaya, Ankara', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (8, 'Can Ozturk', '8888888888', 'can@example.com', 'Konak, Izmir', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (9, 'Deniz Yildiz', '9999999999', 'deniz@example.com', 'Nilufer, Bursa', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (10, 'Burak Celik', '1010101010', 'burak@example.com', 'Muratpasa, Antalya', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (11, 'Selin Aydin', '1212121212', 'selin@example.com', 'Sisli, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    (12, 'Emre Koc', '1313131313', 'emre@example.com', 'Tepebasi, Eskisehir', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1);

-- ----------------------------------------------------------------------
-- 24 orders: 14 delivered, 4 in-transit, 6 processing, from October to December.
INSERT INTO orders
    (id, user_id, total_price, status, card_last4, delivery_address, created_at, delivered_at, email_sent)
VALUES
    (1, 1, 51.98, 'delivered', '1111', 'Tuzla, Istanbul', '2026-11-10 14:20:00', '2026-11-13 14:20:00', TRUE),
    (2, 5, 284.98, 'delivered', '4242', 'Kadikoy, Istanbul', '2026-11-15 19:05:00', '2026-11-18 19:05:00', TRUE),
    (3, 6, 209.97, 'delivered', '5555', 'Besiktas, Istanbul', '2026-11-20 09:45:00', '2026-11-23 09:45:00', TRUE),
    (4, 1, 25.98, 'in-transit', '1111', 'Tuzla, Istanbul', '2026-11-28 21:10:00', NULL, TRUE),
    (5, 5, 39.99, 'in-transit', '4242', 'Kadikoy, Istanbul', '2026-11-30 10:00:00', NULL, TRUE),
    (6, 1, 249.99, 'processing', '1111', 'Tuzla, Istanbul', '2026-12-02 17:40:00', NULL, TRUE),
    (7, 6, 86.97, 'processing', '5555', 'Besiktas, Istanbul', '2026-12-03 12:25:00', NULL, TRUE),
    (8, 7, 232.98, 'delivered', '3782', 'Cankaya, Ankara', '2026-10-12 11:30:00', '2026-10-15 11:30:00', TRUE),
    (9, 8, 86.46, 'delivered', '6011', 'Konak, Izmir', '2026-10-18 16:45:00', '2026-10-21 16:45:00', TRUE),
    (10, 9, 349.99, 'delivered', '1881', 'Nilufer, Bursa', '2026-10-25 20:10:00', '2026-10-28 20:10:00', TRUE),
    (11, 10, 134.98, 'delivered', '9424', 'Muratpasa, Antalya', '2026-10-29 09:15:00', '2026-11-01 09:15:00', TRUE),
    (12, 11, 56.47, 'delivered', '7310', 'Sisli, Istanbul', '2026-11-03 13:00:00', '2026-11-06 13:00:00', TRUE),
    (13, 12, 69.97, 'delivered', '2846', 'Tepebasi, Eskisehir', '2026-11-06 18:20:00', '2026-11-09 18:20:00', TRUE),
    (14, 7, 72.98, 'delivered', '3782', 'Cankaya, Ankara', '2026-11-08 10:40:00', '2026-11-11 10:40:00', TRUE),
    (15, 8, 399.99, 'delivered', '6011', 'Konak, Izmir', '2026-11-12 22:05:00', '2026-11-15 22:05:00', TRUE),
    (16, 9, 55.98, 'delivered', '1881', 'Nilufer, Bursa', '2026-11-17 15:30:00', '2026-11-20 15:30:00', TRUE),
    (17, 10, 72.97, 'delivered', '9424', 'Muratpasa, Antalya', '2026-11-22 12:00:00', '2026-11-25 12:00:00', TRUE),
    (18, 11, 749.00, 'delivered', '7310', 'Sisli, Istanbul', '2026-11-25 19:50:00', '2026-11-28 19:50:00', TRUE),
    (19, 12, 102.99, 'in-transit', '2846', 'Tepebasi, Eskisehir', '2026-11-27 08:35:00', NULL, TRUE),
    (20, 7, 79.48, 'in-transit', '3782', 'Cankaya, Ankara', '2026-12-01 14:15:00', NULL, TRUE),
    (21, 8, 599.00, 'processing', '6011', 'Konak, Izmir', '2026-12-04 17:55:00', NULL, TRUE),
    (22, 9, 95.95, 'processing', '1881', 'Nilufer, Bursa', '2026-12-06 11:20:00', NULL, TRUE),
    (23, 10, 436.98, 'processing', '9424', 'Muratpasa, Antalya', '2026-12-08 20:40:00', NULL, TRUE),
    (24, 11, 33.47, 'processing', '7310', 'Sisli, Istanbul', '2026-12-09 09:05:00', NULL, TRUE);

INSERT INTO order_items
    (order_id, product_id, quantity, unit_price)
VALUES
    (1, 3, 1, 34.99),
    (1, 7, 1, 16.99),
    (2, 3, 1, 34.99),
    (2, 1, 1, 249.99),
    (3, 4, 2, 39.99),
    (3, 8, 1, 129.99),
    (4, 5, 2, 12.99),
    (5, 4, 1, 39.99),
    (6, 1, 1, 249.99),
    (7, 3, 2, 34.99),
    (7, 7, 1, 16.99),
    (8, 35, 1, 199.99),
    (8, 9, 1, 32.99),
    (9, 10, 1, 31.99),
    (9, 16, 1, 34.49),
    (9, 23, 2, 9.99),
    (10, 30, 1, 349.99),
    (11, 18, 1, 89.99),
    (11, 13, 1, 44.99),
    (12, 9, 1, 32.99),
    (12, 25, 1, 11.99),
    (12, 29, 1, 11.49),
    (13, 32, 1, 49.99),
    (13, 27, 2, 9.99),
    (14, 11, 1, 36.99),
    (14, 14, 1, 35.99),
    (15, 17, 1, 399.99),
    (16, 21, 1, 15.99),
    (16, 24, 1, 39.99),
    (17, 15, 2, 30.99),
    (17, 26, 1, 10.99),
    (18, 19, 1, 749.00),
    (19, 33, 1, 89.00),
    (19, 22, 1, 13.99),
    (20, 13, 1, 44.99),
    (20, 16, 1, 34.49),
    (21, 31, 1, 599.00),
    (22, 9, 2, 32.99),
    (22, 23, 3, 9.99),
    (23, 17, 1, 399.99),
    (23, 11, 1, 36.99),
    (24, 29, 1, 11.49),
    (24, 25, 1, 11.99),
    (24, 27, 1, 9.99);

-- One delivery row per ordered product (SHOP-210); delivered orders are completed (SHOP-223).
INSERT INTO deliveries
    (order_id, user_id, product_id, quantity, total_price, address, completed)
VALUES
    (1, 1, 3, 1, 34.99, 'Tuzla, Istanbul', TRUE),
    (1, 1, 7, 1, 16.99, 'Tuzla, Istanbul', TRUE),
    (2, 5, 3, 1, 34.99, 'Kadikoy, Istanbul', TRUE),
    (2, 5, 1, 1, 249.99, 'Kadikoy, Istanbul', TRUE),
    (3, 6, 4, 2, 79.98, 'Besiktas, Istanbul', TRUE),
    (3, 6, 8, 1, 129.99, 'Besiktas, Istanbul', TRUE),
    (4, 1, 5, 2, 25.98, 'Tuzla, Istanbul', FALSE),
    (5, 5, 4, 1, 39.99, 'Kadikoy, Istanbul', FALSE),
    (6, 1, 1, 1, 249.99, 'Tuzla, Istanbul', FALSE),
    (7, 6, 3, 2, 69.98, 'Besiktas, Istanbul', FALSE),
    (7, 6, 7, 1, 16.99, 'Besiktas, Istanbul', FALSE),
    (8, 7, 35, 1, 199.99, 'Cankaya, Ankara', TRUE),
    (8, 7, 9, 1, 32.99, 'Cankaya, Ankara', TRUE),
    (9, 8, 10, 1, 31.99, 'Konak, Izmir', TRUE),
    (9, 8, 16, 1, 34.49, 'Konak, Izmir', TRUE),
    (9, 8, 23, 2, 19.98, 'Konak, Izmir', TRUE),
    (10, 9, 30, 1, 349.99, 'Nilufer, Bursa', TRUE),
    (11, 10, 18, 1, 89.99, 'Muratpasa, Antalya', TRUE),
    (11, 10, 13, 1, 44.99, 'Muratpasa, Antalya', TRUE),
    (12, 11, 9, 1, 32.99, 'Sisli, Istanbul', TRUE),
    (12, 11, 25, 1, 11.99, 'Sisli, Istanbul', TRUE),
    (12, 11, 29, 1, 11.49, 'Sisli, Istanbul', TRUE),
    (13, 12, 32, 1, 49.99, 'Tepebasi, Eskisehir', TRUE),
    (13, 12, 27, 2, 19.98, 'Tepebasi, Eskisehir', TRUE),
    (14, 7, 11, 1, 36.99, 'Cankaya, Ankara', TRUE),
    (14, 7, 14, 1, 35.99, 'Cankaya, Ankara', TRUE),
    (15, 8, 17, 1, 399.99, 'Konak, Izmir', TRUE),
    (16, 9, 21, 1, 15.99, 'Nilufer, Bursa', TRUE),
    (16, 9, 24, 1, 39.99, 'Nilufer, Bursa', TRUE),
    (17, 10, 15, 2, 61.98, 'Muratpasa, Antalya', TRUE),
    (17, 10, 26, 1, 10.99, 'Muratpasa, Antalya', TRUE),
    (18, 11, 19, 1, 749.00, 'Sisli, Istanbul', TRUE),
    (19, 12, 33, 1, 89.00, 'Tepebasi, Eskisehir', FALSE),
    (19, 12, 22, 1, 13.99, 'Tepebasi, Eskisehir', FALSE),
    (20, 7, 13, 1, 44.99, 'Cankaya, Ankara', FALSE),
    (20, 7, 16, 1, 34.49, 'Cankaya, Ankara', FALSE),
    (21, 8, 31, 1, 599.00, 'Konak, Izmir', FALSE),
    (22, 9, 9, 2, 65.98, 'Nilufer, Bursa', FALSE),
    (22, 9, 23, 3, 29.97, 'Nilufer, Bursa', FALSE),
    (23, 10, 17, 1, 399.99, 'Muratpasa, Antalya', FALSE),
    (23, 10, 11, 1, 36.99, 'Muratpasa, Antalya', FALSE),
    (24, 11, 29, 1, 11.49, 'Sisli, Istanbul', FALSE),
    (24, 11, 25, 1, 11.99, 'Sisli, Istanbul', FALSE),
    (24, 11, 27, 1, 9.99, 'Sisli, Istanbul', FALSE);

-- ----------------------------------------------------------------------
-- 26 reviews, only for delivered products: 14 approved, 5 pending, 2 rejected, 5 rating only.
-- Left on purpose: customer@example.com has not reviewed Abbey Road (product 7, order 1).
INSERT INTO reviews
    (user_id, product_id, rating, comment, comment_status, created_at)
VALUES
    (1, 3, 5, 'A timeless jazz record, the pressing sounds great.', 'approved', '2026-11-14 10:00:00'),
    (5, 3, 4, 'Great album, the sleeve arrived a little bent.', 'pending', '2026-11-19 20:15:00'),
    (5, 1, 5, NULL, NULL, '2026-11-19 20:20:00'),
    (6, 4, 3, 'Buy this, it is the best record ever!!! Visit my shop.', 'rejected', '2026-11-25 08:30:00'),
    (6, 8, 4, 'Nice guitar for beginners, the strings needed tuning.', 'approved', '2026-11-25 08:40:00'),
    (7, 35, 4, 'Worked well for years, sad to see it discontinued.', 'approved', '2026-10-16 09:00:00'),
    (7, 9, 5, 'Clean pressing and a great gatefold sleeve.', 'approved', '2026-10-16 09:05:00'),
    (8, 10, 5, 'Loud and proud, exactly what I wanted.', 'approved', '2026-10-22 18:00:00'),
    (8, 16, 4, NULL, NULL, '2026-10-22 18:05:00'),
    (8, 23, 3, 'Fine for recording, one tape squeaked a little.', 'pending', '2026-10-22 18:10:00'),
    (9, 30, 5, 'Plays beautifully out of the box.', 'approved', '2026-10-29 21:00:00'),
    (10, 18, 4, 'Fun for parties, the speakers are a bit quiet.', 'approved', '2026-11-02 12:00:00'),
    (10, 13, 5, NULL, NULL, '2026-11-02 12:05:00'),
    (11, 9, 4, 'Arrived quickly and well packed.', 'approved', '2026-11-07 15:30:00'),
    (11, 25, 2, 'The case was cracked when it arrived.', 'pending', '2026-11-07 15:35:00'),
    (11, 29, 5, 'One of my favorite albums, great sound.', 'approved', '2026-11-07 15:40:00'),
    (12, 32, 5, 'Perfect first instrument, stays in tune.', 'approved', '2026-11-10 19:00:00'),
    (12, 27, 3, NULL, NULL, '2026-11-10 19:05:00'),
    (7, 11, 5, 'A must-have for any jazz collection.', 'approved', '2026-11-12 10:10:00'),
    (7, 14, 4, 'Beautiful record, a little surface noise.', 'pending', '2026-11-12 10:15:00'),
    (8, 17, 5, 'Solid build and very stable pitch.', 'approved', '2026-11-16 21:30:00'),
    (9, 21, 4, NULL, NULL, '2026-11-21 17:00:00'),
    (9, 24, 1, 'Stopped working after a week, terrible!!! Do not buy from here.', 'rejected', '2026-11-21 17:10:00'),
    (10, 15, 5, 'Classic album, both copies were perfect.', 'approved', '2026-11-26 13:20:00'),
    (10, 26, 4, 'Good CD, the booklet is a nice touch.', 'pending', '2026-11-26 13:25:00'),
    (11, 19, 5, 'Expensive but worth every lira, amazing detail.', 'approved', '2026-11-29 22:00:00');

-- ######################## PART 2: the final-demo scenario ########################
-- ----------------------------------------------------------------------
-- The demo customer (step 1.2 explains ID, name, tax ID, e-mail, home address).
INSERT INTO users
    (id, name, tax_id, email, home_address, password_hash, role_id)
VALUES
    (13, 'Demo Customer', '1414141414', 'demo.customer@example.com', 'Moda Cad. 12, Kadikoy, Istanbul',
     '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1);

-- Put YOUR inbox here before the demo (remove the two dashes and change the address):
-- UPDATE users SET email = 'your.real.address@gmail.com' WHERE id = 13;

-- Product F: removed by the product manager in step 5.4.
INSERT INTO products
    (id, name, model, serial_number, description, quantity_in_stock, price, warranty_status,
     distributor, sold_count, category_id, cost, is_active)
VALUES
    (36, 'Retro Cassette Walkman', 'CW-80', 'SN-CS-0099', 'Portable cassette player with auto-reverse',
     5, 59.99, '1 year', 'SoundWave Trading', 0, 3, 30.00, TRUE);

-- More catalog so the shop looks full (ids 37-58): every category has in-stock, low-stock and out-of-stock items.
INSERT INTO products
    (id, name, model, serial_number, description, quantity_in_stock, price, warranty_status,
     distributor, sold_count, category_id, cost, is_active)
VALUES
    (37, 'Rumours', 'LP-RMR', 'SN-VR-0011', 'Fleetwood Mac classic on 180g vinyl', 14, 36.99, 'No warranty', 'Groove Records', 52, 1, 18.50, TRUE),
    (38, 'Hotel California', 'LP-HCA', 'SN-VR-0012', 'Eagles soft rock album on vinyl', 9, 33.99, 'No warranty', 'Groove Records', 41, 1, 17.00, TRUE),
    (39, 'The Wall', 'LP-TWL', 'SN-VR-0013', 'Pink Floyd double LP on vinyl', 6, 44.99, 'No warranty', 'Groove Records', 33, 1, 22.50, TRUE),
    (40, 'Bridge Over Troubled Water', 'LP-BOT', 'SN-VR-0014', 'Simon and Garfunkel folk album on vinyl', 11, 29.99, 'No warranty', 'Groove Records', 27, 1, 15.00, TRUE),
    (41, 'Entry Level Turntable', 'ET-60', 'SN-TT-0008', 'Belt-drive turntable for beginners, built-in preamp', 12, 119.99, '2 years', 'Clear Sound', 34, 2, 60.00, TRUE),
    (42, 'Direct Drive DJ Turntable', 'DD-1200', 'SN-TT-0009', 'Direct-drive turntable with pitch control for DJs', 4, 449.99, '3 years', 'Clear Sound', 12, 2, 260.00, TRUE),
    (43, 'Record Cleaning Kit', 'RC-KIT', 'SN-TT-0010', 'Carbon brush, cleaning fluid and microfiber cloth', 25, 19.99, '6 months', 'Clear Sound', 70, 2, 8.00, TRUE),
    (44, 'Moving Magnet Cartridge', 'MM-5', 'SN-TT-0011', 'Replacement cartridge with elliptical stylus', 15, 59.99, '1 year', 'Clear Sound', 21, 2, 30.00, TRUE),
    (45, 'Greatest Hits (Queen)', 'CS-QGH', 'SN-CS-0007', 'Queen greatest hits on cassette', 10, 15.99, 'No warranty', 'SoundWave Trading', 18, 3, 8.00, TRUE),
    (46, 'Born in the USA', 'CS-BUS', 'SN-CS-0008', 'Bruce Springsteen rock album on cassette', 7, 14.99, 'No warranty', 'SoundWave Trading', 15, 3, 7.50, TRUE),
    (47, 'Cassette Head Cleaner', 'CS-CLN', 'SN-CS-0009', 'Cleaning cassette for tape decks', 30, 6.99, 'No warranty', 'SoundWave Trading', 44, 3, 2.50, TRUE),
    (48, 'Boombox Radio Cassette', 'BB-300', 'SN-CS-0010', 'Portable boombox with AM/FM radio and cassette deck', 3, 89.99, '1 year', 'SoundWave Trading', 9, 3, 45.00, TRUE),
    (49, 'Currents', 'CD-CUR', 'SN-CD-0007', 'Tame Impala psychedelic pop album on CD', 16, 13.99, 'No warranty', 'Groove Records', 24, 4, 7.00, TRUE),
    (50, 'In Rainbows', 'CD-INR', 'SN-CD-0008', 'Radiohead alternative rock album on CD', 12, 12.99, 'No warranty', 'Groove Records', 29, 4, 6.50, TRUE),
    (51, 'Baris Manco Greatest Hits', 'CD-BM', 'SN-CD-0009', 'Anatolian rock classics on CD', 22, 10.99, 'No warranty', 'Groove Records', 61, 4, 5.50, TRUE),
    (52, 'The Four Seasons', 'CD-VIV', 'SN-CD-0010', 'Vivaldi violin concertos on CD', 17, 11.99, 'No warranty', 'Groove Records', 16, 4, 6.00, TRUE),
    (53, 'Classical Guitar', 'CG-100', 'SN-IN-0007', 'Nylon-string classical guitar with spruce top', 8, 99.99, '2 years', 'Maestro Music', 22, 5, 50.00, TRUE),
    (54, 'Electronic Drum Kit', 'ED-5', 'SN-IN-0008', '5-piece electronic drum kit with mesh pads', 2, 549.99, '2 years', 'Maestro Music', 7, 5, 300.00, TRUE),
    (55, 'Harmonica Set', 'HM-10', 'SN-IN-0009', 'Set of 3 diatonic harmonicas in a case', 25, 24.99, '1 year', 'Maestro Music', 38, 5, 10.00, TRUE),
    (56, 'Violin 4/4', 'VL-44', 'SN-IN-0010', 'Full-size violin with bow and case', 5, 189.99, '2 years', 'Maestro Music', 11, 5, 100.00, TRUE),
    (57, 'Guitar Tuner Clip', 'GT-1', 'SN-IN-0011', 'Clip-on chromatic tuner', 40, 9.99, '1 year', 'Maestro Music', 85, 5, 4.00, TRUE),
    (58, 'Tambourine', 'TB-8', 'SN-IN-0012', 'Wooden tambourine with steel jingles', 0, 14.99, 'No warranty', 'Maestro Music', 19, 5, 6.00, TRUE);

-- ----------------------------------------------------------------------
-- SHOP-349: three products are already on discount, so the shop shows old and new prices from the start.
-- None of them is a scenario product (A-F) or in a wish list. The orders above and below keep the price paid.
UPDATE products SET original_price = 44.99, discount_rate = 25, price = 33.74 WHERE id = 39;   -- The Wall
UPDATE products SET original_price = 19.99, discount_rate = 15, price = 16.99 WHERE id = 43;   -- Record Cleaning Kit
UPDATE products SET original_price = 99.99, discount_rate = 10, price = 89.99 WHERE id = 53;   -- Classical Guitar

-- ----------------------------------------------------------------------
-- Orders
--   101 Demo Customer  Product B  delivered, 45 days ago
--   102 Demo Customer  Product C  delivered, 10 days ago
--   103 Demo Customer  Product D  processing, 1 day ago
--   104 Mehmet         delivered 8 days ago: one pending and one rejected refund (history of another customer)
--   105 Ayse           delivered 14 days ago: an approved refund
--   106 Deniz, 107 Burak  cancelled
--   108 Selin          delivered 25 days ago, sold below cost: a loss day in the revenue chart
INSERT INTO orders
    (id, user_id, total_price, status, card_last4, delivery_address, created_at, delivered_at, email_sent)
VALUES
    (101, 13,  34.99, 'delivered',  '4242', 'Moda Cad. 12, Kadikoy, Istanbul', NOW() - INTERVAL 45 DAY, NOW() - INTERVAL 42 DAY, TRUE),
    (102, 13,  32.99, 'delivered',  '4242', 'Moda Cad. 12, Kadikoy, Istanbul', NOW() - INTERVAL 10 DAY, NOW() - INTERVAL 7 DAY,  TRUE),
    (103, 13,  49.99, 'processing', '4242', 'Moda Cad. 12, Kadikoy, Istanbul', NOW() - INTERVAL 1 DAY,  NULL,                    TRUE),
    (104, 6,   79.98, 'delivered',  '5555', 'Besiktas, Istanbul',              NOW() - INTERVAL 8 DAY,  NOW() - INTERVAL 5 DAY,  TRUE),
    (105, 5,   29.99, 'delivered',  '4242', 'Kadikoy, Istanbul',               NOW() - INTERVAL 14 DAY, NOW() - INTERVAL 11 DAY, TRUE),
    (106, 9,  349.99, 'cancelled',  '1881', 'Nilufer, Bursa',                  NOW() - INTERVAL 6 DAY,  NULL,                    TRUE),
    (107, 10,  19.98, 'cancelled',  '9424', 'Muratpasa, Antalya',              NOW() - INTERVAL 3 DAY,  NULL,                    TRUE),
    (108, 11, 499.00, 'delivered',  '7310', 'Sisli, Istanbul',                 NOW() - INTERVAL 25 DAY, NOW() - INTERVAL 22 DAY, TRUE);

-- Order 105: Blue Train was bought for 29.99 during a campaign (36.99 now): a refund pays back 29.99.
-- Order 108: the Audiophile Turntable was sold for 499.00 during a campaign; the profit uses products.cost.
INSERT INTO order_items
    (order_id, product_id, quantity, unit_price)
VALUES
    (101, 3,  1, 34.99),    -- Product B: Kind of Blue
    (102, 9,  1, 32.99),    -- Product C: Thriller
    (103, 32, 1, 49.99),    -- Product D: Ukulele
    (104, 13, 1, 44.99),    -- Random Access Memories
    (104, 3,  1, 34.99),    -- Kind of Blue
    (105, 11, 1, 29.99),    -- Blue Train, bought on discount
    (106, 30, 1, 349.99),   -- Electric Guitar
    (107, 23, 2, 9.99),     -- Blank Cassette Pack
    (108, 19, 1, 499.00);   -- Audiophile Turntable

-- One delivery row per item: completed for delivered and cancelled orders, open for processing ones.
INSERT INTO deliveries
    (order_id, user_id, product_id, quantity, total_price, address, completed)
SELECT oi.order_id, o.user_id, oi.product_id, oi.quantity, oi.unit_price * oi.quantity,
       o.delivery_address, (o.status <> 'processing')
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
WHERE o.id BETWEEN 101 AND 108;

-- ----------------------------------------------------------------------
-- Refund history of OTHER customers. The demo customer has none: step 4 creates the request for Product C live.
INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount, status, created_at, decided_at)
SELECT oi.id, 6, 1, 44.99, 'requested', NOW() - INTERVAL 1 DAY, NULL
FROM order_items oi WHERE oi.order_id = 104 AND oi.product_id = 13;

INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount, status, created_at, decided_at)
SELECT oi.id, 6, 1, 34.99, 'rejected', NOW() - INTERVAL 5 DAY, NOW() - INTERVAL 4 DAY
FROM order_items oi WHERE oi.order_id = 104 AND oi.product_id = 3;

INSERT INTO refund_requests (order_item_id, user_id, quantity, refund_amount, status, created_at, decided_at)
SELECT oi.id, 5, 1, 29.99, 'approved', NOW() - INTERVAL 9 DAY, NOW() - INTERVAL 7 DAY
FROM order_items oi WHERE oi.order_id = 105 AND oi.product_id = 11;

-- The approved refund already put its Blue Train back in stock.
UPDATE products SET quantity_in_stock = quantity_in_stock + 1 WHERE id = 11;

-- ----------------------------------------------------------------------
-- Wish lists. Product A (17) is in NOBODY's wish list: the customer adds it live (step 1.3), so the 20% discount
-- in step 6.3 notifies exactly one customer. The support agent (step 3.3) sees these two items plus Product A.
INSERT INTO wishlist_items (user_id, product_id, created_at)
VALUES
    (13, 30, NOW() - INTERVAL 5 DAY),   -- Electric Guitar
    (13, 31, NOW() - INTERVAL 4 DAY),   -- Digital Piano
    (5,  30, NOW() - INTERVAL 9 DAY),
    (6,  31, NOW() - INTERVAL 3 DAY),
    (7,  13, NOW() - INTERVAL 2 DAY);

-- ----------------------------------------------------------------------
-- Live chat (support agent: user 4). Step 3.1 shows the unclaimed chats: two are waiting and the demo customer's
-- new chat (step 2) joins them. One old chat is closed.
INSERT INTO conversations (user_id, guest_session_id, agent_id, status, created_at)
VALUES (5, NULL, NULL, 'waiting', NOW() - INTERVAL 12 MINUTE);
SET @waiting_customer = LAST_INSERT_ID();
INSERT INTO messages (conversation_id, sender_id, sender_role, body, created_at)
VALUES (@waiting_customer, 5, 'customer', 'Hello, how long does a delivery to Istanbul take?', NOW() - INTERVAL 12 MINUTE);

INSERT INTO conversations (user_id, guest_session_id, agent_id, status, created_at)
VALUES (NULL, 'demo-guest-0001', NULL, 'waiting', NOW() - INTERVAL 7 MINUTE);
SET @waiting_guest = LAST_INSERT_ID();
INSERT INTO messages (conversation_id, sender_id, sender_role, body, created_at)
VALUES (@waiting_guest, NULL, 'customer', 'Hi, do you ship turntables outside Turkey?', NOW() - INTERVAL 7 MINUTE);

INSERT INTO conversations (user_id, guest_session_id, agent_id, status, created_at, claimed_at, closed_at)
VALUES (6, NULL, 4, 'closed', NOW() - INTERVAL 3 DAY, NOW() - INTERVAL 3 DAY + INTERVAL 1 MINUTE, NOW() - INTERVAL 3 DAY + INTERVAL 9 MINUTE);
SET @closed_chat = LAST_INSERT_ID();
INSERT INTO messages (conversation_id, sender_id, sender_role, body, created_at)
VALUES
    (@closed_chat, 6, 'customer', 'My Kind of Blue record has a scratch on side B.', NOW() - INTERVAL 3 DAY),
    (@closed_chat, 4, 'agent', 'I am sorry to hear that. You can request a refund from your order history within 30 days.', NOW() - INTERVAL 3 DAY + INTERVAL 2 MINUTE),
    (@closed_chat, 6, 'customer', 'Thank you, I will do that now.', NOW() - INTERVAL 3 DAY + INTERVAL 4 MINUTE);

-- ----------------------------------------------------------------------
-- Order history for the revenue / profit chart (step 6.5) and the invoice list (step 6.4):
-- 12 delivered orders spread over the last 10 weeks (orders 109-120).
INSERT INTO orders
    (id, user_id, total_price, status, card_last4, delivery_address, created_at, delivered_at, email_sent)
VALUES
    (109, 5,  156.98, 'delivered', '4242', 'Kadikoy, Istanbul',  NOW() - INTERVAL 70 DAY, NOW() - INTERVAL 67 DAY, TRUE),
    (110, 6,   74.97, 'delivered', '5555', 'Besiktas, Istanbul', NOW() - INTERVAL 62 DAY, NOW() - INTERVAL 59 DAY, TRUE),
    (111, 7,  449.99, 'delivered', '3782', 'Cankaya, Ankara',    NOW() - INTERVAL 55 DAY, NOW() - INTERVAL 52 DAY, TRUE),
    (112, 8,   37.97, 'delivered', '6011', 'Konak, Izmir',       NOW() - INTERVAL 48 DAY, NOW() - INTERVAL 45 DAY, TRUE),
    (113, 9,  119.97, 'delivered', '1881', 'Nilufer, Bursa',     NOW() - INTERVAL 41 DAY, NOW() - INTERVAL 38 DAY, TRUE),
    (114, 10,  79.98, 'delivered', '9424', 'Muratpasa, Antalya', NOW() - INTERVAL 36 DAY, NOW() - INTERVAL 33 DAY, TRUE),
    (115, 11, 121.97, 'delivered', '7310', 'Sisli, Istanbul',    NOW() - INTERVAL 33 DAY, NOW() - INTERVAL 30 DAY, TRUE),
    (116, 12, 549.99, 'delivered', '2846', 'Tepebasi, Eskisehir', NOW() - INTERVAL 28 DAY, NOW() - INTERVAL 25 DAY, TRUE),
    (117, 5,   74.98, 'delivered', '4242', 'Kadikoy, Istanbul',  NOW() - INTERVAL 21 DAY, NOW() - INTERVAL 18 DAY, TRUE),
    (118, 6,  189.99, 'delivered', '5555', 'Besiktas, Istanbul', NOW() - INTERVAL 17 DAY, NOW() - INTERVAL 14 DAY, TRUE),
    (119, 7,   64.97, 'delivered', '3782', 'Cankaya, Ankara',    NOW() - INTERVAL 12 DAY, NOW() - INTERVAL 9 DAY,  TRUE),
    (120, 8,   33.97, 'delivered', '6011', 'Konak, Izmir',       NOW() - INTERVAL 5 DAY,  NOW() - INTERVAL 2 DAY,  TRUE);

INSERT INTO order_items
    (order_id, product_id, quantity, unit_price)
VALUES
    (109, 37, 1, 36.99), (109, 41, 1, 119.99),
    (110, 38, 2, 33.99), (110, 47, 1, 6.99),
    (111, 42, 1, 449.99),
    (112, 49, 1, 13.99), (112, 50, 1, 12.99), (112, 51, 1, 10.99),
    (113, 53, 1, 99.99), (113, 57, 2, 9.99),
    (114, 44, 1, 59.99), (114, 43, 1, 19.99),
    (115, 48, 1, 89.99), (115, 45, 2, 15.99),
    (116, 54, 1, 549.99),
    (117, 39, 1, 44.99), (117, 40, 1, 29.99),
    (118, 56, 1, 189.99),
    (119, 55, 2, 24.99), (119, 46, 1, 14.99),
    (120, 52, 1, 11.99), (120, 51, 2, 10.99);

INSERT INTO deliveries
    (order_id, user_id, product_id, quantity, total_price, address, completed)
SELECT oi.order_id, o.user_id, oi.product_id, oi.quantity, oi.unit_price * oi.quantity, o.delivery_address, TRUE
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
WHERE o.id BETWEEN 109 AND 120;

-- Reviews on the new products (delivered products only): 6 approved, 1 pending, 1 rating only.
INSERT INTO reviews
    (user_id, product_id, rating, comment, comment_status, created_at)
VALUES
    (5, 37, 5, 'Warm sound and a very clean pressing.', 'approved', NOW() - INTERVAL 60 DAY),
    (6, 38, 4, 'Great album, shipping was quick.', 'approved', NOW() - INTERVAL 55 DAY),
    (7, 42, 5, 'Solid build, perfect for mixing.', 'approved', NOW() - INTERVAL 48 DAY),
    (8, 49, 4, 'Good quality disc and nice booklet.', 'approved', NOW() - INTERVAL 40 DAY),
    (9, 53, 5, 'Beautiful tone for the price.', 'pending', NOW() - INTERVAL 34 DAY),
    (10, 44, 4, 'Noticeably better than the stock cartridge.', 'approved', NOW() - INTERVAL 30 DAY),
    (11, 48, 3, 'Works fine, the radio reception is average.', 'approved', NOW() - INTERVAL 26 DAY),
    (12, 54, 5, NULL, NULL, NOW() - INTERVAL 22 DAY);
