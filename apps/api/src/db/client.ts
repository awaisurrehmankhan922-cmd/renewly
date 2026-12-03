import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;

export function createPgDb(connectionString: string): { db: Db; close: () => Promise<void> } {
  // Small pool: Lambda runs one request per instance, and Neon's free tier limits connections.
  const pool = new pg.Pool({ connectionString, max: 3 });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

/** Applies every migrations/*.sql file not yet applied, in name order, each in a transaction. */
export async function migrate(db: Db): Promise<string[]> {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = await db.execute<{ name: string }>(sql`SELECT name FROM schema_migrations`);
  const applied = new Set(done.rows.map((r) => r.name));
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(new URL(file, `file://${MIGRATIONS_DIR}`), 'utf8');
    // One statement per call: prepared statements can't hold several commands.
    // Migration files must therefore end each statement with ";" at the end of a line.
    const statements = body.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
    await db.transaction(async (tx) => {
      for (const statement of statements) await tx.execute(sql.raw(statement));
      await tx.execute(sql`INSERT INTO schema_migrations (name) VALUES (${file})`);
    });
    ran.push(file);
  }
  return ran;
}
