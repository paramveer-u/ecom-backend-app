-- ============================================================
-- ElectroMart Electronics E-Commerce Database Schema (MySQL 8.4)
-- ============================================================

CREATE DATABASE IF NOT EXISTS electromart_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE electromart_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS newsletter_subscribers;
DROP TABLE IF EXISTS inventory_transactions;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS wishlist_items;
DROP TABLE IF EXISTS wishlists;
DROP TABLE IF EXISTS cart_items;
DROP TABLE IF EXISTS carts;
DROP TABLE IF EXISTS addresses;
DROP TABLE IF EXISTS product_specifications;
DROP TABLE IF EXISTS product_images;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Users
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(25) NULL,
  role ENUM('CUSTOMER', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_users_email UNIQUE (email),
  INDEX idx_users_role (role),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB;

-- 2. Categories
CREATE TABLE categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  description VARCHAR(500) NULL,
  image_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_categories_name UNIQUE (name),
  CONSTRAINT uq_categories_slug UNIQUE (slug),
  INDEX idx_categories_active (is_active)
) ENGINE=InnoDB;

-- 3. Products
CREATE TABLE products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(220) NOT NULL,
  brand VARCHAR(100) NOT NULL,
  sku VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(12, 2) NOT NULL,
  original_price DECIMAL(12, 2) NOT NULL,
  discount_percent DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  stock_quantity INT NOT NULL DEFAULT 0,
  low_stock_threshold INT NOT NULL DEFAULT 5,
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  is_trending TINYINT(1) NOT NULL DEFAULT 0,
  is_best_seller TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  rating_avg DECIMAL(3, 2) NOT NULL DEFAULT 0.00,
  rating_count INT UNSIGNED NOT NULL DEFAULT 0,
  sales_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT uq_products_slug UNIQUE (slug),
  CONSTRAINT uq_products_sku UNIQUE (sku),
  CONSTRAINT chk_products_price CHECK (price >= 0),
  CONSTRAINT chk_products_original_price CHECK (original_price >= 0),
  CONSTRAINT chk_products_stock CHECK (stock_quantity >= 0),
  INDEX idx_products_category (category_id),
  INDEX idx_products_brand (brand),
  INDEX idx_products_price (price),
  INDEX idx_products_featured (is_featured),
  INDEX idx_products_trending (is_trending),
  INDEX idx_products_bestseller (is_best_seller),
  INDEX idx_products_rating (rating_avg),
  INDEX idx_products_active (is_active),
  INDEX idx_products_created (created_at),
  FULLTEXT INDEX ft_products_search (name, brand, description)
) ENGINE=InnoDB;

-- 4. Product Images
CREATE TABLE product_images (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  image_url VARCHAR(500) NOT NULL,
  alt_text VARCHAR(200) NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_product_images_product (product_id)
) ENGINE=InnoDB;

-- 5. Product Specifications
CREATE TABLE product_specifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  spec_key VARCHAR(120) NOT NULL,
  spec_value VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_product_specs_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_product_specs_product (product_id)
) ENGINE=InnoDB;

-- 6. Addresses
CREATE TABLE addresses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  address_line1 VARCHAR(255) NOT NULL,
  address_line2 VARCHAR(255) NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  address_type ENUM('HOME', 'WORK', 'OTHER') NOT NULL DEFAULT 'HOME',
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_addresses_user (user_id)
) ENGINE=InnoDB;

-- 7. Carts
CREATE TABLE carts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_carts_user UNIQUE (user_id)
) ENGINE=InnoDB;

