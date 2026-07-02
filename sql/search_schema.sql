-- Enable extensions
CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- Trigram for fuzzy
CREATE EXTENSION IF NOT EXISTS vector;       -- pgvector for embeddings

-- Products table (100k rows)
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price DECIMAL(10, 2),
    embedding vector(1536),  -- OpenAI embedding dimension
    created_at TIMESTAMP DEFAULT NOW()
);

-- Fuzzy search index (trigram GiST)
-- Allows fast "LIKE" queries with % operator
CREATE INDEX idx_products_name_trgm ON products 
USING GIST(name gist_trgm_ops);

-- Optional: create DESC index for case-insensitive fuzzy search
CREATE INDEX idx_products_name_lower_trgm ON products 
USING GIST(LOWER(name) gist_trgm_ops);

-- Semantic search index (IVFFlat for vector similarity)
-- Use HNSW for better recall on large datasets
CREATE INDEX idx_products_embedding_hnsw ON products 
USING HNSW(embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Composite index for common filters + search
CREATE INDEX idx_products_price_name ON products(price, name);

---
-- QUERIES
---

-- 1. Fuzzy search (typo tolerance)
-- Returns products where name is similar to query (within threshold)
SELECT id, name, SIMILARITY(name, 'heaphones') as sim
FROM products
WHERE name % 'heaphones'  -- Trigram similarity operator
ORDER BY sim DESC
LIMIT 10;

-- 2. Semantic search (meaning-based)
-- Returns products where embedding is closest to query embedding
-- First: embed query text ("wireless audio") → vector via API
-- Then: find nearest vectors
SELECT id, name, 1 - (embedding <=> query_embedding) as similarity
FROM products
WHERE embedding <=> query_embedding < 0.5  -- Cosine distance threshold
ORDER BY embedding <=> query_embedding
LIMIT 10;
-- Replace query_embedding with actual vector from LLM/embedding model

-- 3. Hybrid: fuzzy + semantic
-- Combine both for best of both worlds
WITH fuzzy_matches AS (
    SELECT id, name, SIMILARITY(name, 'wireless headphones') as fuzzy_score
    FROM products
    WHERE name % 'wireless headphones'
),
semantic_matches AS (
    SELECT id, name, 1 - (embedding <=> '[0.1, 0.2, ..., 0.5]'::vector) as semantic_score
    FROM products
    LIMIT 100  -- Pre-filter to avoid expensive vector ops on all rows
)
SELECT COALESCE(f.id, s.id) as id,
       COALESCE(f.name, s.name) as name,
       (COALESCE(f.fuzzy_score, 0) + COALESCE(s.semantic_score, 0)) / 2 as combined_score
FROM fuzzy_matches f
FULL OUTER JOIN semantic_matches s USING(id)
ORDER BY combined_score DESC
LIMIT 10;

-- 4. Full-text search (bonus: alternative to fuzzy)
-- Use PostgreSQL's built-in FTS for phrase matching
CREATE INDEX idx_products_name_fts ON products 
USING GIN(to_tsvector('english', name));

SELECT id, name
FROM products
WHERE to_tsvector('english', name) @@ to_tsquery('english', 'wireless & headphone')
LIMIT 10;

---
-- PERFORMANCE NOTES
---
-- Fuzzy (trigram): ~10-50ms on 100k rows
-- Semantic (vector): ~5-20ms with HNSW on 100k rows
-- Hybrid: ~30-100ms (does both)
--
-- For 100k rows:
-- - Fuzzy handles typos well, works on any text
-- - Semantic understands synonyms ("fast car" ≈ "speedy auto")
-- - Hybrid gives best UX
