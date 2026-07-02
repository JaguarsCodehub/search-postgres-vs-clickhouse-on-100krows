import pkg from 'pg';
import { Mistral } from '@mistralai/mistralai';
import express from 'express';
import cors from 'cors';

const { Pool } = pkg;
const app = express();
app.use(cors());

// PostgreSQL connection
const pool = new Pool({
  user: 'postgres',
  password: 'postgres',
  host: 'localhost',
  port: 5432,
  database: 'search_db',
});

const client = new Mistral({ apiKey: 'lmXZoJDompah53sZFcafcSMAMUlsU8rW' });

// ===== SEED DATA =====
async function generateProductNames(count = 100000) {
  console.log(`Generating ${count} product names via Claude...`);
  
  // Generate in batches (Claude token limits)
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

async function seedDatabase() {
  const conn = await pool.connect();
  try {
    console.log('Dropping existing table...');
    await conn.query('DROP TABLE IF EXISTS products');

    console.log('Creating table...');
    await conn.query(`
      CREATE TABLE products (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        category VARCHAR(100),
        price DECIMAL(10, 2),
        stock INT,
        created_at TIMESTAMP DEFAULT NOW()
      )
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

    console.log('Inserting data...');
    let insertedCount = 0;
    const batchSize = 1000;

    for (let i = 0; i < products.length; i += batchSize) {
      const batch = products.slice(i, i + batchSize);
      const values = batch.map(
        (name, idx) =>
          `('${name.replace(/'/g, "''")}', 'Description for ${name}', '${categories[Math.floor(Math.random() * categories.length)]}', ${(Math.random() * 1000).toFixed(2)}, ${Math.floor(Math.random() * 500)})`
      );

      await conn.query(
        `INSERT INTO products (name, description, category, price, stock) VALUES ${values.join(', ')}`
      );

      insertedCount += batch.length;
      process.stdout.write(`\rInserted: ${insertedCount}/${products.length}`);
    }

    console.log('\n\nCreating indexes...');
    await conn.query('CREATE INDEX idx_products_name ON products(name)');
    await conn.query('CREATE INDEX idx_products_category ON products(category)');
    await conn.query('CREATE INDEX idx_products_price ON products(price)');

    console.log('✓ Database seeded with 100k products');
  } finally {
    conn.release();
  }
}

// ===== API ENDPOINTS =====

// Search by name (exact or partial match)
app.get('/api/search/name', async (req, res) => {
  const { q } = req.query;

  if (!q || q.length < 1) {
    return res.status(400).json({ error: 'Query required' });
  }

  const start = Date.now();

  try {
    const result = await pool.query(
      'SELECT id, name, category, price FROM products WHERE LOWER(name) LIKE LOWER($1) LIMIT 10',
      [`%${q}%`]
    );

    const elapsed = Date.now() - start;
    res.json({
      query: q,
      results: result.rows,
      count: result.rows.length,
      elapsed_ms: elapsed,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search by category
app.get('/api/search/category', async (req, res) => {
  const { category } = req.query;

  if (!category) {
    return res.status(400).json({ error: 'Category required' });
  }

  const start = Date.now();

  try {
    const result = await pool.query(
      'SELECT id, name, category, price FROM products WHERE category = $1 LIMIT 10',
      [category]
    );

    const elapsed = Date.now() - start;
    res.json({
      category,
      results: result.rows,
      count: result.rows.length,
      elapsed_ms: elapsed,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search by price range
app.get('/api/search/price', async (req, res) => {
  const { min, max } = req.query;

  if (!min || !max) {
    return res.status(400).json({ error: 'Min and max price required' });
  }

  const start = Date.now();

  try {
    const result = await pool.query(
      'SELECT id, name, category, price FROM products WHERE price >= $1 AND price <= $2 LIMIT 10',
      [parseFloat(min), parseFloat(max)]
    );

    const elapsed = Date.now() - start;
    res.json({
      range: { min, max },
      results: result.rows,
      count: result.rows.length,
      elapsed_ms: elapsed,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Combined search (name + category + price)
app.get('/api/search', async (req, res) => {
  const { name, category, minPrice, maxPrice } = req.query;

  const start = Date.now();

  try {
    let query = 'SELECT id, name, category, price FROM products WHERE 1=1';
    const params = [];

    if (name) {
      query += ' AND LOWER(name) LIKE LOWER($' + (params.length + 1) + ')';
      params.push(`%${name}%`);
    }

    if (category) {
      query += ' AND category = $' + (params.length + 1);
      params.push(category);
    }

    if (minPrice) {
      query += ' AND price >= $' + (params.length + 1);
      params.push(parseFloat(minPrice));
    }

    if (maxPrice) {
      query += ' AND price <= $' + (params.length + 1);
      params.push(parseFloat(maxPrice));
    }

    query += ' LIMIT 10';

    const result = await pool.query(query, params);
    const elapsed = Date.now() - start;

    res.json({
      filters: { name, category, minPrice, maxPrice },
      results: result.rows,
      count: result.rows.length,
      elapsed_ms: elapsed,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get stats
app.get('/api/stats', async (req, res) => {
  try {
    const countResult = await pool.query('SELECT COUNT(*) FROM products');
    const avgPriceResult = await pool.query(
      'SELECT AVG(price) as avg_price FROM products'
    );
    const categoriesResult = await pool.query(
      'SELECT DISTINCT category FROM products ORDER BY category'
    );

    res.json({
      total_products: parseInt(countResult.rows[0].count),
      avg_price: parseFloat(avgPriceResult.rows[0].avg_price).toFixed(2),
      categories: categoriesResult.rows.map((r) => r.category),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// CLI mode: seed database
if (process.argv[2] === 'seed') {
  seedDatabase()
    .then(() => {
      console.log('\nDatabase ready for searches!');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
} else {
  // Start server
  const PORT = 3000;
  app.listen(PORT, () => {
    console.log(`PostgreSQL search API running on http://localhost:${PORT}`);
    console.log(`
Endpoints:
  GET /api/search/name?q=headphones
  GET /api/search/category?category=Electronics
  GET /api/search/price?min=10&max=100
  GET /api/search?name=wireless&category=Electronics&minPrice=50&maxPrice=200
  GET /api/stats

To seed database first: node server.js seed
    `);
  });
}
