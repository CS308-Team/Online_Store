-- SHOP-243: the five store categories, in this order on the home page
INSERT INTO categories
    (name)
VALUES
    ('Vinyl'),
    ('Turntables'),
    ('Cassettes'),
    ('CDs'),
    ('Instruments');


INSERT INTO products
    (name, model, serial_number, description, quantity_in_stock, price, warranty_status, distributor, sold_count, category_id)
    VALUES
    ('Classic Turntable', 'CT-100', 'SN-TT-0001', 'Belt-drive vinyl player with built-in preamp', 5, 249.99, '2 years', 'Harmony Audio', 10, 2),
    ('Bluetooth Turntable', 'BT-200', 'SN-TT-0002', 'Automatic turntable with Bluetooth output', 0, 279.99, '1 year', 'SoundWave Trading', 25, 2),
    ('Kind of Blue', 'LP-KOB', 'SN-VR-0001', 'Miles Davis jazz album on vinyl', 20, 34.99, 'No warranty', 'Groove Records', 95, 1),
    ('The Dark Side of the Moon', 'LP-DSOTM', 'SN-VR-0002', 'Pink Floyd rock album on vinyl', 12, 39.99, 'No warranty', 'Groove Records', 120, 1),
    ('Jazz Classics CD', 'CD-JC', 'SN-CD-0001', 'Best jazz songs on CD', 15, 12.99, 'No warranty', 'Groove Records', 40, 4),
    ('Rumours', 'CS-RUM', 'SN-CS-0001', 'Fleetwood Mac rock album on cassette', 0, 14.99, 'No warranty', 'Groove Records', 30, 3),
    ('Abbey Road', 'CS-ABR', 'SN-CS-0002', 'The Beatles rock album on cassette', 8, 16.99, 'No warranty', 'Groove Records', 55, 3),
    ('Acoustic Guitar', 'AG-40', 'SN-IN-0001', 'Steel-string acoustic guitar, ideal for blues and folk', 6, 129.99, '2 years', 'Harmony Audio', 20, 5);

    
INSERT INTO roles
    (name)
VALUES
    ('Customer'),('Sales Manager'),('Product Manager'),('Support Agent');


INSERT INTO users
    (name, tax_id, email, home_address, password_hash, role_id)
VALUES
    ('Test Customer',        '1111111111', 'customer@example.com', 'Tuzla, Istanbul', '$2b$12$KhGnY6qeGyvbsfyBKiOAR.da0iSxr.2D3ux6fPFdMDy6NUoIyi1gq', 1),
    ('Test Sales Manager',   '2222222222', 'sales@example.com',    'Tuzla, Istanbul', '$2b$12$Los3ryWPXD8EoxQBK8h1Ae2w8fk..NXmHiWt4B5BlP6QwPRlqBzVe', 2),
    ('Test Product Manager', '3333333333', 'product@example.com',  'Tuzla, Istanbul', '$2b$12$N97Q7b3hhKOK72ITA/C4I.2pRa27S2paSwt0Sq751pERlb9dcBPwe', 3),
    ('Test Support Agent',   '4444444444', 'support@example.com',  'Tuzla, Istanbul', '$2b$12$Lr23UGgqn1IxgWhdW44ol.83F6xvMXooqbjIfcOAeiUsEq0Xey0Ku', 4);