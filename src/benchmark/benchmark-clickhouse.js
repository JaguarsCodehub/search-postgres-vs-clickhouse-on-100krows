import http from 'http';

// ClickHouse HTTP API (default port 8123)
const CLICKHOUSE_HOST = 'localhost';
const CLICKHOUSE_PORT = 8123;

function queryClickHouse(sql) {
  return new Promise((resolve, reject) => {
    const query = encodeURIComponent(sql);
    const path = `/?query=${query}&format=JSONCompact`;

    const startTime = Date.now();

    const req = http.get(
      `http://${CLICKHOUSE_HOST}:${CLICKHOUSE_PORT}${path}`,
      (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          const elapsed = Date.now() - startTime;
          if (res.statusCode !== 200) {
            reject(new Error(`ClickHouse error: ${data}`));
          } else {
            resolve({ data: JSON.parse(data), elapsed });
          }
        });
      }
    );

    req.on('error', reject);
  });
}

async function runBenchmarks() {
  console.log('🏁 Starting ClickHouse Benchmarks\n');

  const queries = [
    {
      name: 'Name search (LIKE %wireless%)',
      sql: "SELECT id, name, price FROM products WHERE name ILIKE '%wireless%' LIMIT 10",
    },
    {
      name: 'Category exact match',
      sql: "SELECT id, name, price FROM products WHERE category = 'Electronics' LIMIT 10",
    },
    {
      name: 'Price range (50-100)',
      sql: 'SELECT id, name, price FROM products WHERE price >= 50 AND price <= 100 LIMIT 10',
    },
    {
      name: 'Combined (name + category + price)',
      sql: "SELECT id, name, price FROM products WHERE name ILIKE '%headphone%' AND category = 'Electronics' AND price >= 50 AND price <= 500 LIMIT 10",
    },
    {
      name: 'Name search (no results)',
      sql: "SELECT id, name, price FROM products WHERE name ILIKE '%xyzabc%' LIMIT 10",
    },
  ];

  for (const queryObj of queries) {
    const times = [];

    // Warm up
    try {
      await queryClickHouse(queryObj.sql);
    } catch (err) {
      console.error(`❌ Query failed: ${queryObj.name}`);
      console.error(`   Error: ${err.message}`);
      console.log();
      continue;
    }

    // Run 5 times
    for (let i = 0; i < 5; i++) {
      const result = await queryClickHouse(queryObj.sql);
      times.push(result.elapsed);
    }

    const avg = (times.reduce((a, b) => a + b, 0) / times.length).toFixed(2);
    const min = Math.min(...times);
    const max = Math.max(...times);

    console.log(`📊 ${queryObj.name}`);
    console.log(`   Avg: ${avg}ms | Min: ${min}ms | Max: ${max}ms`);
    console.log();
  }

  console.log('✓ Benchmarks complete');
}

runBenchmarks().catch((err) => {
  console.error('Benchmark error:', err.message);
  process.exit(1);
});
