# PDPL Readiness Check

Bilingual (English / Arabic) self-assessment for Egypt's Personal Data Protection Law (Law 151/2020, ER Ministerial Decree 816/2025, PDPC guidelines v1.1). Built by Alphavito Technology Solutions.

- `public/index.html` — the app (static, no build step). Answers stay in the browser. Includes GA4 and the Meta Pixel (`Lead` event on submit).
- `public/licence-fee-calculator/index.html` — PDPL licence/permit fee calculator (Decree 816/2025), live at https://pdpl.alphavito.com/licence-fee-calculator/ (`/calculator` redirects there). Linked from the app header.
- `api/submit.js` — Vercel function. Stores a visitor's results in Neon **only** when they fill in the contact form and tick the consent box.
- `db/schema.sql` — Neon table (`assessments`).

## Deploy

- Live at https://pdpl.alphavito.com (CNAME `pdpl` → Vercel, DNS at Hostinger).
- Vercel project `pdpl-readiness` in the **alphavitotsk** account, linked to this repo. Every push to the
  production branch (`claude/nice-lamport-aqr9o9`, the repo default) deploys automatically.
- Settings: no framework, no build command, output directory `public`, functions in `fra1`.
- Env vars: `DATABASE_URL` (Neon pooled connection string) and `RESEND_API_KEY` (lead emails), both sensitive.
  Optional: `LEAD_NOTIFY_TO` (default `pdpl@alphavito.com`, comma-separated) and `LEAD_FROM`
  (default `PDPL Readiness Check <noreply@alphavito.com>`; the domain must be verified in Resend).
- Neon project `pdpl-readiness` (`morning-art-04146185`, AWS eu-central-1), table from `db/schema.sql`.

Read submissions in the Neon SQL editor:

```sql
SELECT created_at, name, email, phone, company, score, records FROM assessments ORDER BY created_at DESC;
```
