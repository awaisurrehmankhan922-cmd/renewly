# Renewly

Track every UAE residence visa, Emirates ID, passport, trade licence and tenancy contract in one place. Scan a document, confirm the expiry date, and Renewly tracks it, with reminders at 90, 30 and 7 days before it expires and on the day itself.

> Status: in active development. The rules engine, REST API and web app work end to end. Hosting: website on GitHub Pages, API on AWS Lambda (next).

## Why

Missed renewals in the UAE are costly. A residence visa that expires starts a grace period (30 days for most permits, longer for some categories), after which overstay fines of AED 50 per day apply. Small businesses often track dozens of these dates in spreadsheets.

## Design decisions

- **Dates are calendar days, not timestamps.** Expiry dates are stored as `YYYY-MM-DD` and "today" is computed in the `Asia/Dubai` timezone, which avoids the classic off-by-one bug when a server runs in UTC.
- **OCR runs on the user's device.** Photos are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js) (engine and English data are served by the site itself, not a CDN), so documents are never uploaded. The scanner proposes an expiry date with a confidence score; nothing is saved until a person confirms it.
- **No made-up numbers.** Fines are only shown where an official source states them. For trade licences and tenancy contracts, rules differ by authority, so the app says so instead of guessing.
- **Email is optional.** Without email settings, due reminders are shown on the dashboard and in each document's history, and are recorded as "due", never falsely as "sent". Add Gmail settings (`GMAIL_USER`, `GMAIL_APP_PASSWORD`) to turn on email delivery.
- **Reminders can't spam.** If the scheduler misses a few days, only the most recent overdue reminder is sent, and each reminder is logged so it never repeats.
- **Privacy by default.** Document photos never leave the device; document numbers are stored masked (last 4 characters only).

## Project structure

```
packages/core   Rules engine: dates, statuses, grace periods, reminder planning, OCR date extraction
apps/api        REST API (Hono + PostgreSQL/Drizzle): auth, documents, scanning, sample company, reminder runner
apps/web        React web app (Vite, React Router, Motion): landing page, dashboard, scan & confirm, document detail
```

## API highlights

- **Tenant isolation is tested:** every query is scoped to the signed-in company, and a test proves one company gets `404` for another company's documents.
- **Reminders are idempotent:** each reminder is "claimed" with a unique database key before the email is sent, so overlapping runs can't double-send; a failed email releases the claim and is retried.
- **Optional server-side OCR:** the API also has a `/scan` endpoint for Azure Document Intelligence, with per-company daily and monthly quotas. The web app uses in-browser OCR by default.
- **Integration tests use a real PostgreSQL engine** in memory ([PGlite](https://pglite.dev)), so CI needs no database server.

## Run it on your computer

No database account needed: the local mode uses an embedded PostgreSQL stored in `apps/api/.data`.

```bash
npm install
npm run dev
```

Then open http://localhost:5173 and click **Try the sample company**. Scanning works offline: OCR runs in your browser.

## Web app highlights

- **Responsive:** sidebar on desktop, bottom tab bar on phones; tables turn into cards on narrow screens. Checked in a real browser at 375, 768 and 1440 px with no horizontal scrolling.
- **Motion with purpose:** a 3D document stack that follows the pointer, a scanning sweep with live progress while OCR runs, counting tiles, a drawn check mark on save. All of it switches off when the device's *Reduce motion* setting is on.
- **Accessible:** real buttons, links and labels, visible focus rings, 44 px touch targets, colour contrast of at least 4.5:1 for text.

## Run the tests

```bash
npm install
npm test
```

## License

MIT
