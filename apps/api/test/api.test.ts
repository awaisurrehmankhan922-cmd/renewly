import { afterEach, describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const visa = { type: 'residence_visa', holderName: 'Ravi Menon', expiresOn: '2026-12-09', source: 'manual', recipients: ['hr@acme.example'] };

describe('auth', () => {
  it('signs up, signs in and rejects a wrong password with a neutral message', async () => {
    ctx = await setup();
    await ctx.signup('a@acme.example');
    const ok = await ctx.call('POST', '/auth/login', { json: { email: 'A@ACME.example', password: 'correct horse battery' } });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTypeOf('string');
    const bad = await ctx.call('POST', '/auth/login', { json: { email: 'a@acme.example', password: 'nope' } });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Email or password is incorrect');
    const unknown = await ctx.call('POST', '/auth/login', { json: { email: 'nobody@acme.example', password: 'nope' } });
    expect(unknown.body.error).toBe(bad.body.error);
  });

  it('refuses duplicate emails and short passwords', async () => {
    ctx = await setup();
    await ctx.signup('a@acme.example');
    const dup = await ctx.call('POST', '/auth/signup', { json: { name: 'X', companyName: 'Y', email: 'a@acme.example', password: 'long enough pw' } });
    expect(dup.status).toBe(409);
    const short = await ctx.call('POST', '/auth/signup', { json: { name: 'X', companyName: 'Y', email: 'b@acme.example', password: 'short' } });
    expect(short.status).toBe(400);
    expect(short.body.error).toMatch(/password/);
  });

  it('requires a valid token', async () => {
    ctx = await setup();
    expect((await ctx.call('GET', '/documents')).status).toBe(401);
    expect((await ctx.call('GET', '/documents', { token: 'garbage' })).status).toBe(401);
  });
});

describe('documents', () => {
  it('creates a document with computed status, masked number and history', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    const created = await ctx.call('POST', '/documents', { token, json: { ...visa, documentNumber: '784-1990-1234567-1' } });
    expect(created.status).toBe(201);
    const doc = created.body.document;
    expect(doc.maskedNumber).toBe('•••• 5671');
    expect(doc.status).toEqual({ band: 'due_30', daysLeft: 6, finesStartOn: '2027-01-09', inGracePeriod: false });
    expect(doc.fine.summary).toMatch(/AED 50/);

    const detail = await ctx.call('GET', `/documents/${doc.id}`, { token });
    expect(detail.body.reminders.map((r: { offsetDays: number; state: string }) => [r.offsetDays, r.state])).toEqual([
      [90, 'not_applicable'],
      [30, 'not_applicable'],
      [7, 'not_applicable'],
      [0, 'scheduled'],
    ]);
    expect(detail.body.history[0].kind).toBe('added');
  });

  it('never stores the full document number', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    await ctx.call('POST', '/documents', { token, json: { ...visa, documentNumber: '784-1990-1234567-1' } });
    const raw = await ctx.pg.query<{ masked_number: string }>('select masked_number from documents');
    expect(JSON.stringify(raw.rows)).not.toContain('1234567');
  });

  it('validates input', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    expect((await ctx.call('POST', '/documents', { token, json: { ...visa, expiresOn: '2026-02-30' } })).status).toBe(400);
    expect((await ctx.call('POST', '/documents', { token, json: { ...visa, type: 'spaceship' } })).status).toBe(400);
    expect((await ctx.call('POST', '/documents', { token, json: { ...visa, graceDays: 45 } })).status).toBe(400);
    expect((await ctx.call('POST', '/documents', { token, json: { ...visa, recipients: ['not-an-email'] } })).status).toBe(400);
    expect((await ctx.call('POST', '/documents', { token, body: '{bad json', headers: { 'content-type': 'application/json' } })).status).toBe(400);
  });

  it('one company can never see or change another company\'s documents', async () => {
    ctx = await setup();
    const alice = await ctx.signup('alice@a.example', 'A LLC');
    const bob = await ctx.signup('bob@b.example', 'B LLC');
    const { body } = await ctx.call('POST', '/documents', { token: alice, json: visa });
    const id = body.document.id;

    expect((await ctx.call('GET', `/documents/${id}`, { token: bob })).status).toBe(404);
    expect((await ctx.call('PATCH', `/documents/${id}`, { token: bob, json: { holderName: 'Hacked' } })).status).toBe(404);
    expect((await ctx.call('POST', `/documents/${id}/renew`, { token: bob, json: { newExpiresOn: '2028-12-09' } })).status).toBe(404);
    expect((await ctx.call('DELETE', `/documents/${id}`, { token: bob })).status).toBe(404);
    expect((await ctx.call('GET', '/documents', { token: bob })).body.documents).toHaveLength(0);
    expect((await ctx.call('GET', `/documents/${id}`, { token: alice })).body.document.holderName).toBe('Ravi Menon');
  });

  it('updates, renews (new expiry must be later) and deletes', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    const id = (await ctx.call('POST', '/documents', { token, json: visa })).body.document.id;

    const patched = await ctx.call('PATCH', `/documents/${id}`, { token, json: { graceDays: 90, recipients: ['x@acme.example', 'x@acme.example'] } });
    expect(patched.body.document.recipients).toEqual(['x@acme.example']);
    expect(patched.body.document.status.finesStartOn).toBe('2027-03-10');

    expect((await ctx.call('POST', `/documents/${id}/renew`, { token, json: { newExpiresOn: '2026-12-01' } })).status).toBe(400);
    const renewed = await ctx.call('POST', `/documents/${id}/renew`, { token, json: { newExpiresOn: '2028-12-09' } });
    expect(renewed.body.document.status.band).toBe('ok');

    const history = (await ctx.call('GET', `/documents/${id}`, { token })).body.history.map((h: { kind: string }) => h.kind);
    expect(history).toEqual(expect.arrayContaining(['added', 'edited', 'renewed']));

    expect((await ctx.call('DELETE', `/documents/${id}`, { token })).status).toBe(204);
    expect((await ctx.call('GET', `/documents/${id}`, { token })).status).toBe(404);
  });

  it('dashboard counts documents per band', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    for (const expiresOn of ['2026-11-26', '2026-12-09', '2027-02-01', '2028-01-01']) {
      await ctx.call('POST', '/documents', { token, json: { ...visa, expiresOn } });
    }
    const dash = await ctx.call('GET', '/dashboard', { token });
    expect(dash.body.counts).toEqual({ expired: 1, due_30: 1, due_90: 1, ok: 1 });
    expect(dash.body.attention).toHaveLength(3);
  });
});

