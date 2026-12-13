import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { loadConfig } from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const sqlPath = path.join(__dirname, 'migrations', '0001_initial.sql');
    const sql = await fs.readFile(sqlPath, 'utf8');
    await pool.query(sql);
    console.log('[veridger-api] PostgreSQL migrations applied successfully.');
  } finally {
    await pool.end();
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const cfg = loadConfig();
  if (!cfg.databaseUrl) {
    console.error('DATABASE_URL is not set.');
    process.exit(1);
  }
  runMigrations(cfg.databaseUrl).catch((err) => {
    console.error('[veridger-api] Migration failed:', err);
    process.exit(1);
  });
}
