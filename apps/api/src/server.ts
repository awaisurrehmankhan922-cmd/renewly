/**
 * Local development server: `npm run dev -w @renewly/api`.
 * Reads settings from the environment (see .env.example).
 */
import { serve } from '@hono/node-server';
import { todayIn } from '@renewly/core';
import { createApp } from './app.ts';
import { createPgDb, migrate } from './db/client.ts';
import { loadConfig } from './config.ts';
import { SmtpMailer, type Mailer } from './services/mailer.ts';
import { AzureOcrProvider, DevOcrProvider, type OcrProvider } from './services/ocr.ts';

const config = loadConfig();
const { db } = createPgDb(config.databaseUrl);
const applied = await migrate(db);
if (applied.length) console.log('Applied migrations:', applied.join(', '));

const ocr: OcrProvider =
  process.env.AZURE_DI_ENDPOINT && process.env.AZURE_DI_KEY
    ? new AzureOcrProvider(process.env.AZURE_DI_ENDPOINT, process.env.AZURE_DI_KEY)
    : new DevOcrProvider();
const mailer: Mailer | null =
  process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? new SmtpMailer(process.env.GMAIL_USER, process.env.GMAIL_APP_PASSWORD) : null;

if (ocr.name === 'dev') console.log('Note: the optional server-side /api/scan route uses a stub (no Azure key). The website scans in the browser, so this does not affect it.');
if (!mailer) console.warn('Email is not set up: reminders are shown in the app only.');

const app = createApp({ db, mailer, ocr, config, today: () => todayIn() });
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`Renewly API on http://localhost:${port}/api/health`));
