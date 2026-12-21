const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://localhost:5432/score_demo',
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 5,
});
pool.on('error', (e) => console.error('Database connection error:', e.message));
const query = (text, params) => pool.query(text, params);

async function migrate() {
  const ok = (await query("SELECT to_regclass('public.fixtures') IS NOT NULL AS ok")).rows[0].ok;
  if (!ok) throw new Error('No Maravvi Fantasy tables here. DATABASE_URL must point to the Maravvi Fantasy database.');
  await query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
}
module.exports = { pool, query, migrate };
