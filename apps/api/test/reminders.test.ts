import { afterEach, describe, expect, it } from 'vitest';
import { parseISODate } from '@renewly/core';
import { setup } from './helpers.ts';
import { buildReminderEmail } from '../src/services/reminders.ts';

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const runner = (c: NonNullable<typeof ctx>) => c.call('POST', '/internal/run-reminders', { headers: { 'x-cron-secret': 'cron-secret' } });

describe('reminder runner', () => {
  it('is protected by the cron secret', async () => {
    ctx = await setup();
    expect((await ctx.call('POST', '/internal/run-reminders')).status).toBe(401);
    expect((await ctx.call('POST', '/internal/run-reminders', { headers: { 'x-cron-secret': 'wrong' } })).status).toBe(401);
  });

  it('emails on the right day, once, then the next one later', async () => {
    ctx = await setup({ today: '2026-11-01' });
    const token = await ctx.signup();
    await ctx.call('POST', '/documents', {
      token,
      json: { type: 'residence_visa', holderName: 'Ravi Menon', expiresOn: '2026-12-09', source: 'manual', recipients: ['hr@acme.example', 'ravi@acme.example'] },
    });

    // 30-day reminder is on 9 Nov. Nothing before that.
    expect((await runner(ctx)).body.sent).toBe(0);

    ctx.clock.today = parseISODate('2026-11-09');
    expect((await runner(ctx)).body.sent).toBe(1);
    expect(ctx.mailer.sent[0]!.to).toEqual(['hr@acme.example', 'ravi@acme.example']);
    expect(ctx.mailer.sent[0]!.subject).toContain('Residence visa for Ravi Menon');

    // Running again the same day sends nothing new.
    expect((await runner(ctx)).body.sent).toBe(0);
    expect(ctx.mailer.sent).toHaveLength(1);

    ctx.clock.today = parseISODate('2026-12-02');
    expect((await runner(ctx)).body.sent).toBe(1);
    expect(ctx.mailer.sent).toHaveLength(2);
  });

  it('retries a reminder whose email failed', async () => {
    ctx = await setup({ today: '2026-12-02' });
    const token = await ctx.signup();
    await ctx.call('POST', '/documents', { token, json: { type: 'passport', holderName: 'A', expiresOn: '2026-12-09', source: 'manual', recipients: ['a@acme.example'] } });
    const original = ctx.mailer.send.bind(ctx.mailer);
    ctx.mailer.send = async () => {
      throw new Error('SMTP down');
    };
    expect((await runner(ctx)).body.failed).toBe(1);
    ctx.mailer.send = original;
    expect((await runner(ctx)).body.sent).toBe(1);
  });

  it('logs a missed reminder when nobody is set to receive it', async () => {
    ctx = await setup({ today: '2026-12-02' });
    const token = await ctx.signup();
    const id = (await ctx.call('POST', '/documents', { token, json: { type: 'passport', holderName: 'A', expiresOn: '2026-12-09', source: 'manual' } })).body.document.id;
    const res = await runner(ctx);
    expect(res.body.sent).toBe(0);
    expect(ctx.mailer.sent).toHaveLength(0);
    const history = (await ctx.call('GET', `/documents/${id}`, { token })).body.history;
    expect(history[0].kind).toBe('reminder_missed');
  });

  it('without email set up, records due reminders honestly instead of claiming they were sent', async () => {
    ctx = await setup({ today: '2026-12-02', noEmail: true });
    const token = await ctx.signup();
    const id = (await ctx.call('POST', '/documents', { token, json: { type: 'passport', holderName: 'A', expiresOn: '2026-12-09', source: 'manual', recipients: ['a@acme.example'] } })).body.document.id;
    const res = await runner(ctx);
    expect(res.body.sent).toBe(0);
    expect(res.body.notEmailed).toBe(1);
    const detail = (await ctx.call('GET', `/documents/${id}`, { token })).body;
    expect(detail.history[0].kind).toBe('reminder_due');
    expect(detail.history[0].detail).toContain('email not set up');
    expect((await ctx.call('GET', '/me', { token })).body.features.email).toBe(false);
    // Still recorded once only.
    expect((await runner(ctx)).body.notEmailed).toBe(0);
  });

  it('never emails sample companies', async () => {
    ctx = await setup();
    await ctx.call('POST', '/demo');
    ctx.clock.today = parseISODate('2026-12-02');
    await runner(ctx);
    expect(ctx.mailer.sent).toHaveLength(0);
  });
});

describe('buildReminderEmail', () => {
  it('states the fine start date and escapes HTML', () => {
    const email = buildReminderEmail(
      { type: 'residence_visa', holderName: '<script>x</script>', expiresOn: parseISODate('2026-12-09'), graceDays: null },
      parseISODate('2026-12-02'),
      'https://renewly.test',
    );
    expect(email.text).toContain('fines start on 09 Jan 2027');
    expect(email.text).toContain('7 days left');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });
});
