# PostgreSQL vs ClickHouse Search Performance

## Setup Instructions

### Prerequisites
- Node.js 18+
- Docker (for easy database setup)

### 1. Start PostgreSQL

```bash
# Via Docker
docker run --name postgres-search \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=search_db \
  -p 5432:5432 \
  -d postgres:15

# Wait for it to be ready (~10s)
sleep 10
```

### 2. Start ClickHouse

```bash
# Via Docker
docker run --name clickhouse-search \
  -p 8123:8123 \
  -p 9000:9000 \
  -d clickhouse/clickhouse-server:latest
```

### 3. Install Node Dependencies

```bash
npm install
```

### 4. Seed PostgreSQL

```bash
node server.js seed
# This will:
# - Generate 100k product names via Claude API
# - Create PostgreSQL table
# - Insert all data
# - Create indexes
# Takes ~5-10 minutes depending on Claude API rate
```

### 5. Seed ClickHouse

```bash
node clickhouse-seed.js
# Same process but for ClickHouse
# Takes ~5-10 minutes
```

### 6. Run Benchmarks

#### PostgreSQL
```bash
npm run benchmark
# Tests 5 different query patterns
# Shows avg/min/max response times
```

#### ClickHouse
```bash
npm run bench:clickhouse
# Same queries, different backend
```

### 7. Start API Server (PostgreSQL)

```bash
npm run dev
# Server on http://localhost:3000

# Test queries:
curl "http://localhost:3000/api/search/name?q=wireless"
curl "http://localhost:3000/api/search/category?category=Electronics"
curl "http://localhost:3000/api/search/price?min=50&max=200"
curl "http://localhost:3000/api/stats"
```

---

## Query Types Tested

1. **Name search (LIKE pattern)**
   - `LIKE '%wireless%'`
   - Tests text pattern matching
   - Most common use case

2. **Category exact match**
   - `category = 'Electronics'`
   - Tests indexed lookups
   - Fast on both

3. **Price range**
   - `price >= 50 AND price <= 100`
   - Tests range queries
   - Both handle well with indexes

4. **Combined filters**
   - Name + category + price
   - Real-world query complexity
   - Shows how engines handle multiple conditions

5. **Empty result set**
   - `LIKE '%xyzabc%'` (no matches)
   - Tests full table scan penalty
   - Reveals index efficiency

---

## What to Expect

### PostgreSQL (OLTP)
- **Strengths:**
  - Fast single-row/small result sets (~10-50ms)
  - Good for transactional queries
  - ACID guarantees
  - Simple setup
  
- **Weaknesses:**
  - LIKE queries can be slow without proper indexes
  - Struggles with large aggregations
  - Not optimized for analytical queries

### ClickHouse (OLAP)
- **Strengths:**
  - Excellent for analytical queries
  - Columnar storage = better compression
  - Very fast aggregations
  - Can scan millions of rows efficiently
  
- **Weaknesses:**
  - Slower for small result sets (overhead)
  - No ACID transactions
  - More complex setup
  - Better for read-heavy analytical workloads

---

## Benchmark Output Example

```
🏁 Starting PostgreSQL Benchmarks

📊 Name search (LIKE %wireless%)
   Avg: 45.20ms | Min: 42ms | Max: 58ms

📊 Category exact match
   Avg: 8.60ms | Min: 7ms | Max: 12ms

📊 Price range (50-100)
   Avg: 15.40ms | Min: 13ms | Max: 18ms

📊 Combined (name + category + price)
   Avg: 52.80ms | Min: 49ms | Max: 61ms

📊 Name search (no results)
   Avg: 48.20ms | Min: 45ms | Max: 55ms
```

---

## Key Takeaways

**Use PostgreSQL if:**
- You need ACID transactions
- Your queries return small result sets
- You're doing OLTP (Online Transaction Processing)
- You need simple setup

**Use ClickHouse if:**
- You're doing OLAP (Online Analytical Processing)
- Analyzing large datasets
- Need fast aggregations
- Can afford eventual consistency

**For this search use case:**
- PostgreSQL is simpler and likely sufficient for <1M products
- ClickHouse shines if you add analytics (trending products, category distribution, etc.)

---

## Advanced Next Steps

1. Add fuzzy search with trigrams
2. Add semantic search with embeddings
3. Implement caching layer (Redis)
4. Add monitoring (query logs, slow queries)
5. Test with larger datasets (1M+ rows)
6. Benchmark concurrent queries
