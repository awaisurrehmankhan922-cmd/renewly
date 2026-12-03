import { sql } from 'drizzle-orm';
import { boolean, date, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

/**
 * Keep this file in sync with migrations/*.sql. The test suite runs the SQL
 * migrations and then queries through this schema, so any mismatch fails CI.
 */

export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  name: text('name').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  demoExpiresAt: timestamp('demo_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  holderName: text('holder_name').notNull(),
  expiresOn: date('expires_on', { mode: 'string' }).notNull(),
  graceDays: integer('grace_days'),
  maskedNumber: text('masked_number'),
  source: text('source').notNull(), // 'scan' | 'manual'
  addedOn: date('added_on', { mode: 'string' }).notNull(),
  reminderOffsets: integer('reminder_offsets').array().notNull().default(sql`'{90,30,7,0}'`),
  recipients: text('recipients').array().notNull().default(sql`'{}'`),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row per reminder per expiry cycle; the unique key makes sending idempotent. */
export const reminderLog = pgTable(
  'reminder_log',
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
    expiresOn: date('expires_on', { mode: 'string' }).notNull(),
    offsetDays: integer('offset_days').notNull(),
    status: text('status').notNull(), // 'sent' | 'skipped' | 'demo' | 'no_recipients' | 'not_emailed'
    recipientCount: integer('recipient_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('reminder_once').on(t.documentId, t.expiresOn, t.offsetDays)],
);

export const documentEvents = pgTable('document_events', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // 'added' | 'scanned' | 'edited' | 'renewed' | 'reminder_sent' | 'reminder_missed' | 'reminder_due'
  detail: text('detail').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Counts OCR pages per company per day, to stay inside the free OCR tier. */
export const scanUsage = pgTable(
  'scan_usage',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.day] })],
);
