import http from 'http';
import https from 'https';
import { Mistral } from '@mistralai/mistralai';
import fs from 'fs';
import 'dotenv/config';

const CLICKHOUSE_PROTOCOL = process.env.CLICKHOUSE_PROTOCOL || 'http';
const CLICKHOUSE_HOST = process.env.CLICKHOUSE_HOST || 'localhost';
const CLICKHOUSE_PORT = process.env.CLICKHOUSE_PORT || 8123;
const CLICKHOUSE_USER = process.env.CLICKHOUSE_USER || 'default';
const CLICKHOUSE_PASSWORD = process.env.CLICKHOUSE_PASSWORD || '';

const httpClient = CLICKHOUSE_PROTOCOL === 'https' ? https : http;

const client = new Mistral({ apiKey: 'lmXZoJDompah53sZFcafcSMAMUlsU8rW' });

function queryClickHouse(sql) {
  return new Promise((resolve, reject) => {
    const query = encodeURIComponent(sql);
    const path = `/?query=${query}`;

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
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(data);
          } else {
            reject(new Error(`ClickHouse error: ${data}`));
          }
        });
      }
    );

    req.on('error', reject);
  });
}

async function generateProductNames(count = 100000) {
  console.log(`Generating ${count} product names via Claude...`);

  const batchSize = 500;
  const batches = Math.ceil(count / batchSize);
  const products = [];

  for (let i = 0; i < batches; i++) {
    const batchCount = Math.min(batchSize, count - products.length);
    console.log(`Batch ${i + 1}/${batches} (${batchCount} names)...`);

    const response = await client.chat.complete({
      model: 'mistral-large-latest',
      messages: [
        {
          role: 'user',
          content: `Generate exactly ${batchCount} realistic product names.
Format: one name per line, no numbering, no quotes.
Vary: electronics, furniture, clothing, food, tools, home, sports.
Output ONLY the names.`,
        },
      ],
    });

    const text = response.choices[0].message.content;
    const names = text.split('\n').filter((line) => line.trim().length > 0);
    products.push(...names);
  }

  return products.slice(0, count);
}

async function seedClickHouse() {
  try {
    console.log('Creating table...');
    await queryClickHouse(`
      DROP TABLE IF EXISTS products
    `);

    await queryClickHouse(`
      CREATE TABLE products (
        id UInt32,
        name String,
        description String,
        category String,
        price Decimal64(2),
        stock UInt32,
        created_at DateTime DEFAULT now()
      )
      ENGINE = MergeTree()
      ORDER BY id
    `);

    const products = await generateProductNames(100000);
    const categories = [
      'Electronics',
      'Furniture',
      'Clothing',
      'Food',
      'Tools',
      'Home',
      'Sports',
    ];

    console.log('Preparing CSV for bulk insert...');
    let csvData = '';
    for (let i = 0; i < products.length; i++) {
      const name = products[i].replace(/'/g, "''");
      const category = categories[Math.floor(Math.random() * categories.length)];
      const price = (Math.random() * 1000).toFixed(2);
      const stock = Math.floor(Math.random() * 500);

      csvData += `${i + 1}\t${name}\tDescription for ${name}\t${category}\t${price}\t${stock}\n`;

      if ((i + 1) % 10000 === 0) {
        process.stdout.write(`\rPrepared: ${i + 1}/100000`);
      }
    }

    console.log('\n\nInserting data via HTTP...');
    // ClickHouse INSERT via HTTP with CSV format
    await new Promise((resolve, reject) => {
      const query = encodeURIComponent('INSERT INTO products FORMAT TabSeparated');
      const path = `/?query=${query}`;

      const req = httpClient.request(
        {
          host: CLICKHOUSE_HOST,
          port: CLICKHOUSE_PORT,
          path: path,
          method: 'POST',
          headers: {
            'X-ClickHouse-User': CLICKHOUSE_USER,
            'X-ClickHouse-Key': CLICKHOUSE_PASSWORD,
          }
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve();
            } else {
              reject(new Error(`Insert failed: ${data}`));
            }
          });
        }
      );

      req.on('error', reject);
      req.write(csvData);
      req.end();
    });

    console.log('✓ Inserted 100k products');

    console.log('Creating indexes...');
    // ClickHouse doesn't have traditional indexes, but we can create primary key
    // Already done in CREATE TABLE with ORDER BY id

    // Optimize table for queries
    await queryClickHouse('OPTIMIZE TABLE products FINAL');

    console.log('✓ ClickHouse database ready for searches');
  } catch (error) {
    console.error('Seed error:', error.message);
    process.exit(1);
  }
}

seedClickHouse();
