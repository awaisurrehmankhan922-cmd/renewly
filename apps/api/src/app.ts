import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { HTTPException } from 'hono/http-exception';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  DEFAULT_REMINDER_OFFSETS,
  DOCUMENT_TYPES,
  EXPIRY_RULES,
  findDateCandidates,
  getStatus,
  guessExpiryDate,
  isDocumentType,
  isISODate,
  maskDocumentNumber,
  parseISODate,
  planReminders,
  type ISODate,
} from '@renewly/core';
import type { Db } from './db/client.ts';
import { companies, documentEvents, documents, reminderLog, scanUsage, users } from './db/schema.ts';
import { createSessionToken, hashPassword, readSessionToken, verifyPassword } from './lib/auth.ts';
import { createDemoCompany } from './services/demo.ts';
import type { Mailer } from './services/mailer.ts';
import { OcrQuotaError, type OcrProvider } from './services/ocr.ts';
import { deleteExpiredDemos, runReminders } from './services/reminders.ts';

export interface AppConfig {
  jwtSecret: string;
  appUrl: string;
  corsOrigins: string[];
  cronSecret: string;
  /** OCR pages per company per day. */
  scanDailyLimit: number;
  scanDailyLimitDemo: number;
  /** OCR pages per calendar month across everyone; keep under the free tier's 500. */
  scanMonthlyLimit: number;
}

export interface AppDeps {
  db: Db;
  /** null when email is not configured: reminders are then shown in the app only. */
  mailer: Mailer | null;
  ocr: OcrProvider;
  config: AppConfig;
  /** Today's date in the UAE. Injected so tests can control time. */
  today: () => ISODate;
}

type Env = { Variables: { userId: string; companyId: string } };

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Azure free tier limit
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'application/pdf']);

const isoDate = z.string().refine(isISODate, 'Use a real date in YYYY-MM-DD format');
const email = z.string().trim().toLowerCase().email().max(254);
const recipients = z.array(email).max(10);
const offsets = z.array(z.number().int().min(0).max(365)).min(1).max(6);

const signupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  companyName: z.string().trim().min(1).max(120),
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
const createDocSchema = z.object({
  type: z.enum(DOCUMENT_TYPES),
  holderName: z.string().trim().min(1).max(120),
  expiresOn: isoDate,
  graceDays: z.number().int().min(0).max(365).nullable().optional(),
  documentNumber: z.string().max(60).optional(),
  source: z.enum(['scan', 'manual']),
  recipients: recipients.optional(),
  reminderOffsets: offsets.optional(),
  notes: z.string().max(1000).optional(),
});
const updateDocSchema = z
  .object({
    holderName: z.string().trim().min(1).max(120),
    expiresOn: isoDate,
    graceDays: z.number().int().min(0).max(365).nullable(),
    recipients,
    reminderOffsets: offsets,
    notes: z.string().max(1000).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
const renewSchema = z.object({ newExpiresOn: isoDate });

function parseBody<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HTTPException(400, { message: first ? `${first.path.join('.') || 'body'}: ${first.message}` : 'Invalid request' });
  }
  return result.data;
}

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new HTTPException(400, { message: 'Send a JSON body' });
  }
}

type DocRow = typeof documents.$inferSelect;

function serializeDocument(doc: DocRow, today: ISODate) {
  const type = isDocumentType(doc.type) ? doc.type : 'other';
  const rule = EXPIRY_RULES[type];
  const status = getStatus({ type, expiresOn: parseISODate(doc.expiresOn), graceDays: doc.graceDays }, today);
  return {
    id: doc.id,
    type,
    typeLabel: rule.label,
    holderName: doc.holderName,
    expiresOn: doc.expiresOn,
    graceDays: doc.graceDays ?? rule.defaultGraceDays,
    graceDayOptions: rule.graceDayOptions,
    maskedNumber: doc.maskedNumber,
    source: doc.source,
    addedOn: doc.addedOn,
    recipients: doc.recipients,
    reminderOffsets: doc.reminderOffsets,
    notes: doc.notes,
    status,
    fine: { summary: rule.fineSummary, sourceUrl: rule.sourceUrl, sourceLabel: rule.sourceLabel },
  };
}

/** Very small fixed-window limiter. Per instance only: enough to slow down password guessing. */
function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 10_000) hits.clear();
      return true;
    }
    entry.count++;
    return entry.count <= max;
  };
}

