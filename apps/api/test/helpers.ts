import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { parseISODate, type ISODate } from '@renewly/core';
import { createApp, type AppConfig } from '../src/app.ts';
import { migrate, type Db } from '../src/db/client.ts';
import * as schema from '../src/db/schema.ts';
import { MemoryMailer } from '../src/services/mailer.ts';
import { DevOcrProvider, type OcrProvider } from '../src/services/ocr.ts';

export const TEST_CONFIG: AppConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret-1234',
  appUrl: 'https://renewly.test',
  corsOrigins: ['https://renewly.test'],
  cronSecret: 'cron-secret',
  scanDailyLimit: 2,
  scanDailyLimitDemo: 1,
  scanMonthlyLimit: 450,
};

export async function setup(opts: { today?: string; ocr?: OcrProvider; noEmail?: boolean } = {}) {
  const pg = new PGlite();
  // PGlite and node-postgres share the same query builder; the cast only bridges driver types.
  const db = drizzle(pg, { schema }) as unknown as Db;
  await migrate(db);
  const mailer = new MemoryMailer();
  const clock = { today: parseISODate(opts.today ?? '2026-12-03') as ISODate };
  const app = createApp({ db, mailer: opts.noEmail ? null : mailer, ocr: opts.ocr ?? new DevOcrProvider(), config: TEST_CONFIG, today: () => clock.today });

  async function call(method: string, path: string, init: { token?: string; json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.token) headers.authorization = `Bearer ${init.token}`;
    let body = init.body;
    if (init.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(init.json);
    }
    const res = await app.request(`/api${path}`, { method, headers, ...(body !== undefined ? { body } : {}) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  async function signup(email = 'owner@acme.example', companyName = 'Acme LLC') {
    const res = await call('POST', '/auth/signup', { json: { name: 'Owner', companyName, email, password: 'correct horse battery' } });
    if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
    return res.body.token as string;
  }

  return { db, pg, app, mailer, clock, call, signup, close: () => pg.close() };
}
