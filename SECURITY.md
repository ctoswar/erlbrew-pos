# Security Policy

## Overview

Erlbrew POS is a point-of-sale system that handles payment processing, staff authentication (RFID + PIN), and business transaction data. Security is critical — a breach could expose payment information, staff credentials, and sales records.

## Supported Versions

| Version | Supported | Notes |
| ------- | --------- | ----- |
| 2.0.x   | :white_check_mark: | Current release — receives security patches |
| < 2.0   | :x: | End of life — upgrade immediately |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Instead, email **delacruz.duncan@gmail.com** with:

- A description of the vulnerability
- Steps to reproduce (proof of concept)
- The potential impact
- Any suggested fix (optional)

### What to expect

| Step | Timeline |
| ---- | -------- |
| Acknowledgement | Within 48 hours |
| Initial assessment | Within 5 business days |
| Fix or mitigation | Within 14 days for critical issues |
| Public disclosure | After fix is deployed and users have updated |

We will work with you to understand and resolve the issue before any public disclosure. If you report in good faith, we will not take legal action against you.

## Security Practices

### Authentication

- JWT tokens with `JWT_SECRET` (minimum 32 characters, randomly generated)
- Staff login rate-limited to **10 attempts per 15 minutes** per IP; the whole `/api` namespace is limited to 100 requests/minute
- RFID card + PIN two-factor authentication for staff operations
- PINs are stored as **bcrypt hashes**; admin passwords use a separate bcrypt hash
- Staff tokens expire after 1 day, customer tokens after 30 days
- Tokens stored in `localStorage` (not transmitted in cookies to avoid CSRF)

### Data Protection

- **Payment data**: We do not store credit card numbers, full e-wallet IDs, or payment credentials. Only payment method type and reference numbers are recorded.
- **Customer PII**: Names, phone numbers, emails and notes are encrypted at rest with AES-256-GCM; lookups use HMAC blind indexes, so the server never needs a plaintext scan.
- **Integration secrets**: Gateway and accounting credentials are encrypted at rest and only ever returned masked.
- **Environment secrets**: `JWT_SECRET`, `DATABASE_URL`, `INTEGRATION_ENC_KEY`, and `GOOGLE_SERVICE_ACCOUNT_KEY` must never be committed to git. The `.env` file is gitignored.

### API Security

- All write endpoints require `Authorization: Bearer <token>` header
- Manager-only endpoints (staff writes, order void/refund, COGS reset, inventory cost reset, integrations, accounting, insights, backup, audit log) require `role: 'Manager'` and are enforced server-side
- CORS restricted to configured origins via `CORS_ORIGINS` env var
- Input validation on all endpoints (required fields, type checks)
- Parameterized SQL queries — no string concatenation in queries
- Inbound payment webhooks are HMAC-verified (timing-safe) and de-duplicated through a unique `(provider, event_id)` key
- Admin actions (void, refund, staff changes, adjustments) are recorded in the `audit_logs` table

### Infrastructure

- HTTPS with self-signed certificates (dev) — use proper certificates in production
- Print server connection uses TLS (bypassed for self-signed certs only)
- Google Sheets integration uses service account with minimal permissions
- MySQL connection pooling with configurable limits

## Known Security Limitations

These are known areas for hardening. Contributions welcome:

1. **Legacy plaintext PINs** — PINs created through the Admin panel are bcrypt-hashed, but PINs seeded directly in the database (the demo rows in `init.sql`) are still plaintext and are accepted at login for backwards compatibility. Rotate or remove them.
2. **Refresh tokens** — No refresh token rotation. Staff sessions simply expire after 1 day and the user logs in again.
3. **HTTPS in production** — Self-signed certs are used for development. Production should use Let's Encrypt or equivalent.
4. **CSRF protection** — No CSRF tokens. Acceptable for API-only backend with JWT, but should be reconsidered if cookies are ever used.
5. **`minimatch`/`glob` chain via `exceljs` (root)** — `exceljs@4.4.0` → `archiver` → `glob`/`minimatch` (< 11.0.1, GHSA-g3hv-75wg-m249; glob GHSA-3g3m-2fjr-6pw4). Advisories are DoS-class (CWE-405 / signal-bypass traversal) in glob pattern matching; the Excel export feature (`AdminReports.tsx`) only invokes internal fixed patterns, never attacker-controlled globs. No compatible upstream release on the pinned chain (fix needs minimatch ≥ 11 / glob ≥ 14.0.2). Accepted risk; revisit when exceljs or glob repackages its bundling.
6. **`glob`/`gaxios` chain via `firebase-admin` (server)** — `firebase-admin@14.5.0` → `@google-cloud/firestore-api` pins the same fresh glob/minimatch advisories through `gaxios@7.1.3` / `gcp-metadata@8.1.4` / `google-gax@5.0.8`. Same DoS-class exposure in transitive internals (token refresh/metadata fetch), no in-range fix yet. Bumped to 14.5.0 in [#288](https://github.com/ctoswar/erlbrew-pos/pull/288) specifically to remove the nested `uuid@9.0.1` advisory (GHSA-w5hq-g745-h8pq, CVSS 7.5), which was the higher-severity alert. Clear these via a future minor refresh once Google publishes patched deps.

## Environment Variables

The following must be kept secret and **never committed**:

| Variable | Purpose |
| -------- | ------- |
| `JWT_SECRET` | Signs authentication tokens (min 32 chars) and is the fallback encryption key |
| `DATABASE_URL` | MySQL connection string |
| `INTEGRATION_ENC_KEY` | Encrypts integration secrets at rest (falls back to `JWT_SECRET`) |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Google Sheets API credentials |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Firebase Admin credentials for sign-in |
| `GOOGLE_SHEETS_ID` | Spreadsheet identifier (low risk but keep private) |

## Dependency Auditing

Run regularly:

```bash
npm audit
npm audit fix
```

Check for known vulnerabilities in both frontend and backend dependencies before deploying updates.

## Contact

For security concerns: **ctoswar@gmail.com**

For general issues and feature requests: [GitHub Issues](https://github.com/ctoswar/erlbrew-pos/issues)
