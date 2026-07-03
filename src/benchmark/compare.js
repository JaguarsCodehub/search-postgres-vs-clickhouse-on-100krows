import pkg from 'pg';
import http from 'http';
import https from 'https';
import 'dotenv/config';

const { Pool } = pkg;

const pgPool = new Pool({
  user: 'postgres',
  password: 'postgres',
  host: 'localhost',
  port: 5433,
  database: 'search_db',
});

const CLICKHOUSE_PROTOCOL = process.env.CLICKHOUSE_PROTOCOL || 'http';
const CLICKHOUSE_HOST = process.env.CLICKHOUSE_HOST || 'localhost';
const CLICKHOUSE_PORT = process.env.CLICKHOUSE_PORT || 8123;
const CLICKHOUSE_USER = process.env.CLICKHOUSE_USER || 'default';
const CLICKHOUSE_PASSWORD = process.env.CLICKHOUSE_PASSWORD || '';

const httpClient = CLICKHOUSE_PROTOCOL === 'https' ? https : http;

function queryClickHouse(sql) {
  return new Promise((resolve, reject) => {
    const query = encodeURIComponent(sql);
    const path = `/?query=${query}&format=JSONCompact`;

    const startTime = Date.now();

    const options = {
      host: CLICKHOUSE_HOST,
      port: CLICKHOUSE_PORT,
      path: path,
      method: 'GET',
      headers: {
        'X-ClickHouse-User': CLICKHOUSE_USER,
        'X-ClickHouse-Key': CLICKHOUSE_PASSWORD,
      }
    };

    const req = httpClient.request(
      options,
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

async function compare() {
  console.log(
    '⚡ PostgreSQL vs ClickHouse Search Comparison\n'
  );

  const testCases = [
    {
      name: 'Name search: %wireless%',
      pg: "SELECT COUNT(*) as count FROM products WHERE LOWER(name) LIKE LOWER('%wireless%')",
      ch: "SELECT COUNT(*) as count FROM products WHERE name ILIKE '%wireless%'",
    },
    {
      name: 'Category: Electronics',
      pg: "SELECT COUNT(*) as count FROM products WHERE category = 'Electronics'",
      ch: "SELECT COUNT(*) as count FROM products WHERE category = 'Electronics'",
    },
    {
      name: 'Price range: 50-100',
      pg: 'SELECT COUNT(*) as count FROM products WHERE price >= 50 AND price <= 100',
      ch: 'SELECT COUNT(*) as count FROM products WHERE price >= 50 AND price <= 100',
    },
    {
      name: 'Multiple filters combined',
      pg: "SELECT COUNT(*) as count FROM products WHERE LOWER(name) LIKE LOWER('%phone%') AND category = 'Electronics' AND price >= 50 AND price <= 500",
      ch: "SELECT COUNT(*) as count FROM products WHERE name ILIKE '%phone%' AND category = 'Electronics' AND price >= 50 AND price <= 500",
    },
  ];

  const results = [];

  for (const test of testCases) {
    console.log(`📌 ${test.name}`);

    // PostgreSQL
    let pgTime = null;
    try {
      const start = Date.now();
      const result = await pgPool.query(test.pg);
      pgTime = Date.now() - start;
      console.log(`   PostgreSQL: ${pgTime}ms`);
    } catch (err) {
      console.log(`   PostgreSQL: ❌ ${err.message}`);
    }

    // ClickHouse
    let chTime = null;
    try {
      const result = await queryClickHouse(test.ch);
      chTime = result.elapsed;
      console.log(`   ClickHouse: ${chTime}ms`);
    } catch (err) {
      console.log(`   ClickHouse: ❌ ${err.message}`);
    }

    if (pgTime && chTime) {
      const ratio = (pgTime / chTime).toFixed(2);
      const faster = pgTime < chTime ? 'PG' : 'CH';
      console.log(`   Ratio: ${ratio}x (${faster} faster)`);
    }

    console.log();

    results.push({ name: test.name, pgTime, chTime });
  }

  // Summary
  console.log('📊 Summary:');
  const validResults = results.filter((r) => r.pgTime && r.chTime);

  if (validResults.length > 0) {
    const avgPgTime =
      validResults.reduce((sum, r) => sum + r.pgTime, 0) / validResults.length;
    const avgChTime =
      validResults.reduce((sum, r) => sum + r.chTime, 0) / validResults.length;

    console.log(`   Avg PostgreSQL: ${avgPgTime.toFixed(2)}ms`);
    console.log(`   Avg ClickHouse: ${avgChTime.toFixed(2)}ms`);
    console.log(
      `   Winner: ${avgPgTime < avgChTime ? 'PostgreSQL' : 'ClickHouse'}`
    );
  }

  await pgPool.end();
  process.exit(0);
}

compare().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
