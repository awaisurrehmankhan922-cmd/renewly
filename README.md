# Renewly

Track every UAE residence visa, Emirates ID, passport, trade licence and tenancy contract in one place. Scan a document, confirm the expiry date, and the right people get reminders at 90, 30 and 7 days before it expires, and on the day itself.

> Status: in active development. The rules engine and the REST API are built and tested; the web app is next.

## Why

Missed renewals in the UAE are costly. A residence visa that expires starts a grace period (30 days for most permits, longer for some categories), after which overstay fines of AED 50 per day apply. Small businesses often track dozens of these dates in spreadsheets.

## Design decisions

- **Dates are calendar days, not timestamps.** Expiry dates are stored as `YYYY-MM-DD` and "today" is computed in the `Asia/Dubai` timezone, which avoids the classic off-by-one bug when a server runs in UTC.
- **OCR suggests, the user confirms.** The scanner proposes an expiry date with a confidence score; nothing is scheduled until a person confirms it.
- **No made-up numbers.** Fines are only shown where an official source states them. For trade licences and tenancy contracts, rules differ by authority, so the app says so instead of guessing.
- **Reminders can't spam.** If the scheduler misses a few days, only the most recent overdue reminder is sent, and each reminder is logged so it never repeats.
- **Privacy by default.** Document images are deleted after reading; document numbers are stored masked (last 4 characters only).

## Project structure

```
packages/core   Rules engine: dates, statuses, grace periods, reminder planning, OCR date extraction
apps/api        REST API (Hono + PostgreSQL/Drizzle): auth, documents, scanning, sample company, reminder runner
apps/web        React web app (coming next)
```

## API highlights

- **Tenant isolation is tested:** every query is scoped to the signed-in company, and a test proves one company gets `404` for another company's documents.
- **Reminders are idempotent:** each reminder is "claimed" with a unique database key before the email is sent, so overlapping runs can't double-send; a failed email releases the claim and is retried.
- **OCR stays inside the free tier:** scans are counted per company per day and across the month (default 450, under Azure's 500 free pages), and uploads over 4 MB are refused.
- **Integration tests use a real PostgreSQL engine** in memory ([PGlite](https://pglite.dev)), so CI needs no database server.

## Run the tests

```bash
npm install
npm test
```

## License

MIT
