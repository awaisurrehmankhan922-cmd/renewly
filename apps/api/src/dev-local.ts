/**
 * Runs the API with an embedded PostgreSQL (PGlite) stored in apps/api/.data,
 * so you can try Renewly on your own computer without creating a database
 * account:  npm run dev:local -w @renewly/api
 *
 * Production uses a real PostgreSQL server (Neon) through src/server.ts.
 */
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { serve } from '@hono/node-server';
import { drizzle } from 'drizzle-orm/pglite';
import { todayIn } from '@renewly/core';
import { createApp } from './app.ts';
import { migrate, type Db } from './db/client.ts';
import * as schema from './db/schema.ts';
import { AzureOcrProvider, DevOcrProvider, type OcrProvider } from './services/ocr.ts';

const dataDir = new URL('../.data/', import.meta.url);
mkdirSync(dataDir, { recursive: true });
const pg = new PGlite(dataDir.pathname);
const db = drizzle(pg, { schema }) as unknown as Db;
await migrate(db);

const ocr: OcrProvider =
  process.env.AZURE_DI_ENDPOINT && process.env.AZURE_DI_KEY
    ? new AzureOcrProvider(process.env.AZURE_DI_ENDPOINT, process.env.AZURE_DI_KEY)
    : new DevOcrProvider();

const app = createApp({
  db,
  mailer: null,
  ocr,
  today: () => todayIn(),
  config: {
    jwtSecret: process.env.JWT_SECRET ?? 'local-development-secret-not-for-production',
    appUrl: 'http://localhost:5173',
    corsOrigins: ['http://localhost:5173'],
    cronSecret: 'local',
    scanDailyLimit: 50,
    scanDailyLimitDemo: 50,
    scanMonthlyLimit: 450,
  },
});

const port = Number(process.env.PORT ?? 8787);
const server = serve({ fetch: app.fetch, port }, () => {
  console.log(`Renewly API (local database in apps/api/.data) on http://localhost:${port}/api/health`);
  // The website scans photos in the browser; the optional server-side /api/scan route needs an Azure key.
});

// Close the database cleanly on Ctrl + C so nothing is left half-written.
async function shutdown() {
  server.close();
  await pg.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