describe('sample company', () => {
  it('creates a private, realistic sample relative to today', async () => {
    ctx = await setup();
    const res = await ctx.call('POST', '/demo');
    expect(res.status).toBe(201);
    const me = await ctx.call('GET', '/me', { token: res.body.token });
    expect(me.body.company.isDemo).toBe(true);
    const dash = await ctx.call('GET', '/dashboard', { token: res.body.token });
    expect(dash.body.counts.expired).toBe(1);
    expect(dash.body.counts.due_30).toBe(3);
    expect(dash.body.total).toBe(9);
    // A second visitor gets a separate company.
    const other = await ctx.call('POST', '/demo');
    expect((await ctx.call('GET', '/documents', { token: other.body.token })).body.documents.map((d: { id: string }) => d.id)).not.toContain(dash.body.attention[0].id);
  });
});

describe('scan', () => {
  function upload(type = 'image/jpeg', size = 1000) {
    const form = new FormData();
    form.set('file', new File([new Uint8Array(size)], 'visa.jpg', { type }));
    return form;
  }

  it('returns a suggested expiry date and does not store the file', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    const res = await ctx.call('POST', '/scan', { token, body: upload() });
    expect(res.status).toBe(200);
    expect(res.body.suggestion.date).toBe('2026-12-09');
    expect(res.body.provider).toBe('dev');
    const tables = await ctx.pg.query<{ c: number }>("select count(*)::int as c from information_schema.columns where table_schema = 'public' and data_type = 'bytea'");
    expect(tables.rows[0]!.c).toBe(0);
  });

  it('rejects wrong file types and enforces the daily scan limit', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    expect((await ctx.call('POST', '/scan', { token, body: upload('text/plain') })).status).toBe(415);
    expect((await ctx.call('POST', '/scan', { token, body: upload() })).status).toBe(200);
    expect((await ctx.call('POST', '/scan', { token, body: upload() })).status).toBe(200);
    const third = await ctx.call('POST', '/scan', { token, body: upload() });
    expect(third.status).toBe(429);
    expect(third.body.error).toMatch(/typing the date/);
  });

  it('rejects files over 4 MB', async () => {
    ctx = await setup();
    const token = await ctx.signup();
    expect((await ctx.call('POST', '/scan', { token, body: upload('image/jpeg', 4 * 1024 * 1024 + 1) })).status).toBe(413);
  });
});
