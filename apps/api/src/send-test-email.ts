/**
 * Sends one sample reminder email using the Gmail settings in apps/api/.env.
 *   npm run test-email -w @renewly/api -- you@example.com
 */
import { addDays, todayIn } from '@renewly/core';
import { SmtpMailer } from './services/mailer.ts';
import { buildReminderEmail } from './services/reminders.ts';

const to = process.argv[2];
const user = process.env.GMAIL_USER;
const pass = process.env.GMAIL_APP_PASSWORD;

if (!to || !to.includes('@')) {
  console.error('Usage: npm run test-email -w @renewly/api -- you@example.com');
  process.exit(1);
}
if (!user || !pass) {
  console.error('GMAIL_USER and GMAIL_APP_PASSWORD must be set in apps/api/.env');
  process.exit(1);
}

const today = todayIn();
const email = buildReminderEmail({ type: 'residence_visa', holderName: 'Test Person', expiresOn: addDays(today, 7), graceDays: null }, today, process.env.APP_URL ?? 'http://localhost:5173');

try {
  await new SmtpMailer(user, pass).send({ to: [to], ...email, subject: `[Test] ${email.subject}` });
  console.log(`Sent a test reminder to ${to}. Check the inbox (and the spam folder, the first time).`);
} catch (err) {
  console.error('Sending failed:', err instanceof Error ? err.message : err);
  console.error('Check that 2-Step Verification is on and that GMAIL_APP_PASSWORD is the 16-letter app password.');
  process.exit(1);
}
