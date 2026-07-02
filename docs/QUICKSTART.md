# Quick Start: PostgreSQL vs ClickHouse

## TL;DR - Get Running in 5 Steps

### Step 1: Start Databases
```bash
# PostgreSQL
docker run --name postgres-search \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=search_db \
  -p 5432:5432 -d postgres:15

# ClickHouse
docker run --name clickhouse-search \
  -p 8123:8123 -p 9000:9000 \
  -d clickhouse/clickhouse-server:latest

sleep 15  # Wait for startup
```

### Step 2: Install & Setup
```bash
npm install
```

### Step 3: Seed PostgreSQL (takes ~5 min)
```bash
node server.js seed
```

### Step 4: Seed ClickHouse (takes ~5 min)
```bash
node clickhouse-seed.js
```

### Step 5: Compare Performance
```bash
# Run both benchmarks
npm run benchmark          # PostgreSQL
npm run bench:clickhouse   # ClickHouse

# Or direct comparison
node compare.js            # Side-by-side
```

---

## What You'll Get

- **100,000 products** in both databases
- **5 different query patterns** benchmarked
- **Performance metrics** (avg/min/max milliseconds)
- **Direct comparison** showing which is faster for what

---

## Files Breakdown

| File | Purpose |
|------|---------|
| `server.js` | PostgreSQL API + seed logic |
| `benchmark.js` | PostgreSQL performance tests |
| `clickhouse-seed.js` | ClickHouse seed + setup |
| `benchmark-clickhouse.js` | ClickHouse performance tests |
| `compare.js` | Side-by-side comparison |
| `package.json` | Dependencies & npm scripts |

---

## Expected Results (100k rows)

### PostgreSQL
- Simple queries: **10-50ms**
- LIKE searches: **40-60ms**
- Range queries: **15-30ms**

### ClickHouse
- Simple queries: **20-100ms** (startup overhead)
- Aggregations: **5-20ms** (very fast)
- Multiple filters: **30-80ms**

---

## Common Issues

**PostgreSQL connection refused?**
```bash
# Check if running
docker ps | grep postgres

# Restart if needed
docker start postgres-search
```

**ClickHouse connection refused?**
```bash
docker ps | grep clickhouse
docker start clickhouse-search
```

**Out of disk space during seed?**
```bash
# Data is ~500MB-1GB
# Make sure you have free space
df -h
```

---

## Next: Add Features

Once basic search works, add:
1. **Fuzzy search** - handle typos
2. **Caching** - Redis for hot queries
3. **Aggregations** - trending products, categories
4. **Concurrent load** - test with 100+ simultaneous queries
5. **Larger scale** - 1M+ rows benchmark

See `SETUP.md` for detailed guide.
