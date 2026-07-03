import pkg from 'pg';

const { Pool } = pkg;

const pool = new Pool({
  user: 'postgres',
  password: 'postgres',
  host: 'localhost',
  port: 5433,
  database: 'search_db',
});

async function runBenchmarks() {
  console.log('🏁 Starting PostgreSQL Benchmarks\n');

  const queries = [
    {
      name: 'Name search (LIKE %wireless%)',
      sql: "SELECT id, name, price FROM products WHERE LOWER(name) LIKE LOWER('%wireless%') LIMIT 10",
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
      sql: "SELECT id, name, price FROM products WHERE LOWER(name) LIKE LOWER('%headphone%') AND category = 'Electronics' AND price >= 50 AND price <= 500 LIMIT 10",
    },
    {
      name: 'Name search (no results)',
      sql: "SELECT id, name, price FROM products WHERE LOWER(name) LIKE LOWER('%xyzabc%') LIMIT 10",
    },
  ];

  for (const query of queries) {
    const times = [];

    // Warm up
    await pool.query(query.sql);

    // Run 5 times
    for (let i = 0; i < 5; i++) {
      const start = Date.now();
      const result = await pool.query(query.sql);
      const elapsed = Date.now() - start;
      times.push(elapsed);
    }

    const avg = (times.reduce((a, b) => a + b, 0) / times.length).toFixed(2);
    const min = Math.min(...times);
    const max = Math.max(...times);

    console.log(`📊 ${query.name}`);
    console.log(`   Avg: ${avg}ms | Min: ${min}ms | Max: ${max}ms`);
    console.log();
  }

  await pool.end();
  console.log('✓ Benchmarks complete');
}

runBenchmarks().catch(console.error);
