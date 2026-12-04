PRAGMA foreign_keys = ON;

-- Customers, Orders, and OrderItems start empty (0 rows) so every customer
-- and order is added fresh and all analytics begin at zero.

-- 4 Pure Veg North Indian Restaurants
INSERT INTO Restaurants (name, address, rating) VALUES
('Tandoor & Saffron (Pure Veg)', 'Block B, Connaught Place, New Delhi', 4.8),
('Pind Da Dhaba (Pure Veg)', 'SCO 42, Sector 17, Chandigarh', 4.7),
('Awadhi Veg Dastarkhwan', '18 Mahatma Gandhi Marg, Hazratganj, Lucknow', 4.9),
('Haveli Veg Kitchen', '24 Ajmer Road, Civil Lines, Jaipur', 4.5);

-- 17 Pure Veg North Indian MenuItems (prices in INR; 1 unavailable item for filtering)
-- Restaurant 1: Tandoor & Saffron (Pure Veg)
INSERT INTO MenuItems (restaurant_id, item_name, price, is_available) VALUES
(1, 'Paneer Butter Masala', 310.00, 1),
(1, 'Dal Makhani', 260.00, 1),
(1, 'Garlic Naan', 75.00, 1),
(1, 'Tandoori Paneer Tikka', 295.00, 1),
(1, 'Kesar Badam Kulfi', 110.00, 0);

-- Restaurant 2: Pind Da Dhaba (Pure Veg)
INSERT INTO MenuItems (restaurant_id, item_name, price, is_available) VALUES
(2, 'Amritsari Kulcha & Chole', 210.00, 1),
(2, 'Sarson Da Saag & Makki Roti', 240.00, 1),
(2, 'Chole Bhature', 220.00, 1),
(2, 'Patiala Sweet Lassi', 95.00, 1);

-- Restaurant 3: Awadhi Veg Dastarkhwan
INSERT INTO MenuItems (restaurant_id, item_name, price, is_available) VALUES
(3, 'Awadhi Subz Dum Biryani', 320.00, 1),
(3, 'Veg Galouti Kebab & Paratha', 280.00, 1),
(3, 'Malai Kofta Curry', 300.00, 1),
(3, 'Shahi Tukda', 150.00, 1);

-- Restaurant 4: Haveli Veg Kitchen
INSERT INTO MenuItems (restaurant_id, item_name, price, is_available) VALUES
(4, 'Kadai Paneer', 295.00, 1),
(4, 'Palak Paneer', 280.00, 1),
(4, 'Aloo Paratha with Dahi', 140.00, 1),
(4, 'Jeera Rice & Dal Tadka', 230.00, 1);