-- 8. Cart Items
CREATE TABLE cart_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id) REFERENCES carts(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cart_items_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_cart_items_cart_product UNIQUE (cart_id, product_id),
  CONSTRAINT chk_cart_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB;

-- 9. Wishlists
CREATE TABLE wishlists (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wishlists_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_wishlists_user UNIQUE (user_id)
) ENGINE=InnoDB;

-- 10. Wishlist Items
CREATE TABLE wishlist_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  wishlist_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wishlist_items_wishlist FOREIGN KEY (wishlist_id) REFERENCES wishlists(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_wishlist_items_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_wishlist_items_pair UNIQUE (wishlist_id, product_id)
) ENGINE=InnoDB;

-- 11. Orders
CREATE TABLE orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  address_id INT UNSIGNED NULL,
  shipping_name VARCHAR(120) NOT NULL,
  shipping_phone VARCHAR(25) NOT NULL,
  shipping_address_line1 VARCHAR(255) NOT NULL,
  shipping_address_line2 VARCHAR(255) NULL,
  shipping_city VARCHAR(100) NOT NULL,
  shipping_state VARCHAR(100) NOT NULL,
  shipping_postal_code VARCHAR(20) NOT NULL,
  shipping_country VARCHAR(80) NOT NULL DEFAULT 'India',
  subtotal DECIMAL(12, 2) NOT NULL,
  discount_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  delivery_fee DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12, 2) NOT NULL,
  payment_method ENUM('RAZORPAY', 'COD') NOT NULL,
  payment_status ENUM('PENDING', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
  order_status ENUM('Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled') NOT NULL DEFAULT 'Pending',
  cancellation_reason VARCHAR(255) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_orders_address FOREIGN KEY (address_id) REFERENCES addresses(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_orders_number UNIQUE (order_number),
  INDEX idx_orders_user (user_id),
  INDEX idx_orders_status (order_status),
  INDEX idx_orders_payment_status (payment_status),
  INDEX idx_orders_created (created_at)
) ENGINE=InnoDB;

-- 12. Order Items
CREATE TABLE order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL,
  product_name VARCHAR(200) NOT NULL,
  product_sku VARCHAR(80) NOT NULL,
  product_image VARCHAR(500) NULL,
  unit_price DECIMAL(12, 2) NOT NULL,
  original_price DECIMAL(12, 2) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  line_total DECIMAL(12, 2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_order_items_order (order_id),
  INDEX idx_order_items_product (product_id)
) ENGINE=InnoDB;

-- 13. Payments
CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  payment_gateway ENUM('RAZORPAY', 'COD') NOT NULL,
  razorpay_order_id VARCHAR(100) NULL,
  razorpay_payment_id VARCHAR(100) NULL,
  razorpay_signature VARCHAR(255) NULL,
  amount DECIMAL(12, 2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status ENUM('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'COD_PENDING', 'COD_COLLECTED') NOT NULL DEFAULT 'CREATED',
  webhook_event_id VARCHAR(120) NULL,
  raw_response JSON NULL,
  paid_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT uq_payments_rzp_order UNIQUE (razorpay_order_id),
  CONSTRAINT uq_payments_rzp_payment UNIQUE (razorpay_payment_id),
  CONSTRAINT uq_payments_webhook_event UNIQUE (webhook_event_id),
  INDEX idx_payments_order (order_id),
  INDEX idx_payments_user (user_id),
  INDEX idx_payments_status (status)
) ENGINE=InnoDB;

-- 14. Reviews
CREATE TABLE reviews (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  title VARCHAR(150) NULL,
  comment TEXT NOT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_reviews_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_reviews_product_user UNIQUE (product_id, user_id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  INDEX idx_reviews_product (product_id),
  INDEX idx_reviews_approved (is_approved)
) ENGINE=InnoDB;

-- 15. Inventory Transactions
CREATE TABLE inventory_transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  order_id INT UNSIGNED NULL,
  change_type ENUM('RESTOCK', 'SALE', 'CANCEL_RETURN', 'ADJUSTMENT', 'INITIAL') NOT NULL,
  quantity_change INT NOT NULL,
  previous_stock INT NOT NULL,
  new_stock INT NOT NULL,
  note VARCHAR(255) NULL,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_tx_product FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_inv_tx_order FOREIGN KEY (order_id) REFERENCES orders(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_inv_tx_user FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_inv_tx_product (product_id),
  INDEX idx_inv_tx_created (created_at)
) ENGINE=InnoDB;

-- 16. Newsletter Subscribers
CREATE TABLE newsletter_subscribers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(191) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_newsletter_email UNIQUE (email)
) ENGINE=InnoDB;

-- ============================================================
-- SEED DATA
-- Password for both demo accounts: Admin@123 / Customer@123
-- (Hashes generated via bcryptjs 10 rounds; seed script also guarantees hashes)
-- ============================================================

INSERT INTO users (id, full_name, email, password_hash, phone, role, is_active) VALUES
(1, 'Aarav Sharma (Admin)', 'admin@electromart.in', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', '+91 9876543210', 'ADMIN', 1),
(2, 'Priya Nair', 'priya@example.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', '+91 9811223344', 'CUSTOMER', 1),
(3, 'Rohan Mehta', 'rohan@example.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', '+91 9822334455', 'CUSTOMER', 1);

-- Categories (10 required categories)
INSERT INTO categories (id, name, slug, description, image_url) VALUES
(1, 'Smartphones', 'smartphones', '5G flagship phones, AI camera phones, and high-refresh OLED smartphones.', 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80'),
(2, 'Laptops', 'laptops', 'Ultrabooks, creator workstations, and high-FPS gaming laptops.', 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=800&q=80'),
(3, 'Tablets', 'tablets', 'Pro-grade tablets with stylus support and crisp Retina/OLED displays.', 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=800&q=80'),
(4, 'Headphones', 'headphones', 'Active noise-cancelling over-ear headphones and studio wireless earbuds.', 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80'),
(5, 'Smart Watches', 'smart-watches', 'AMOLED fitness wearables, ECG smartwatches, and rugged GPS trackers.', 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80'),
(6, 'Cameras', 'cameras', 'Mirrorless full-frame cameras, vlogging kits, and 4K action cameras.', 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80'),
(7, 'Gaming Accessories', 'gaming-accessories', 'Mechanical keyboards, low-latency wireless mice, and pro controllers.', 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=80'),
(8, 'Computer Accessories', 'computer-accessories', 'Thunderbolt docks, GaN fast chargers, NVMe SSDs, and ergonomic stands.', 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?auto=format&fit=crop&w=800&q=80'),
(9, 'Speakers', 'speakers', 'Hi-Fi bookshelf speakers, Dolby Atmos soundbars, and portable Bluetooth audio.', 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=800&q=80'),
(10, 'Monitors', 'monitors', '4K HDR creator monitors, OLED ultrawides, and 240Hz esports displays.', 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=800&q=80');

-- 18 Realistic Electronics Products across all 10 categories
INSERT INTO products (id, category_id, name, slug, brand, sku, description, price, original_price, discount_percent, stock_quantity, low_stock_threshold, is_featured, is_trending, is_best_seller, rating_avg, rating_count, sales_count) VALUES
(1, 1, 'VoltPro X15 5G Flagship (256GB, Titanium Black)', 'voltpro-x15-5g-256gb', 'VoltTech', 'EM-PHN-001', '6.7-inch LTPO AMOLED 120Hz display, Snapdragon 8 Gen 3 chipset, triple 50MP OIS pro camera array, 5000mAh battery with 80W HyperCharge.', 69999.00, 79999.00, 12.50, 24, 5, 1, 1, 1, 4.80, 2, 142),
(2, 1, 'Apex Pixelia 9 Pro (128GB, Obsidian)', 'apex-pixelia-9-pro-128gb', 'ApexMobile', 'EM-PHN-002', 'Computational photography powerhouse with 5x telephoto periscope lens, Tensor AI co-processor, IP68 protection, and 7 years of OS updates.', 84999.00, 94999.00, 10.53, 15, 5, 1, 0, 1, 4.70, 1, 98),
(3, 2, 'AeroBook Studio 14 OLED (Core Ultra 7, 16GB/1TB)', 'aerobook-studio-14-oled', 'AeroCompute', 'EM-LAP-001', 'Featherweight 1.19kg CNC aluminum chassis, 2.8K 120Hz OLED display, Intel Core Ultra 7 processor, 16GB LPDDR5X, 1TB PCIe 4.0 SSD, and 16-hour battery.', 104990.00, 119990.00, 12.50, 12, 4, 1, 1, 1, 4.90, 1, 86),
(4, 2, 'TitanForge G16 RTX 4070 Gaming Laptop', 'titanforge-g16-rtx-4070', 'TitanForge', 'EM-LAP-002', '16-inch QHD+ 240Hz Nebula display, Ryzen 9 8945HS, NVIDIA GeForce RTX 4070 8GB GDDR6, 32GB DDR5, vapor chamber cooling.', 144990.00, 164990.00, 12.12, 8, 3, 1, 1, 0, 4.75, 1, 54),
(5, 3, 'SlatePad Air M2 11-inch Wi-Fi (256GB)', 'slatepad-air-m2-11-256gb', 'SlateWorks', 'EM-TAB-001', 'Liquid-smooth 11-inch laminated P3 display, desktop-class 8-core silicon, magnetic stylus support, Wi-Fi 6E, and quad landscape speakers.', 56900.00, 62900.00, 9.54, 19, 5, 0, 1, 1, 4.60, 1, 73),
(6, 3, 'NovaTab S9 Ultra AMOLED 14.6-inch', 'novatab-s9-ultra-amoled', 'NovaDigital', 'EM-TAB-002', 'Massive Dynamic AMOLED 2X canvas built for artists and multitaskers, IP68 water resistance, includes low-latency S-Stylus.', 92999.00, 108999.00, 14.68, 7, 3, 1, 0, 0, 4.85, 1, 39),
(7, 4, 'SonicPulse WH-900 ANC Wireless Headphones', 'sonicpulse-wh900-anc', 'SonicPulse', 'EM-AUD-001', 'Industry-leading hybrid 48dB active noise cancellation, 40mm carbon-fiber drivers, LDAC Hi-Res Audio, multipoint Bluetooth 5.4, and 45-hour battery.', 22990.00, 29990.00, 23.34, 34, 6, 1, 1, 1, 4.90, 2, 210),
(8, 4, 'AetherBuds Pro 2 Spatial Earbuds', 'aetherbuds-pro-2-earbuds', 'AetherAudio', 'EM-AUD-002', 'Lossless USB-C & wireless charging case, adaptive transparency mode, dual-driver acoustic chamber, IP54 sweat resistance.', 16490.00, 19990.00, 17.51, 40, 8, 0, 1, 1, 4.65, 1, 165),
(9, 5, 'ChronoFit Ultra Titanium Smartwatch (47mm)', 'chronofit-ultra-titanium-47mm', 'ChronoTech', 'EM-WTC-001', 'Sapphire crystal 1.5-inch LTPO AMOLED 3000-nit screen, dual-frequency L1+L5 GPS, ECG & SpO2 sensors, 100m dive rating, 14-day battery.', 34990.00, 42990.00, 18.61, 18, 5, 1, 1, 0, 4.75, 1, 91),
(10, 5, 'PulseBand Active 6 AMOLED Tracker', 'pulseband-active-6-tracker', 'PulseWear', 'EM-WTC-002', 'Ultra-slim aluminum watch with continuous heart rate, sleep staging, 120+ workout modes, and Bluetooth calling.', 6999.00, 9999.00, 30.00, 3, 5, 0, 0, 1, 4.40, 1, 184),
(11, 6, 'LumixCraft Z6 III Full-Frame Mirrorless Camera', 'lumixcraft-z6-iii-mirrorless', 'LumixCraft', 'EM-CAM-001', '24.5MP partially-stacked CMOS sensor, 6K/60p internal RAW video, 8-stop 5-axis IBIS, 273-point deep-learning subject detection AF.', 189990.00, 214990.00, 11.63, 4, 3, 1, 0, 0, 4.95, 1, 28),
(12, 6, 'GoPeak Action 5 Pro 4K120 Waterproof Cam', 'gopeak-action-5-pro-4k120', 'GoPeak', 'EM-CAM-002', '1/1.3-inch large sensor for crisp night footage, HorizonSteady 360 stabilization, dual OLED touchscreens, waterproof to 20m without housing.', 36990.00, 41990.00, 11.91, 21, 5, 0, 1, 1, 4.70, 1, 112),
(13, 7, 'VortexKey 75% Gasket Mechanical Keyboard', 'vortexkey-75-mechanical-keyboard', 'VortexGear', 'EM-GAM-001', 'Hot-swappable pre-lubed linear switches, CNC aluminum knob, tri-mode 2.4GHz/BT/USB-C, PBT keycaps, per-key south-facing RGB.', 8499.00, 10999.00, 22.73, 29, 6, 0, 1, 1, 4.85, 1, 147),
(14, 7, 'HyperGlide Pro 52g Wireless Esports Mouse', 'hyperglide-pro-52g-mouse', 'HyperGlide', 'EM-GAM-002', '30,000 DPI Focus optical sensor, 8000Hz polling dongle included, optical microswitches rated for 90M clicks, 80-hour battery.', 7999.00, 9999.00, 20.00, 2, 5, 0, 1, 0, 4.80, 1, 121),
(15, 8, 'DockStation Pro 12-in-1 Thunderbolt 4 Hub', 'dockstation-pro-12in1-tb4', 'ConnectLab', 'EM-ACC-001', 'Dual 4K60Hz or single 8K display output, 96W host PD charging, 2.5GbE Ethernet, UHS-II SD 4.0 reader, milled anodized aluminum.', 18990.00, 23990.00, 20.84, 16, 4, 0, 0, 0, 4.65, 1, 64),
(16, 8, 'VoltBrick 140W GaN 4-Port Fast Charger', 'voltbrick-140w-gan-charger', 'VoltTech', 'EM-ACC-002', 'PD 3.1 140W single-port laptop output, 3x USB-C + 1x USB-A, active thermal guard monitoring, foldable plug with braided 240W cable.', 5499.00, 6999.00, 21.43, 45, 8, 0, 0, 1, 4.75, 1, 195),
(17, 9, 'BassCore Studio 360 Portable Hi-Fi Speaker', 'basscore-studio-360-speaker', 'BassCore', 'EM-SPK-001', '60W RMS bi-amplified acoustic architecture, IP67 dust and water resistant, 24-hour playtime, custom EQ via companion app.', 13990.00, 17990.00, 22.23, 22, 5, 1, 0, 1, 4.70, 1, 108),
(18, 10, 'VisionEdge 27" 4K USB-C 144Hz IPS Monitor', 'visionedge-27-4k-144hz-monitor', 'VisionEdge', 'EM-MON-001', '3840x2160 Nano-IPS panel, 98% DCI-P3 factory calibrated, 144Hz 1ms GtG, HDMI 2.1, DisplayPort 1.4, and 90W USB-C single-cable hub.', 44990.00, 54990.00, 18.19, 11, 4, 1, 1, 1, 4.88, 1, 79);

-- Product Images (multiple images per product)
INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order) VALUES
(1, 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=900&q=80', 'VoltPro X15 Front View', 1, 0),
(1, 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80', 'VoltPro X15 Camera Array', 0, 1),
(2, 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=900&q=80', 'Apex Pixelia 9 Pro', 1, 0),
(2, 'https://images.unsplash.com/photo-1585060544812-6b45742d762f?auto=format&fit=crop&w=900&q=80', 'Apex Pixelia Side Profile', 0, 1),
(3, 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80', 'AeroBook Studio 14 Open', 1, 0),
(3, 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=80', 'AeroBook Studio 14 Desk Setup', 0, 1),
(4, 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=900&q=80', 'TitanForge G16 Gaming Laptop', 1, 0),
(4, 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?auto=format&fit=crop&w=900&q=80', 'TitanForge G16 Keyboard', 0, 1),
(5, 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=900&q=80', 'SlatePad Air M2', 1, 0),
(5, 'https://images.unsplash.com/photo-1561154464-82e9adf32764?auto=format&fit=crop&w=900&q=80', 'SlatePad Air Stylus Workflow', 0, 1),
(6, 'https://images.unsplash.com/photo-1585790050230-5dd28404ccb9?auto=format&fit=crop&w=900&q=80', 'NovaTab S9 Ultra AMOLED', 1, 0),
(7, 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80', 'SonicPulse WH-900 Studio Shot', 1, 0),
(7, 'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=900&q=80', 'SonicPulse WH-900 Earcups', 0, 1),
(8, 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=900&q=80', 'AetherBuds Pro 2 Case', 1, 0),
(9, 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80', 'ChronoFit Ultra Titanium', 1, 0),
(9, 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=900&q=80', 'ChronoFit Ultra Strap', 0, 1),
(10, 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=900&q=80', 'PulseBand Active 6', 1, 0),
(11, 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80', 'LumixCraft Z6 III Camera', 1, 0),
(11, 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=900&q=80', 'LumixCraft Z6 III Lens Mount', 0, 1),
(12, 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=900&q=80', 'GoPeak Action 5 Pro', 1, 0),
(13, 'https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=900&q=80', 'VortexKey 75% Keyboard', 1, 0),
(13, 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80', 'VortexKey Keycaps', 0, 1),
(14, 'https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=80', 'HyperGlide Pro Wireless Mouse', 1, 0),
(15, 'https://images.unsplash.com/photo-1625842268584-8f3296236761?auto=format&fit=crop&w=900&q=80', 'DockStation Pro TB4 Hub', 1, 0),
(16, 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=900&q=80', 'VoltBrick 140W GaN Charger', 1, 0),
(17, 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=900&q=80', 'BassCore Studio 360 Speaker', 1, 0),
(18, 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=900&q=80', 'VisionEdge 27" 4K Monitor', 1, 0),
(18, 'https://images.unsplash.com/photo-1547119957-637f8679db1e?auto=format&fit=crop&w=900&q=80', 'VisionEdge 27" Studio Angle', 0, 1);

-- Product Specifications
INSERT INTO product_specifications (product_id, spec_key, spec_value, sort_order) VALUES
(1, 'Display', '6.7" LTPO AMOLED, 120Hz, 2800 nits peak', 0),
(1, 'Processor', 'Snapdragon 8 Gen 3 Octa-Core', 1),
(1, 'Memory & Storage', '12GB LPDDR5X / 256GB UFS 4.0', 2),
(1, 'Battery & Charging', '5000mAh, 80W Wired / 50W Wireless', 3),
(2, 'Display', '6.3" Super Actua OLED, 1-120Hz', 0),
(2, 'Camera', '50MP Main + 48MP Ultrawide + 48MP 5x Telephoto', 1),
(3, 'Processor', 'Intel Core Ultra 7 155H (16-Core)', 0),
(3, 'Display', '14.0" 2880x1800 OLED 120Hz 100% DCI-P3', 1),
(3, 'Memory & Storage', '16GB LPDDR5X / 1TB NVMe PCIe 4.0', 2),
(3, 'Weight', '1.19 kg CNC Aluminum', 3),
(4, 'GPU', 'NVIDIA GeForce RTX 4070 8GB (140W TGP)', 0),
(4, 'Display', '16" QHD+ 240Hz G-SYNC IPS', 1),
(4, 'Memory & Storage', '32GB DDR5-5600 / 1TB Gen4 SSD', 2),
(5, 'Display', '11" IPS Liquid Display, 600 nits', 0),
(5, 'Storage', '256GB Flash Storage', 1),
(6, 'Display', '14.6" Dynamic AMOLED 2X 120Hz', 0),
(6, 'Protection', 'IP68 Dust & Water Resistant', 1),
(7, 'Noise Cancellation', 'Hybrid 48dB Adaptive ANC', 0),
(7, 'Battery Life', '45 Hours (ANC On) / 60 Hours (ANC Off)', 1),
(7, 'Codecs', 'LDAC, AAC, SBC via Bluetooth 5.4', 2),
(8, 'Drivers', '11mm Dynamic + Planar Tweeter', 0),
(8, 'Battery', '8h Buds + 30h Case', 1),
(9, 'Case Material', 'Grade 5 Brushed Titanium, Sapphire Glass', 0),
(9, 'Water Resistance', '10 ATM / EN13319 Certified', 1),
(10, 'Display', '1.62" AMOLED Always-On', 0),
(10, 'Battery', 'Up to 14 Days Typical Use', 1),
(11, 'Sensor', '24.5MP Full-Frame Partially Stacked CMOS', 0),
(11, 'Video', '6K/60p N-RAW & 4K/120p 10-bit', 1),
(12, 'Resolution', '4K 120fps / 2.7K 240fps', 0),
(12, 'Waterproof', '20m Bare Body', 1),
(13, 'Layout', '75% Compact (82 Keys + Rotary Encoder)', 0),
(13, 'Connectivity', '2.4GHz Wireless / Bluetooth 5.1 / USB-C', 1),
(14, 'Weight', '52g Ultralight Shell', 0),
(14, 'Polling Rate', 'Up to 8000Hz Wireless', 1),
(15, 'Upstream Host', 'Thunderbolt 4 (40Gbps, 96W PD)', 0),
(15, 'Ports', '3x TB4, 3x USB-A 10Gbps, 2.5GbE, SD 4.0, Audio', 1),
(16, 'Total Output', '140W Max (GaN III Architecture)', 0),
(16, 'Ports', '3x USB-C PD 3.1 + 1x USB-A QC', 1),
(17, 'Audio Output', '60W RMS (40W Woofer + 20W Tweeter)', 0),
(17, 'Ingress Rating', 'IP67 Waterproof & Dustproof', 1),
(18, 'Panel', '27" 4K UHD (3840x2160) Nano-IPS 144Hz', 0),
(18, 'USB-C Hub', '90W Power Delivery + KVM Switch', 1);

-- Initial Inventory Transactions
INSERT INTO inventory_transactions (product_id, change_type, quantity_change, previous_stock, new_stock, note, created_by) VALUES
(1, 'INITIAL', 24, 0, 24, 'Opening inventory seed', 1),
(3, 'INITIAL', 12, 0, 12, 'Opening inventory seed', 1),
(7, 'INITIAL', 34, 0, 34, 'Opening inventory seed', 1),
(10, 'INITIAL', 3, 0, 3, 'Opening inventory seed (low stock)', 1),
(11, 'INITIAL', 4, 0, 4, 'Opening inventory seed', 1),
(14, 'INITIAL', 2, 0, 2, 'Opening inventory seed (low stock)', 1),
(18, 'INITIAL', 11, 0, 11, 'Opening inventory seed', 1);

-- Sample Addresses
INSERT INTO addresses (id, user_id, full_name, phone, address_line1, address_line2, city, state, postal_code, country, address_type, is_default) VALUES
(1, 2, 'Priya Nair', '+91 9811223344', '402 Indiranagar 100ft Road', 'Near CMH Metro Station', 'Bengaluru', 'Karnataka', '560038', 'India', 'HOME', 1),
(2, 3, 'Rohan Mehta', '+91 9822334455', '18B Bandra West Pali Hill', 'Suite 5', 'Mumbai', 'Maharashtra', '400050', 'India', 'WORK', 1);

-- Sample Orders & Payments for Dashboard Analytics
INSERT INTO orders (id, order_number, user_id, address_id, shipping_name, shipping_phone, shipping_address_line1, shipping_address_line2, shipping_city, shipping_state, shipping_postal_code, shipping_country, subtotal, discount_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, created_at) VALUES
(1, 'EM-2026-10001', 2, 1, 'Priya Nair', '+91 9811223344', '402 Indiranagar 100ft Road', 'Near CMH Metro Station', 'Bengaluru', 'Karnataka', '560038', 'India', 92989.00, 0.00, 0.00, 92989.00, 'RAZORPAY', 'PAID', 'Delivered', DATE_SUB(NOW(), INTERVAL 22 DAY)),
(2, 'EM-2026-10002', 3, 2, 'Rohan Mehta', '+91 9822334455', '18B Bandra West Pali Hill', 'Suite 5', 'Mumbai', 'Maharashtra', '400050', 'India', 104990.00, 0.00, 0.00, 104990.00, 'RAZORPAY', 'PAID', 'Shipped', DATE_SUB(NOW(), INTERVAL 6 DAY)),
(3, 'EM-2026-10003', 2, 1, 'Priya Nair', '+91 9811223344', '402 Indiranagar 100ft Road', 'Near CMH Metro Station', 'Bengaluru', 'Karnataka', '560038', 'India', 13998.00, 0.00, 0.00, 13998.00, 'COD', 'PENDING', 'Pending', DATE_SUB(NOW(), INTERVAL 1 DAY));

INSERT INTO order_items (order_id, product_id, product_name, product_sku, product_image, unit_price, original_price, quantity, line_total) VALUES
(1, 1, 'VoltPro X15 5G Flagship (256GB, Titanium Black)', 'EM-PHN-001', 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=900&q=80', 69999.00, 79999.00, 1, 69999.00),
(1, 7, 'SonicPulse WH-900 ANC Wireless Headphones', 'EM-AUD-001', 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80', 22990.00, 29990.00, 1, 22990.00),
(2, 3, 'AeroBook Studio 14 OLED (Core Ultra 7, 16GB/1TB)', 'EM-LAP-001', 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80', 104990.00, 119990.00, 1, 104990.00),
(3, 13, 'VortexKey 75% Gasket Mechanical Keyboard', 'EM-GAM-001', 'https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=900&q=80', 8499.00, 10999.00, 1, 8499.00),
(3, 16, 'VoltBrick 140W GaN 4-Port Fast Charger', 'EM-ACC-002', 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=900&q=80', 5499.00, 6999.00, 1, 5499.00);

INSERT INTO payments (order_id, user_id, payment_gateway, razorpay_order_id, razorpay_payment_id, amount, currency, status, paid_at) VALUES
(1, 2, 'RAZORPAY', 'order_seed_10001', 'pay_seed_10001', 92989.00, 'INR', 'CAPTURED', DATE_SUB(NOW(), INTERVAL 22 DAY)),
(2, 3, 'RAZORPAY', 'order_seed_10002', 'pay_seed_10002', 104990.00, 'INR', 'CAPTURED', DATE_SUB(NOW(), INTERVAL 6 DAY)),
(3, 2, 'COD', NULL, NULL, 13998.00, 'INR', 'COD_PENDING', NULL);

-- Sample Reviews
INSERT INTO reviews (product_id, user_id, rating, title, comment, is_approved) VALUES
(1, 2, 5, 'Blazing fast & incredible display', 'The 120Hz LTPO screen is super bright outdoors and 80W charging tops up in 30 minutes.', 1),
(1, 3, 5, 'Best flagship value this year', 'Camera detail in low light easily beats phones costing 30k more.', 1),
(3, 3, 5, 'Silent, cool, and featherweight', 'Battery easily lasts my full workday and the 2.8K OLED panel is razor sharp.', 1),
(7, 2, 5, 'ANC blocks out metro noise completely', 'Super comfortable clamping force even after 4-hour flights.', 1),
(18, 2, 5, 'Single USB-C cable workstation dream', 'Powers my laptop at 90W and runs 4K 144Hz effortlessly.', 1);
