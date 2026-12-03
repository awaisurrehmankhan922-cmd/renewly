import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import {
  EXPIRY_RULES,
  describeDaysLeft,
  diffDays,
  formatDisplayDate,
  getStatus,
  isDocumentType,
  parseISODate,
  planReminders,
  type ISODate,
} from '@renewly/core';
import type { Db } from '../db/client.ts';
import { companies, documentEvents, documents, reminderLog } from '../db/schema.ts';
import type { Mailer } from './mailer.ts';

export interface RunSummary {
  checked: number;
  sent: number;
  demo: number;
  skipped: number;
  failed: number;
  /** Reminders that came due while email is not configured. */
  notEmailed: number;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function buildReminderEmail(doc: { type: string; holderName: string; expiresOn: ISODate; graceDays: number | null }, today: ISODate, appUrl: string) {
  const type = isDocumentType(doc.type) ? doc.type : 'other';
  const rule = EXPIRY_RULES[type];
  const status = getStatus({ type, expiresOn: doc.expiresOn, graceDays: doc.graceDays }, today);
  const when = describeDaysLeft(status.daysLeft);
  const subject = `${rule.label} for ${doc.holderName}: ${status.daysLeft >= 0 ? `expires ${formatDisplayDate(doc.expiresOn)}` : 'has expired'}`;
  const lines = [
    `${rule.label} · ${doc.holderName}`,
    `Expiry date: ${formatDisplayDate(doc.expiresOn)} (${when.toLowerCase()})`,
  ];
  if (status.finesStartOn) lines.push(`If not renewed, fines start on ${formatDisplayDate(status.finesStartOn)}. ${rule.fineSummary ?? ''}`.trim());
  else if (rule.fineSummary) lines.push(rule.fineSummary);
  lines.push('', `Open Renewly: ${appUrl}`);
  const text = lines.join('\n');
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#16181B">${lines
    .filter((l) => l !== '')
    .map((l) => `<p style="margin:0 0 8px">${escapeHtml(l)}</p>`)
    .join('')}</div>`;
  return { subject, text, html };
}

/**
 * Sends every reminder that is due today. Safe to run more than once a day:
 * the reminder_log unique key means each reminder is claimed exactly once,
 * even if two runs overlap.
 */
export async function runReminders(db: Db, mailer: Mailer | null, today: ISODate, appUrl: string): Promise<RunSummary> {
  const summary: RunSummary = { checked: 0, sent: 0, demo: 0, skipped: 0, failed: 0, notEmailed: 0 };
  // Only documents within the reminder window (up to 365 days ahead, and up to the expiry day itself).
  const rows = await db
    .select({ doc: documents, isDemo: companies.isDemo })
    .from(documents)
    .innerJoin(companies, eq(companies.id, documents.companyId))
    .where(and(or(isNull(companies.demoExpiresAt), gt(companies.demoExpiresAt, new Date()))));

  for (const { doc, isDemo } of rows) {
    const expiresOn = parseISODate(doc.expiresOn);
    if (diffDays(today, expiresOn) < 0 || diffDays(today, expiresOn) > 365) continue;
    summary.checked++;

    const logged = await db
      .select({ offsetDays: reminderLog.offsetDays })
      .from(reminderLog)
      .where(and(eq(reminderLog.documentId, doc.id), eq(reminderLog.expiresOn, doc.expiresOn)));
    const plan = planReminders(
      { expiresOn, addedOn: parseISODate(doc.addedOn), offsets: doc.reminderOffsets, handledOffsets: new Set(logged.map((l) => l.offsetDays)) },
      today,
    );

    for (const item of plan) {
      if (item.state !== 'due' && item.state !== 'skipped') continue;
      const status =
        item.state === 'skipped' ? 'skipped' : isDemo ? 'demo' : mailer === null ? 'not_emailed' : doc.recipients.length === 0 ? 'no_recipients' : 'sent';
      // Claim the reminder first; if another run already claimed it, the insert does nothing.
      const claimed = await db
        .insert(reminderLog)
        .values({ documentId: doc.id, expiresOn: doc.expiresOn, offsetDays: item.offsetDays, status, recipientCount: doc.recipients.length })
        .onConflictDoNothing()
        .returning({ id: reminderLog.id });
      if (claimed.length === 0) continue;

      if (status === 'skipped') {
        summary.skipped++;
        continue;
      }
      if (status === 'demo') {
        // Sample companies use example addresses, so nothing is emailed for them.
        summary.demo++;
        await db.insert(documentEvents).values({ documentId: doc.id, kind: 'reminder_sent', detail: `${item.offsetDays}-day reminder (sample, not emailed)` });
        continue;
      }
      if (status === 'not_emailed' || mailer === null) {
        // Email isn't set up on this server: record the reminder honestly instead of claiming it was sent.
        summary.notEmailed++;
        await db.insert(documentEvents).values({ documentId: doc.id, kind: 'reminder_due', detail: `${item.offsetDays === 0 ? 'Expiry-day' : `${item.offsetDays}-day`} reminder is due (shown in the app; email not set up)` });
        continue;
      }
      if (status === 'no_recipients') {
        summary.skipped++;
        await db.insert(documentEvents).values({ documentId: doc.id, kind: 'reminder_missed', detail: `${item.offsetDays}-day reminder not sent: nobody is set to receive it` });
        continue;
      }
      try {
        await mailer.send({ to: doc.recipients, ...buildReminderEmail({ ...doc, expiresOn }, today, appUrl) });
        summary.sent++;
        await db.insert(documentEvents).values({
          documentId: doc.id,
          kind: 'reminder_sent',
          detail: `${item.offsetDays === 0 ? 'Expiry-day' : `${item.offsetDays}-day`} reminder sent to ${doc.recipients.length} ${doc.recipients.length === 1 ? 'person' : 'people'}`,
        });
      } catch {
        // Release the claim so the next run retries this reminder.
        summary.failed++;
        await db.delete(reminderLog).where(and(eq(reminderLog.documentId, doc.id), eq(reminderLog.expiresOn, doc.expiresOn), eq(reminderLog.offsetDays, item.offsetDays)));
      }
    }
  }
  return summary;
}

/** Deletes sample companies whose 24 hours are up (cascade removes their data). */
export async function deleteExpiredDemos(db: Db, now = new Date()): Promise<number> {
  const removed = await db
    .delete(companies)
    .where(and(eq(companies.isDemo, true), lt(companies.demoExpiresAt, now)))
    .returning({ id: companies.id });
  return removed.length;
}
