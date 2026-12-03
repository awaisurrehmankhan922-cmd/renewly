import { addDays, type DocumentType, type ISODate } from '@renewly/core';
import { companies, documentEvents, documents, reminderLog, users } from '../db/schema.ts';
import type { Db } from '../db/client.ts';
import { hashPassword } from '../lib/auth.ts';
import { randomBytes } from 'node:crypto';

/**
 * Creates a private sample company for one visitor. Dates are relative to
 * today, so the sample always shows one expired visa, a few due soon and the
 * rest healthy — however long after launch someone opens it.
 */
const SAMPLE: { type: DocumentType; holder: string; daysFromToday: number; masked: string | null; source: 'scan' | 'manual'; addedDaysAgo: number }[] = [
  { type: 'residence_visa', holder: 'Omar Khalid', daysFromToday: -7, masked: '•••• 2219', source: 'scan', addedDaysAgo: 300 },
  { type: 'residence_visa', holder: 'Ravi Menon', daysFromToday: 6, masked: '•••• 4471', source: 'scan', addedDaysAgo: 184 },
  { type: 'trade_licence', holder: 'Company', daysFromToday: 12, masked: null, source: 'manual', addedDaysAgo: 200 },
  { type: 'emirates_id', holder: 'Sara Haddad', daysFromToday: 26, masked: '•••• 9038', source: 'scan', addedDaysAgo: 150 },
  { type: 'tenancy_contract', holder: 'Company', daysFromToday: 46, masked: null, source: 'scan', addedDaysAgo: 320 },
  { type: 'passport', holder: 'Ravi Menon', daysFromToday: 64, masked: '•••• 7752', source: 'scan', addedDaysAgo: 120 },
  { type: 'residence_visa', holder: 'Sara Haddad', daysFromToday: 81, masked: '•••• 1306', source: 'scan', addedDaysAgo: 90 },
  { type: 'emirates_id', holder: 'Omar Khalid', daysFromToday: 140, masked: '•••• 5520', source: 'scan', addedDaysAgo: 60 },
  { type: 'passport', holder: 'Sara Haddad', daysFromToday: 410, masked: '•••• 8841', source: 'scan', addedDaysAgo: 40 },
];

export const DEMO_HOURS = 24;

export async function createDemoCompany(db: Db, today: ISODate): Promise<{ companyId: string; userId: string }> {
  return db.transaction(async (tx) => {
    const [company] = await tx
      .insert(companies)
      .values({ name: 'Al Noor Trading LLC (sample)', isDemo: true, demoExpiresAt: new Date(Date.now() + DEMO_HOURS * 3600_000) })
      .returning({ id: companies.id });
    const companyId = company!.id;
    const [user] = await tx
      .insert(users)
      .values({
        companyId,
        email: `demo-${randomBytes(8).toString('hex')}@sample.renewly.invalid`,
        name: 'Sample visitor',
        // Random password nobody knows: the demo is entered with a token, never a password.
        passwordHash: await hashPassword(randomBytes(24).toString('base64')),
      })
      .returning({ id: users.id });

    for (const s of SAMPLE) {
      const expiresOn = addDays(today, s.daysFromToday);
      const addedOn = addDays(today, -s.addedDaysAgo);
      const [doc] = await tx
        .insert(documents)
        .values({
          companyId,
          type: s.type,
          holderName: s.holder,
          expiresOn,
          maskedNumber: s.masked,
          source: s.source,
          addedOn,
          recipients: ['hr@alnoortrading.example'],
        })
        .returning({ id: documents.id });
      await tx.insert(documentEvents).values({
        documentId: doc!.id,
        kind: s.source === 'scan' ? 'scanned' : 'added',
        detail: s.source === 'scan' ? 'Scanned · image deleted after reading' : 'Added manually',
        createdAt: new Date(`${addedOn}T09:00:00+04:00`),
      });
      // Past reminders appear as already handled, so the history looks like a real account.
      for (const offset of [90, 30, 7, 0]) {
        const sendOn = addDays(expiresOn, -offset);
        if (sendOn < today && sendOn >= addedOn) {
          await tx.insert(reminderLog).values({ documentId: doc!.id, expiresOn, offsetDays: offset, status: 'demo', recipientCount: 1, createdAt: new Date(`${sendOn}T09:00:00+04:00`) });
        }
      }
    }
    return { companyId, userId: user!.id };
  });
}
