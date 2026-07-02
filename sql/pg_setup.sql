-- Create database
CREATE DATABASE search_db;

-- Connect to search_db and create table
\c search_db

CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    price DECIMAL(10, 2),
    stock INT,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for common searches
CREATE INDEX idx_products_name ON products(name);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_price ON products(price);

-- For LIKE searches (will add after seeding for performance)
-- CREATE INDEX idx_products_name_pattern ON products(name varchar_pattern_ops);