export function createApp(deps: AppDeps) {
  const { db, config } = deps;
  const app = new Hono<Env>().basePath('/api');
  const loginLimiter = createLimiter(10, 15 * 60_000);
  const demoLimiter = createLimiter(5, 60 * 60_000);

  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: (origin) => (config.corsOrigins.includes(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      maxAge: 600,
    }),
  );

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found' }, 404));

  const clientKey = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';

  // ---------- Public ----------
  app.get('/health', (c) => c.json({ ok: true }));

  app.post('/auth/signup', async (c) => {
    const body = parseBody(signupSchema, await readJson(c));
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email)).limit(1);
    if (existing.length > 0) throw new HTTPException(409, { message: 'An account with this email already exists' });
    const passwordHash = await hashPassword(body.password);
    const result = await db.transaction(async (tx) => {
      const [company] = await tx.insert(companies).values({ name: body.companyName }).returning({ id: companies.id });
      const [user] = await tx.insert(users).values({ companyId: company!.id, email: body.email, name: body.name, passwordHash }).returning({ id: users.id });
      return { companyId: company!.id, userId: user!.id };
    });
    const token = await createSessionToken(result.userId, result.companyId, config.jwtSecret);
    return c.json({ token }, 201);
  });

  app.post('/auth/login', async (c) => {
    if (!loginLimiter(clientKey(c))) throw new HTTPException(429, { message: 'Too many attempts. Try again in 15 minutes.' });
    const body = parseBody(loginSchema, await readJson(c));
    const [user] = await db.select().from(users).where(eq(users.email, body.email)).limit(1);
    // Same message whether the email or the password is wrong, so emails can't be discovered.
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw new HTTPException(401, { message: 'Email or password is incorrect' });
    }
    const token = await createSessionToken(user.id, user.companyId, config.jwtSecret);
    return c.json({ token });
  });

  app.post('/demo', async (c) => {
    if (!demoLimiter(clientKey(c))) throw new HTTPException(429, { message: 'Too many sample companies from your network. Try again later.' });
    const { companyId, userId } = await createDemoCompany(db, deps.today());
    const token = await createSessionToken(userId, companyId, config.jwtSecret, undefined, 24 * 3600);
    return c.json({ token }, 201);
  });

  app.post('/internal/run-reminders', async (c) => {
    if (!config.cronSecret || c.req.header('x-cron-secret') !== config.cronSecret) throw new HTTPException(401, { message: 'Unauthorized' });
    const summary = await runReminders(db, deps.mailer, deps.today(), config.appUrl);
    const removedDemos = await deleteExpiredDemos(db);
    return c.json({ ...summary, removedDemos });
  });

  // ---------- Signed in ----------
  const authed = new Hono<Env>();
  authed.use('*', async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const claims = token ? await readSessionToken(token, config.jwtSecret) : null;
    if (!claims) throw new HTTPException(401, { message: 'Please sign in' });
    c.set('userId', claims.sub);
    c.set('companyId', claims.cid);
    await next();
  });

  /** Loads a document only if it belongs to the signed-in company. */
  async function loadOwnDocument(c: Context<Env>, id: string): Promise<DocRow> {
    if (!z.uuid().safeParse(id).success) throw new HTTPException(404, { message: 'Document not found' });
    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.companyId, c.get('companyId'))))
      .limit(1);
    if (!doc) throw new HTTPException(404, { message: 'Document not found' });
    return doc;
  }

  authed.get('/me', async (c) => {
    const [row] = await db
      .select({ name: users.name, email: users.email, companyName: companies.name, isDemo: companies.isDemo, demoExpiresAt: companies.demoExpiresAt })
      .from(users)
      .innerJoin(companies, eq(companies.id, users.companyId))
      .where(eq(users.id, c.get('userId')))
      .limit(1);
    if (!row) throw new HTTPException(401, { message: 'Please sign in' });
    return c.json({
      user: { name: row.name, email: row.isDemo ? null : row.email },
      company: { name: row.companyName, isDemo: row.isDemo, demoExpiresAt: row.demoExpiresAt },
      today: deps.today(),
      features: { email: deps.mailer !== null, realOcr: deps.ocr.name !== 'dev' },
    });
  });

  authed.get('/documents', async (c) => {
    const rows = await db.select().from(documents).where(eq(documents.companyId, c.get('companyId'))).orderBy(asc(documents.expiresOn));
    const today = deps.today();
    return c.json({ documents: rows.map((d) => serializeDocument(d, today)), today });
  });

  authed.get('/dashboard', async (c) => {
    const rows = await db.select().from(documents).where(eq(documents.companyId, c.get('companyId'))).orderBy(asc(documents.expiresOn));
    const today = deps.today();
    const docs = rows.map((d) => serializeDocument(d, today));
    const counts = { expired: 0, due_30: 0, due_90: 0, ok: 0 };
    for (const d of docs) counts[d.status.band]++;
    return c.json({
      today,
      counts,
      attention: docs.filter((d) => d.status.band !== 'ok'),
      total: docs.length,
    });
  });

  authed.post('/documents', async (c) => {
    const body = parseBody(createDocSchema, await readJson(c));
    const today = deps.today();
    if (body.graceDays !== undefined && body.graceDays !== null && !EXPIRY_RULES[body.type].graceDayOptions.includes(body.graceDays)) {
      throw new HTTPException(400, { message: 'graceDays: not an option for this document type' });
    }
    const [doc] = await db
      .insert(documents)
      .values({
        companyId: c.get('companyId'),
        type: body.type,
        holderName: body.holderName,
        expiresOn: body.expiresOn,
        graceDays: body.graceDays ?? null,
        maskedNumber: body.documentNumber ? maskDocumentNumber(body.documentNumber) : null,
        source: body.source,
        addedOn: today,
        recipients: body.recipients ?? [],
        reminderOffsets: body.reminderOffsets ?? [...DEFAULT_REMINDER_OFFSETS],
        notes: body.notes ?? null,
      })
      .returning();
    await db.insert(documentEvents).values({
      documentId: doc!.id,
      kind: body.source === 'scan' ? 'scanned' : 'added',
      detail: body.source === 'scan' ? 'Scanned and confirmed · image deleted after reading' : 'Added manually',
    });
    return c.json({ document: serializeDocument(doc!, today) }, 201);
  });

  authed.get('/documents/:id', async (c) => {
    const doc = await loadOwnDocument(c, c.req.param('id'));
    const today = deps.today();
    const logged = await db
      .select({ offsetDays: reminderLog.offsetDays })
      .from(reminderLog)
      .where(and(eq(reminderLog.documentId, doc.id), eq(reminderLog.expiresOn, doc.expiresOn)));
    const plan = planReminders(
      { expiresOn: parseISODate(doc.expiresOn), addedOn: parseISODate(doc.addedOn), offsets: doc.reminderOffsets, handledOffsets: new Set(logged.map((l) => l.offsetDays)) },
      today,
    );
    const history = await db
      .select({ kind: documentEvents.kind, detail: documentEvents.detail, at: documentEvents.createdAt })
      .from(documentEvents)
      .where(eq(documentEvents.documentId, doc.id))
      .orderBy(desc(documentEvents.createdAt))
      .limit(50);
    return c.json({ document: serializeDocument(doc, today), reminders: plan, history });
  });

  authed.patch('/documents/:id', async (c) => {
    const doc = await loadOwnDocument(c, c.req.param('id'));
    const body = parseBody(updateDocSchema, await readJson(c));
    if (body.graceDays !== undefined && body.graceDays !== null) {
      const type = isDocumentType(doc.type) ? doc.type : 'other';
      if (!EXPIRY_RULES[type].graceDayOptions.includes(body.graceDays)) throw new HTTPException(400, { message: 'graceDays: not an option for this document type' });
    }
    const changes: Partial<typeof documents.$inferInsert> = { updatedAt: new Date() };
    if (body.holderName !== undefined) changes.holderName = body.holderName;
    if (body.expiresOn !== undefined) changes.expiresOn = body.expiresOn;
    if (body.graceDays !== undefined) changes.graceDays = body.graceDays;
    if (body.recipients !== undefined) changes.recipients = [...new Set(body.recipients)];
    if (body.reminderOffsets !== undefined) changes.reminderOffsets = [...new Set(body.reminderOffsets)].sort((a, b) => b - a);
    if (body.notes !== undefined) changes.notes = body.notes;
    const [updated] = await db.update(documents).set(changes).where(eq(documents.id, doc.id)).returning();
    const what = Object.keys(body).map((k) => ({ holderName: 'holder', expiresOn: 'expiry date', graceDays: 'grace period', recipients: 'reminder recipients', reminderOffsets: 'reminder schedule', notes: 'notes' })[k] ?? k);
    await db.insert(documentEvents).values({ documentId: doc.id, kind: 'edited', detail: `Updated ${what.join(', ')}` });
    return c.json({ document: serializeDocument(updated!, deps.today()) });
  });

  authed.post('/documents/:id/renew', async (c) => {
    const doc = await loadOwnDocument(c, c.req.param('id'));
    const body = parseBody(renewSchema, await readJson(c));
    if (body.newExpiresOn <= doc.expiresOn) throw new HTTPException(400, { message: 'newExpiresOn: the new expiry date must be after the current one' });
    const today = deps.today();
    // addedOn moves to today so reminders for the new cycle start fresh.
    const [updated] = await db
      .update(documents)
      .set({ expiresOn: body.newExpiresOn, addedOn: today, updatedAt: new Date() })
      .where(eq(documents.id, doc.id))
      .returning();
    await db.insert(documentEvents).values({ documentId: doc.id, kind: 'renewed', detail: `Renewed · new expiry ${body.newExpiresOn}` });
    return c.json({ document: serializeDocument(updated!, today) });
  });

  authed.delete('/documents/:id', async (c) => {
    const doc = await loadOwnDocument(c, c.req.param('id'));
    await db.delete(documents).where(eq(documents.id, doc.id));
    return c.body(null, 204);
  });

  authed.post('/scan', bodyLimit({ maxSize: MAX_UPLOAD_BYTES + 64 * 1024, onError: (c) => c.json({ error: 'The file is larger than 4 MB. Try a smaller photo.' }, 413) }), async (c) => {
    const companyId = c.get('companyId');
    const form = await c.req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) throw new HTTPException(400, { message: 'Attach a photo or PDF as "file"' });
    if (!ALLOWED_UPLOAD_TYPES.has(file.type)) throw new HTTPException(415, { message: 'Use a JPG, PNG, HEIC or PDF file' });
    if (file.size > MAX_UPLOAD_BYTES) throw new HTTPException(413, { message: 'The file is larger than 4 MB. Try a smaller photo.' });

    const today = deps.today();
    const [company] = await db.select({ isDemo: companies.isDemo }).from(companies).where(eq(companies.id, companyId)).limit(1);
    const dailyLimit = company?.isDemo ? config.scanDailyLimitDemo : config.scanDailyLimit;
    const monthStart = `${today.slice(0, 8)}01`;
    const [monthly] = await db.select({ total: sql<number>`coalesce(sum(${scanUsage.count}), 0)::int` }).from(scanUsage).where(gte(scanUsage.day, monthStart));
    const [daily] = await db.select({ count: scanUsage.count }).from(scanUsage).where(and(eq(scanUsage.companyId, companyId), eq(scanUsage.day, today)));
    if ((monthly?.total ?? 0) >= config.scanMonthlyLimit) {
      throw new HTTPException(429, { message: 'Scanning is paused until next month (free OCR limit reached). You can still add documents by typing the date.' });
    }
    if ((daily?.count ?? 0) >= dailyLimit) {
      throw new HTTPException(429, { message: `You've used today's ${dailyLimit} scans. You can still add documents by typing the date.` });
    }
    // Count the scan before calling OCR so parallel requests can't exceed the limit.
    await db
      .insert(scanUsage)
      .values({ companyId, day: today, count: 1 })
      .onConflictDoUpdate({ target: [scanUsage.companyId, scanUsage.day], set: { count: sql`${scanUsage.count} + 1` } });

    let text: string;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      text = await deps.ocr.readText(bytes, file.type);
    } catch (err) {
      if (err instanceof OcrQuotaError) throw new HTTPException(429, { message: 'Scanning is busy right now. Try again in a minute, or type the date.' });
      console.error('OCR failed', err);
      throw new HTTPException(502, { message: "We couldn't read that file. Try a sharper photo, or type the date." });
    }
    // The file and its text are not stored anywhere: only the suggestion is returned.
    const best = guessExpiryDate(text);
    const candidates = findDateCandidates(text).map(({ date, raw, confidence }) => ({ date, raw, confidence }));
    return c.json({ provider: deps.ocr.name, suggestion: best ? { date: best.date, raw: best.raw, confidence: best.confidence } : null, candidates });
  });

  app.route('/', authed);
  return app;
}
