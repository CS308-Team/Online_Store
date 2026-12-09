-- SHOP-218 / SHOP-250: demo data for the progress demo.
-- Load it by hand AFTER a fresh database (it is not run automatically, see README in this folder):
--   docker compose down -v && docker compose up -d   (wait for 'ready for connections')
--   docker compose exec -T db mysql -ustore -pstore store < database/demo/demo_data.sql
-- The automatic seed (02_seed.sql) stays at 8 products because the product tests count them.
-- Stock and sold_count are the current values; past orders below do not change them.

-- ----------------------------------------------------------------------
-- 27 more products (ids 9-35). Every category has in-stock and out-of-stock products;
-- product 35 is deactivated (hidden from the catalog, still visible in order 8).
INSERT INTO products
    (id, name, model, serial_number, description, quantity_in_stock, price, warranty_status,
     distributor, sold_count, category_id, cost, is_active)
VALUES
    (9, 'Thriller', 'LP-THR', 'SN-VR-0003', 'Michael Jackson pop album on vinyl', 18, 32.99, 'No warranty', 'Groove Records', 140, 1, 16.50, TRUE),
    (10, 'Back in Black', 'LP-BIB', 'SN-VR-0004', 'AC/DC hard rock album on vinyl', 9, 31.99, 'No warranty', 'Groove Records', 88, 1, 16.00, TRUE),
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
