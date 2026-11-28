# Erlbrew POS

Tablet-optimized Point of Sale for **Erlbrew Café** — a React + TypeScript POS
terminal and admin dashboard, an Express + MySQL API, a Rust print server for
Bluetooth thermal printers, and a Flutter customer app (loyalty, rewards and
pickup orders).

[![Version](https://img.shields.io/badge/release-v2.0.0-gold.svg)](CHANGELOG.md)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue.svg)](https://www.typescriptlang.org/)
[![Rust](https://img.shields.io/badge/print%20server-Rust-orange.svg)](print-server/README.md)
[![Flutter](https://img.shields.io/badge/customer%20app-Flutter-blue.svg)](erlbrew_app/README.md)

---

## Table of contents

- [What's in the repository](#whats-in-the-repository)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Running each service](#running-each-service)
- [Docker deployment](#docker-deployment)
- [Installing the POS as an app (PWA)](#installing-the-pos-as-an-app-pwa)
- [Multi-location deployment with Tailscale](#multi-location-deployment-with-tailscale)
- [REST API overview](#rest-api-overview)
- [Database schema](#database-schema)
- [Integrations](#integrations)
- [Security](#security)
- [Testing and CI](#testing-and-ci)
- [Design system](#design-system)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

---

## What's in the repository

Erlbrew POS is four deployables that share one MySQL database and one API:

| Component | Stack | Default port | Purpose |
|---|---|---|---|
| **POS & Admin web app** | React 18, TypeScript, Vite, Tailwind | `3000` (dev) / `3004` (Docker, HTTPS) | Staff tablet terminal, kitchen board, customer display, admin dashboard |
| **Backend API** | Express 4, Node.js 22, MySQL 8 | `3001` | Orders, inventory, staff, integrations, analytics, SSE events |
| **Customer app** | Flutter 3 (Web/PWA + Android) | `3005` (Docker) | Loyalty points, rewards catalog, QR scan, pickup orders, Google sign-in |
| **Print server** | Rust (axum + Tokio) | `9100` | ESC/POS receipt printing + cash drawer kick over Bluetooth RFCOMM (Raspberry Pi) |

---

## Features

### Point of sale

- Touch-optimized terminal with category rail, size/modifier/ingredient pickers,
  cart editing, discounts, order type (dine-in / takeout) and a persisted cart.
- **Kitchen board** — live Kanban of incoming orders with a mobile-friendly
  count view; pending-payment gateway orders are hidden until payment lands.
- **Customer display** (`?customer`) — second-screen view showing the live
  total, payment method, reference number and rotating promo messages.
- **Payments** — cash, card, e-wallet (GCash / Maya / QR Ph) with reference
  number capture, plus hosted **PayMongo checkout** (QR / link) for card and
  e-wallet orders.
- **Receipts** — thermal receipt preview with a print-out animation, plus PDF
  export via `jspdf` / `jspdf-autotable`.
- **Order history** with real item names snapshotted onto the order (no raw IDs).

### Operations & admin

- Menu, categories, sizes, modifiers and **recipe** management (menu → inventory).
- Inventory with low-stock thresholds, purchase/unit cost, movements audit trail,
  per-location stock and **inter-location transfers** (pending → approved → in
  transit → received).
- Staff records (RFID, PIN, role, colour, initials, assigned location),
  schedules/shift templates, **timekeeping** (RFID clock-in/out) and **payroll**
  with Philippine statutory brackets (SSS, Pag-IBIG, PhilHealth).
- **Locations** with location-scoped inventory, orders, reports and analytics;
  Managers can switch branch or view the consolidated picture.
- **Cash drawer** — open/close sessions, cash-in/out transactions.
- **Z-Reports** — end-of-day totals by payment method, with PDF export and an
  optional Google Sheets mirror.
- **Audit log** — filterable trail of staff actions (actor, entity, IP, time).
- **Supplier invoices** with line items and `pending → partial → paid` tracking.
- **Backup & Restore** — server-side gzipped `mysqldump` of the whole database.
- **Display messages** and company settings (logo, name, promo messages) managed
  from the UI.

### Customers, loyalty & marketing

- Customer CRM with **PII encrypted at rest** (AES-256-GCM) and HMAC blind
  indexes for email/phone lookup.
- **Loyalty program** — points balance and history, redeemable rewards catalog,
  redemptions, and ZUS-style **missions** (daily / weekly / one-time challenges).
- **Firebase integration** — customer Google sign-in, automatic account
  provisioning on first sign-in, and in-app order notifications pushed to the
  customer's Firestore inbox.
- **Email marketing** — SMTP configurable from the UI, campaign sender, recent
  campaign history, and promo messages published to the customer display.
- POS order **NAME** field links to a customer account by app username.

### Analytics & AI

- Deterministic **Insights** — menu best/worst sellers, ABC classification,
  margin matrix, price suggestions, combo recommendations, demand forecast,
  daypart horizon and staffing suggestions.
- Optional **Ollama** briefing layer (`--profile ai`) that only explains
  already-computed numbers — it can never execute an action. Analytics degrade
  gracefully when the model is unavailable.

### Offline & PWA

- Service worker with cache-first static assets, network-first navigation and a
  cached app shell.
- **Offline order queue** in IndexedDB with background sync that replays queued
  orders when connectivity returns.
- Installable on Chrome/Android tablets (`display: standalone`).

### Integrations

- **Payments**: PayMongo (hosted checkout), GrabFood, FoodPanda — all ship
  **disabled** until credentials and a feature flag are set.
- **Accounting**: QuickBooks Online (daily sales invoices + supplier bills) and
  Xero (invoices + bank reconciliation) — mock-first, work in dry-run without
  credentials.
- **Google Sheets** — append new orders, sync the Sheet3 dashboard, and mirror
  voids, refunds, cash-drawer events and Z-Reports.
- **Firebase** — staff and customer sign-in, customer notifications.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18.2, TypeScript 5.3, Vite 8, Tailwind CSS 3.4, Recharts 3.8, jsPDF 4 + AutoTable 5, ExcelJS 4.4, qrcode.react 4 |
| Backend | Node.js 22, Express 4.22, mysql2, jsonwebtoken, bcryptjs, firebase-admin, googleapis, nodemailer, node-cron, multer, express-rate-limit |
| Database | MySQL 8 (session timezone forced to `Asia/Manila`, timestamps stored UTC) |
| Customer app | Flutter 3.44 (Web/PWA, Android), Firebase Auth / Firestore / Functions |
| Print server | Rust (axum, Tokio, rustls), raw RFCOMM Bluetooth, CUPS via `lpr` |
| Proxying | Nginx (TLS termination, `/api` proxy, SPA fallback) |
| CI | GitLab CI — type-check, server tests, print-server tests, frontend build, gitleaks |
| Containerization | Docker, Docker Compose |

---

## Architecture

```text
 ┌─────────────────────────┐   ┌──────────────────────────┐
 │  POS / Admin web app    │   │  Customer app (Flutter)  │
 │  React + Vite → nginx   │   │  Web PWA / Android        │
 │  HTTPS :3004             │   │  HTTP :3005               │
 └───────────┬─────────────┘   └────────────┬─────────────┘
             │  /api (same-origin proxy)     │
             └──────────────┬────────────────┘
                            ▼
              ┌─────────────────────────────┐
              │  Express API  :3001         │
              │  orders · inventory · staff  │
              │  integrations · insights     │
              │  SSE /api/events             │
              └───────┬──────────────┬───────┘
                      │              │
            ┌─────────▼──────┐   ┌───▼──────────────┐
            │  MySQL 8       │   │  Print server    │
            │  (external)    │   │  Rust :9100 (Pi) │
            └────────────────┘   │  → BT printer    │
                                 └──────────────────┘
```

The backend is the only component that talks to MySQL and the print server.
The frontend never connects to MySQL directly.

---

## Repository layout

```text
erlbrew-pos/
├── src/                       # POS + admin frontend (React + TypeScript)
│   ├── components/            # POS, KitchenBoard, CustomerDisplay, Admin* panels
│   ├── hooks/                 # useOrders, useCart, useKitchenEvents, useTheme…
│   ├── contexts/              # LocationContext (branch scoping)
│   ├── utils/                 # api client, offline DB, background sync, units
│   ├── types/                 # Shared TypeScript types
│   └── styles/global.css      # Design tokens + theme variables
├── server/                    # Backend API (Express + MySQL)
│   ├── src/
│   │   ├── routes/            # 22 route modules
│   │   ├── middleware/        # auth, admin, customer auth, location scope
│   │   ├── services/          # Sheets, PayMongo, accounting, PII crypto, mailer…
│   │   ├── scripts/           # mockWebhook, PII encrypt/redact helpers
│   │   ├── db/init.sql        # Base schema + demo seed rows
│   │   └── index.js           # App entry, DB pool, SSE, cron jobs
│   ├── test/                  # 13 node:test suites
│   └── .env.example
├── erlbrew_app/               # Flutter customer app (Web PWA + Android)
│   ├── lib/                   # Screens, widgets, models, services
│   ├── functions/             # Firebase Functions (PayMongo checkout, points)
│   ├── config/env.example     # POS_API_URL for builds
│   └── Dockerfile
├── print-server/              # Rust print server (Raspberry Pi)
│   ├── src/                   # axum server, Bluetooth, ESC/POS, TLS, CUPS
│   ├── .env.example
│   └── docker-compose.yml
├── infra/                     # Docker Compose + nginx configs for the web stack
│   ├── docker-compose.yml
│   ├── Dockerfile             # Frontend build → nginx
│   ├── nginx.conf             # Container nginx (TLS + /api proxy)
│   └── nginx.host.conf        # Host-level nginx variant
├── docs/                      # Documentation vault (API, architecture, deployment…)
├── scripts/                   # Operational helper scripts
├── .gitlab-ci.yml             # CI pipeline
├── AGENTS.md                  # Repository rules for coding agents
├── CHANGELOG.md
└── SECURITY.md
```

---

## Getting started

### Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js | `^20.19.0` or `>=22.12.0` (Vite 8 requirement; CI and Docker use **22**) | Frontend + backend |
| npm | 9+ | Dependency install |
| MySQL | 8.x | Database (external — not part of Docker Compose) |
| Docker + Compose | v2 | Containerised deployment |
| Rust | stable | Building the print server from source |
| Flutter | 3.44 | Customer app (optional) |

### 1. Clone and install

```bash
git clone https://github.com/ctoswar/erlbrew-pos.git
cd erlbrew-pos

# Frontend dependencies
npm install

# Backend dependencies
npm install --prefix server
```

### 2. Configure the backend

```bash
cp server/.env.example server/.env
```

Then edit `server/.env` — at minimum `DATABASE_URL` and `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

The backend **refuses to start** without `JWT_SECRET`.

### 3. Create the database schema

The backend never auto-seeds (this prevents accidental overwrites in
production). Create the schema manually:

```bash
mysql -u <user> -p erlbrew_pos < server/src/db/init.sql
```

Menu items are then managed from **Admin → Menu** (or added to `init.sql`).

### 4. Run the two services

```bash
# Terminal 1 — API on http://localhost:3001
npm run dev --prefix server

# Terminal 2 — POS web app on http://localhost:3000
npm run dev
```

Open <http://localhost:3000>. Vite proxies `/api` and `/uploads` to
`http://localhost:3001`, so the browser only ever talks to one origin.

### Demo credentials

Seeded by `server/src/db/init.sql`:

| Name | Role | RFID | PIN |
|---|---|---|---|
| Demo Admin | Manager | `ADMIN_EXAMPLE` | `0000` |
| Jane Dela Cruz | Senior Barista | `RFID_EXAMPLE_1` | `0000` |
| Marco Santos | Barista | `RFID_EXAMPLE_2` | `0000` |
| Ana Reyes | Shift Supervisor | `RFID_EXAMPLE_3` | `0000` |
| Luis Garcia | Manager | `RFID_EXAMPLE_4` | `0000` |

> Demo rows exist for local development only — delete them before going live.
> New PINs created in **Admin → Staff** are bcrypt-hashed; legacy seeded
> plaintext PINs still verify, so rotate them through the admin UI.

---

## Configuration

### Backend — `server/.env`

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | **Yes** | MySQL connection string, e.g. `mysql://user:pass@host:3306/erlbrew_pos` |
| `JWT_SECRET` | **Yes** | Signs every API token and is the fallback encryption key. Server refuses to start without it |
| `PORT` | No | API port (default `3001`) |
| `CORS_ORIGINS` | Yes in production | Comma-separated exact browser origins (scheme + port). Wildcards like `http://192.168.*` are supported |
| `NODE_ENV` | No | `production` tightens CORS and enables TLS certificate validation for the print proxy |
| `PRINT_SERVER_URL` | No | Print server base URL (e.g. `https://192.168.75.101:9100`). Falls back to the company setting |
| `GOOGLE_SHEETS_ID` | No | Spreadsheet ID for the optional Sheets mirror |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | No | Firebase Admin service-account JSON **for sign-in**. Must come from the same Firebase project as the client apps, or every login fails with a 401 `aud` mismatch |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | No | Legacy fallback for the above (also used for Google Sheets) |
| `INTEGRATION_ENC_KEY` | No | Key material for integration secrets at rest (falls back to `JWT_SECRET`) |
| `BASE_URL` / `PUBLIC_BASE_URL` | No | Public origin used when building webhook URLs |
| `FRONTEND_URL` / `APP_URL` | No | OAuth redirect target after connecting an accounting provider (default `http://localhost:3000`) |
| `PAYMONGO_ENABLED` | No | Feature flag for PayMongo |
| `PAYMONGO_SECRET_KEY` / `PAYMONGO_WEBHOOK_SECRET` / `PAYMONGO_MODE` | No | PayMongo credentials (`test` \| `live`) |
| `GRAB_ENABLED` | No | Feature flag for GrabFood |
| `GRAB_CLIENT_ID` / `GRAB_CLIENT_SECRET` / `GRAB_MERCHANT_ID` / `GRAB_WEBHOOK_SECRET` | No | GrabFood credentials |
| `FOODPANDA_ENABLED` | No | Feature flag for FoodPanda |
| `FOODPANDA_API_KEY` / `FOODPANDA_VENDOR_ID` / `FOODPANDA_WEBHOOK_SECRET` | No | FoodPanda credentials |
| `QUICKBOOKS_ENABLED` | No | Feature flag for QuickBooks Online |
| `QUICKBOOKS_CLIENT_ID` / `QUICKBOOKS_CLIENT_SECRET` / `QUICKBOOKS_ENV` / `QUICKBOOKS_COMPANY_ID` | No | QuickBooks credentials |
| `XERO_ENABLED` | No | Feature flag for Xero |
| `XERO_CLIENT_ID` / `XERO_CLIENT_SECRET` / `XERO_TENANT_ID` / `XERO_ENVIRONMENT` | No | Xero credentials |
| `OLLAMA_ENABLED` | No | Enables the optional AI briefing layer (`true`) |
| `OLLAMA_BASE_URL` | No | Ollama URL (Docker default `http://ollama:11434`, host `http://127.0.0.1:11434`) |
| `OLLAMA_MODEL` | No | Local model name (e.g. `qwen3.5:2b`) |
| `OLLAMA_TIMEOUT_MS` | No | Briefing timeout (default `5000`) |
| `BACKUP_DB_USER` / `BACKUP_DB_PASSWORD` | No | Dedicated MySQL account for the SQL backup endpoint. Must use `mysql_native_password` |
| `MYSQLDUMP_BIN` | No | Dump binary (default `mariadb-dump`, falls back to `mysqldump`) |

Credentials can also be stored in the database (`company_settings`) and edited
from **Admin → Integrations**. Env vars win over DB values; secrets are stored
encrypted (`enc:v1:…`) and are only ever returned masked.

### Frontend — root `.env`

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | No | API base URL. **Leave empty** when nginx serves the app and proxies `/api` (the Docker default). Set it only for split-origin deployments |
| `VITE_PRINT_SERVER_URL` | No | Legacy — the browser no longer talks to the printer directly. Configure the printer in **Admin → Print Settings** instead |

> There is no root `.env.example`; the frontend works with zero configuration in
> development. Create `.env` only if you need to override `VITE_API_URL`.

### Print server — `print-server/.env`

Copy `print-server/.env.example` (also mirrored at `print-server.env.example`).

| Variable | Default | Description |
|---|---|---|
| `BT_PRINTER_MAC` | `02:15:BF:C6:F0:E6` | Printer Bluetooth MAC (`none` disables printing) |
| `PRINTER_TYPE` | `bluetooth` | `bluetooth` · `cups` · `none` (log-only preview) |
| `PRINT_SERVER_PORT` | `9100` | Listen port |
| `BT_CHANNEL` | `1` | RFCOMM channel |
| `CUPS_PRINTER` | `thermal` | CUPS queue name when `PRINTER_TYPE=cups` |
| `BT_CONNECT_TIMEOUT_MS` | `8000` | RFCOMM handshake budget |
| `BT_WRITE_TIMEOUT_MS` | `5000` | Socket send timeout |
| `DRAWER_INIT_DELAY_MS` | `50` | Gap between printer init and drawer pulse |
| `BT_IDLE_TIMEOUT_SECS` | `0` | Close an idle socket after N seconds (`0` keeps it open) |
| `ALLOWED_ORIGINS` | `*` | CORS allowlist |
| `TLS_DISABLE` | unset | `1` = plain HTTP |
| `TLS_CERT_FILE` / `TLS_KEY_FILE` | `cert.pem` / `key.pem` | Auto-generated (ECDSA P-256) if missing or older than 7 days |
| `TLS_SANS` | `localhost` | Extra SANs, e.g. `TLS_SANS=192.168.75.101` |
| `RUST_LOG` | `info` | `debug` logs every reconnect and write |

### Customer app — `erlbrew_app/config/.env`

| Variable | Description |
|---|---|
| `POS_API_URL` | Backend base URL, baked into the bundle at build time (default `http://localhost:3001`) |
| `GOOGLE_SERVER_CLIENT_ID` | Firebase **Web SDK** client ID — required for Android Google sign-in |

### CORS

`CORS_ORIGINS` must list the exact browser origin, including scheme and port —
`http://pos.lan` is not the same as `https://pos.lan:3004`. After changing it in
Docker, recreate the API container:

```bash
docker compose -f infra/docker-compose.yml up -d --force-recreate erlbw-api
```

---

## Running each service

### Frontend

```bash
npm run dev        # Vite dev server → http://localhost:3000
npm run build      # type-check + production build → dist/
npm run preview    # serve dist/ on http://localhost:4173
npm run type-check # tsc --noEmit
```

> There is no ESLint setup in this repo (no config, no dependency), so there is
> no `lint` script — `npm run type-check` is the static-analysis gate, and CI
> runs it on every merge request.

### Backend

```bash
npm run dev --prefix server   # or: node server/src/index.js
npm test --prefix server      # node:test suite (no database required)
```

### Print server (Raspberry Pi)

```bash
cd print-server
cp .env.example .env          # set BT_PRINTER_MAC
docker compose up -d --build  # first build compiles the Rust binary (5–15 min on a Pi 3B+)

# or bare metal
cargo build --release
./target/release/erlbrew-print-server
```

Health check: `curl -k https://<pi>:9100/health`.

### Customer app

```bash
cd erlbrew_app
cp config/env.example config/.env      # set POS_API_URL
flutter pub get
flutter run --dart-define-from-file=config/.env
flutter test
```

---

## Docker deployment

```bash
docker compose -f infra/docker-compose.yml up -d --build
docker compose -f infra/docker-compose.yml logs -f
docker compose -f infra/docker-compose.yml down
```

### Services and ports

| Service | Container | Host port | Notes |
|---|---|---|---|
| `erlbw-api` | `node:22-alpine`, `node src/index.js` | `3001` | Reads `server/.env`; health check `GET /api/menu` |
| `erlbrew-pos` | nginx serving the built SPA | `3004:443` | HTTPS — required for PWA install; needs `infra/certs/` |
| `erlbrew-app` | nginx serving the Flutter web build | `3005:80` | Flutter PWA; `POS_API_URL` baked at build time |
| `ollama` | `ollama/ollama:latest` | internal `11434` | **Opt-in** via the `ai` profile |

MySQL is **not** part of this compose file — point `DATABASE_URL` at your own
MySQL 8 server (local, LAN, or managed).

### Optional AI profile

```bash
OLLAMA_ENABLED=true docker compose -f infra/docker-compose.yml --profile ai up -d
```

Deterministic analytics keep working if the model is missing or slow — the
briefing layer is advisory only.

---

## Installing the POS as an app (PWA)

Chrome only shows **Install app** when the POS is served over HTTPS (a secure
context is required for service-worker registration). TLS is terminated by
nginx using the certs in `infra/certs/`, which is git-ignored — generate them
once on the machine that runs Docker:

```bash
# One-time: install mkcert (see mkcert.dev for other platforms)
curl -fsSL "https://dl.filippo.io/mkcert/latest?for=linux/amd64" -o mkcert
chmod +x mkcert && sudo mv mkcert /usr/local/bin/

# Generate the LAN certificate (SANs: localhost, pos.lan, this machine's IPs)
mkdir -p infra/certs
mkcert -cert-file infra/certs/cert.pem -key-file infra/certs/key.pem \
  localhost 127.0.0.1 pos.lan <your-server-LAN-IP> <your-tailscale-IP>

# Export the root CA — copy rootCA.pem to every tablet
cp "$(mkcert -CAROOT)/rootCA.pem" infra/certs/rootCA.pem
```

Only the tablets need to trust the CA, so skip `mkcert -install` on a headless
server. On Windows Docker hosts: `winget install FiloSottile.mkcert` — the CA
lives at `$env:LOCALAPPDATA\mkcert\rootCA.pem`.

Then:

1. `docker compose -f infra/docker-compose.yml up -d --build` — requires
   `infra/certs/cert.pem` + `key.pem`; nginx will not start without them.
2. On the tablet: **Settings → Security → Encryption & credentials → Install a
   certificate → CA certificate** → select `rootCA.pem`.
3. Open `https://<server>:3004/` in Chrome → ⋮ → **Install app**.
4. The app appears in the launcher and opens standalone (no URL bar).

The compose file publishes HTTPS as `3004:443` because host port `443` was
already taken by nginx-proxy-manager on the reference server. If your host
`443` is free, change the mapping to `"443:443"` and open `https://<server>/`.
The frontend is HTTPS-only — old `http://…:3004` bookmarks will fail; re-open
the `https://` URL once and re-bookmark.

To rotate certificates later, regenerate `infra/certs/*.pem` and run
`docker compose -f infra/docker-compose.yml restart erlbrew-pos`. Never commit
`infra/certs/` — the key must stay out of git and out of the Docker build
context (already excluded in `.gitignore` / `.dockerignore`).

The customer Flutter app follows the same rule: plain HTTP on the LAN works
fine, but the browser **Install** badge only appears once the host is published
over HTTPS (for example behind a Cloudflare tunnel at
`https://app.erlbrewcafe.page`).

---

## Multi-location deployment with Tailscale

Use one central POS deployment with one shared MySQL database. Branches connect
over the Tailscale network — do not run a separate database per branch if you
need consolidated reports and inventory transfers.

```text
Branch A tablet ─┐
Branch B tablet ─┼── Tailscale network ── POS server ── MySQL
Branch C tablet ─┘
```

1. Install Tailscale on the Docker host and on every branch tablet.
2. Start the stack: `docker compose -f infra/docker-compose.yml up -d`.
3. Allow the tailnet to reach the frontend port (`3004`) on the POS server.
4. Open the POS from each branch via the server's Tailscale IP or MagicDNS name:
   `https://100.x.x.x:3004` or `https://pos-server.your-tailnet.ts.net:3004`.
5. Create the branches in **Admin → Locations**, and set each terminal's
   location during first-time setup.
6. Restrict access with Tailscale ACLs so only approved POS and staff devices
   can reach the server.

Keep port `3001` private to Docker/nginx — branch devices use the frontend URL.
When the frontend and `/api` are served by the same nginx host, leave
`VITE_API_URL` empty.

For branch-local printing, run a print server per branch (Tailscale on each Pi)
and point that branch at its own printer host:

```text
Branch A → https://branch-a-printer:9100
Branch B → https://branch-b-printer:9100
```

**Location isolation.** The admin dashboard, POS terminals, inventory,
transfers, reports and Insights all support location filtering. Regular staff
are locked to their assigned branch; Managers may switch branches or use the
consolidated view.

---

## REST API overview

All endpoints live under `/api`. Protected routes need
`Authorization: Bearer <token>`; Manager-only routes additionally require
`role: 'Manager'`.

### Public

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/staff/login` | Staff login (RFID + PIN, or username + password) |
| POST | `/api/staff/firebase-login` | Exchange a Firebase ID token for a POS token |
| GET | `/api/staff/rfid/:rfid` | Masked card lookup (rate-limited) |
| POST | `/api/customers/login` | Customer login |
| POST | `/api/customers/register` | Customer registration |
| GET | `/api/menu` | Menu items, categories, sizes, modifiers |
| GET | `/api/orders` · `/api/orders/today` · `/api/orders/:id` | Orders (snake_case) |
| GET | `/api/integrations/enabled` | Public feature flags for the POS UI |
| POST | `/api/webhooks/:provider` | Inbound payment webhook (HMAC verified) |
| GET | `/api/events/ping` | SSE client count |

### Staff-authenticated

| Method | Endpoint | Description |
|---|---|---|
| GET/POST/PUT/DELETE | `/api/inventory` | Inventory CRUD (location-scoped) |
| POST | `/api/inventory/reset-costs` | Reset inventory costs *(Manager)* |
| GET | `/api/recipes/:menuItemId` | Recipe ingredients for a menu item |
| GET/POST/PUT/DELETE | `/api/clock`, `/api/clock/:id` | Time records / clock in-out |
| GET/POST/PUT/DELETE | `/api/staff`, `/api/staff/:id` | Staff records *(writes: Manager)* |
| GET | `/api/staff/me` | Current staff profile |
| PUT | `/api/orders/:id/status` | Update order status |
| DELETE | `/api/orders/:id` | Cancel / void order |
| POST | `/api/orders/:id/cancel-payment` | Cancel a pending gateway order |
| GET | `/api/orders/cogs` · POST `/api/orders/cogs/reset` | COGS report *(reset: Manager)* |
| POST/GET | `/api/orders/z-report` · `/api/orders/z-reports` | Z-Report generation and history |
| GET/POST/PUT | `/api/orders/cash-drawer…` | Cash drawer sessions and transactions |
| GET/POST/PUT/DELETE | `/api/locations`, `/api/locations/:id` | Locations *(writes: Manager)* |
| GET/POST/PUT | `/api/transfers` | Inventory transfers between locations |
| GET | `/api/loyalty/rewards` · `/api/loyalty/rewards/all` | Redeemable rewards catalog (public list, Manager list) |
| GET/POST/PUT/DELETE | `/api/loyalty/rewards/:id` | Manage rewards *(Manager)* |
| GET/POST/PUT/DELETE | `/api/loyalty/missions/all`, `/api/loyalty/missions/:id` | Manage missions *(Manager)* |
| GET/POST/PUT/DELETE | `/api/customers` | Customer CRM (PII encrypted) |
| GET | `/api/audit-logs` | Audit trail *(Manager)* |
| GET/POST/PUT | `/api/supplier-invoices` | Supplier invoices *(Manager)* |
| GET/POST/PUT | `/api/staff-schedules` | Shift and schedule templates *(Manager)* |
| GET/POST | `/api/payroll` | Payroll periods and computation *(Manager)* |
| GET/PUT | `/api/company-settings` | Company settings *(Manager)* |
| POST | `/api/upload` | Image upload (5 MB, image MIME allowlist) |
| POST | `/api/print` · `/api/open-drawer` | Proxy to the print server |
| GET | `/api/events?token=<jwt>` | Server-sent events for the kitchen board and live order updates (JWT passed as a query parameter; the stream is location-scoped) |
| POST | `/api/sheets/sync-dashboard` | Sync Sheet3 dashboard |

### Customer-authenticated

These require a **customer** token (issued by `/api/customers/login` or the
Flutter app), not a staff token:

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/loyalty/missions` | Missions available to the signed-in customer |
| POST | `/api/loyalty/missions/:id/claim` | Claim a mission |
| POST | `/api/loyalty/redeem` | Redeem points for a reward |
| GET | `/api/loyalty/my-redemptions` | Redemption history |

### Manager-only highlights

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/orders/:id/void` · `/api/orders/:id/refund` | Void or refund with a mandatory reason |
| DELETE | `/api/orders/all` | Clear all orders (fresh start) |
| GET | `/api/admin/backup/sql` | Download a gzipped MySQL dump of the database |
| GET | `/api/admin/emails/status` · `POST /api/admin/emails/send` · `GET /api/admin/emails/history` | Email marketing (send is rate-limited to 10/hour) |
| GET | `/api/insights/menu?days=N` | Menu analytics (best/worst, ABC, margin matrix); `days` 7–735, default 90 |
| GET | `/api/insights/forecast` | Demand forecast and daypart horizon |
| GET | `/api/insights/inventory` · `/api/insights/inventory-actions` | Inventory actions and reorder recommendations |
| GET | `/api/insights/optimization` · `/api/insights/combos` | Optimization plan and combo recommendations |
| GET | `/api/insights/pricing` | Price suggestions per menu item |
| GET | `/api/insights/staffing` | Staffing recommendations |
| GET/POST | `/api/insights/briefing` | Manager briefing (deterministic, optionally explained by Ollama) |

### Integrations & accounting

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/integrations` | Masked status of every provider *(Manager)* |
| PUT | `/api/integrations/:provider` | Save credentials and the enabled flag *(Manager)* |
| POST | `/api/integrations/:provider/test` | Test the connection *(Manager)* |
| GET | `/api/accounting/:provider/status` | Connection + capability state *(Manager)* |
| GET | `/api/accounting/:provider/connect` | Build the OAuth authorize URL *(Manager)* |
| GET | `/api/accounting/:provider/callback` | OAuth landing (state-validated) |
| POST | `/api/accounting/:provider/sync` | Sync invoices/bills (`{kind, start, end, dryRun, force}`) *(Manager)* |
| POST | `/api/accounting/xero/reconcile` | Bank reconciliation against the drawer *(Manager)* |
| GET | `/api/accounting/:provider/sync-log` | Recent sync attempts *(Manager)* |
| POST | `/api/accounting/:provider/disconnect` | Delete stored OAuth tokens *(Manager)* |

> Analytics and accounting endpoints accept an optional `location_id` query
> parameter. Omit it for the consolidated view.

---

## Database schema

The schema lives in `server/src/db/init.sql` and is supplemented by startup
migrations in `server/src/index.js`.

| Domain | Tables |
|---|---|
| Orders | `orders`, `order_items`, `order_item_modifiers`, `payment_events`, `z_reports` |
| Money | `cash_drawer`, `cash_drawer_transactions`, `accounting_sync_logs` |
| Catalogue | `menu_items`, `menu_item_sizes`, `menu_modifiers`, `recipes` |
| Inventory | `inventory`, `inventory_movements`, `inventory_transfers` |
| Staff | `staff`, `staff_schedules`, `staff_schedule_days`, `time_records`, `time_adjustments`, `payroll_periods`, `payroll_entries` |
| Locations | `locations` |
| Customers & loyalty | `customers`, `loyalty_rewards`, `loyalty_points_log`, `loyalty_redemptions`, `loyalty_missions`, `loyalty_mission_claims` |
| Marketing | `marketing_campaigns` |
| System | `company_settings`, `audit_logs`, `supplier_invoices`, `supplier_invoice_items` |

Notable behaviours:

- `orders.pay_status` is `pending | paid | failed | expired`; cash and delivery
  orders skip the pending state entirely.
- Inventory is a composite key `(id, location_id)` and every inventory query is
  location-scoped.
- `payment_events` has a `UNIQUE (provider, event_id)` constraint — webhook
  idempotency.
- `accounting_sync_logs` has `UNIQUE (provider, sync_type, period_key)` — a
  successful sync is never re-run or downgraded.
- `customers` stores encrypted PII columns (`phone_enc`, `email_enc`,
  `name_enc`, `notes_enc`) plus HMAC blind indexes (`phone_hash`, `email_hash`).
- All timestamps are stored in UTC and read in `Asia/Manila`.

### Restoring a SQL backup

The backup from **Backup & Restore → Server Database Backup (SQL)** is a
gzipped `mysqldump` of the whole database. Restores are manual by design:

```bash
gunzip < backup.sql.gz | docker exec -i <mysql_container> mysql -u <user> -p <db>
```

If MySQL runs outside Docker, pipe directly into that server's `mysql` client.
The dump uses `--single-transaction` (no table locks) and strips generated
columns so the file restores cleanly into MySQL 8.

---

## Integrations

### Payment gateways

PayMongo, GrabFood and FoodPanda ship **disabled**. Credentials can come from
the environment or from `company_settings` (stored encrypted), and each
provider needs its `*_ENABLED` flag turned on.

**Gateway order lifecycle** (`POST /api/orders` with `use_gateway: true`, card
and e-wallet only):

1. The checkout session is created **before** the order is inserted.
2. The order is stored with `status='pending_payment'`, `pay_status='pending'`.
3. Inventory is **not** deducted yet, and pending-payment orders are hidden
   from the kitchen board.
4. The signed webhook marks the order `paid`, deducts inventory and flips it
   to `preparing`, then broadcasts an SSE event.
5. A cron job every 5 minutes expires stale pending orders (>30 min) and voids
   them (>24 h).

Voiding a paid gateway order restores the stock; voiding an unpaid one does not.

Test a webhook locally:

```bash
node server/src/scripts/mockWebhook.js paymongo paid <orderId>
```

### Accounting

QuickBooks Online and Xero are **mock-first**: everything works as a dry run
without credentials and goes live the moment credentials are saved.

- **Invoices** — one daily summary invoice per day (`DocNumber =
  ERL-YYYYMM-DD`), lines grouped by payment method plus a tax line. Triggered
  automatically after a Z-Report or manually for a date range.
- **Bills** — one bill per supplier invoice (cancelled invoices excluded).
- **Bank reconciliation** — Xero only: matches recorded drawer transactions
  against a bank statement feed and reports `matched` / `unmatched` / `variance`.
- **Dedupe** — re-running a range skips days already synced successfully.
- **Tokens** — stored encrypted in `company_settings`, never in the provider
  config; refresh tokens rotate and are always persisted.

### Google Sheets

Optional. With `GOOGLE_SHEETS_ID` set, the backend appends new orders to the
**Orders** tab and can sync the full **Sheet3** dashboard, including voids,
refunds, cash-drawer events and Z-Reports. Without credentials the integration
is simply disabled and the server still starts.

### Email marketing

SMTP settings (host, port, user, password, encryption) are configured from
**Admin → Settings → Email Marketing** and stored in `company_settings`, so no
server restart is needed. Campaigns are sent through Nodemailer with a 10 sends
per hour rate limit; recipients come from the customer table (encrypted PII is
decrypted only at send time).

---

## Security

- **Auth** — JWT bearer tokens for staff (1-day expiry) and a separate token
  space for customers (30-day expiry). PINs are bcrypt-hashed; admin passwords
  use a dedicated hash.
- **Rate limits** — 10 login attempts per 15 minutes per IP, 100 API requests
  per minute, 10 emails per hour, and a hard limit on RFID lookups to prevent
  card enumeration.
- **Encryption at rest** — customer PII (name, phone, email, notes) is
  encrypted with AES-256-GCM; integration secrets use the same scheme with a
  key derived from `INTEGRATION_ENC_KEY` (fallback `JWT_SECRET`). API responses
  only ever contain masked secrets.
- **Location scoping** — non-Manager staff are pinned to their assigned
  location; client-supplied `location_id` is ignored for them.
- **Webhooks** — mounted with `express.raw` before `express.json` so the raw
  body is available for timing-safe HMAC verification; replays are rejected by
  the `payment_events` unique key.
- **Uploads** — 5 MB cap with a MIME and extension allowlist.
- **SQL** — parameterised queries throughout.
- **CORS** — origin allowlist from `CORS_ORIGINS`; production denies unknown
  origins.
- **Secrets** — `.env` files are git-ignored and excluded from Docker build
  contexts; CI scans every commit with gitleaks.

Report vulnerabilities privately — see [SECURITY.md](SECURITY.md). Do not open a
public issue for a security problem.

---

## Testing and CI

```bash
npm run type-check           # frontend TypeScript
npm test --prefix server     # 13 backend node:test suites
cd print-server && cargo test # ESC/POS parity, MAC parsing, config
cd erlbrew_app && flutter test
```

The backend suite needs no database — it covers webhook signatures and
idempotency, accounting payload mappers, PII crypto, location scoping, customer
auth, loyalty missions, the Ollama briefing parser, mailer logic and the
deterministic analytics engines.

GitLab CI (`.gitlab-ci.yml`) runs on merge requests and branch pushes:

| Job | What it does |
|---|---|
| `type-check` | `npm run type-check` on Node 22 |
| `test:server` | `cd server && npm test` |
| `test:print-server` | `cargo test` on `rust:1-slim-bookworm` |
| `build:frontend` | `npm run build`, `dist/` kept as a 1-week artifact |
| `secret-scan` | `gitleaks detect` with `.gitleaks.toml` |

---

## Design system

- **Fonts** — Playfair Display (headings) and Lato (body).
- **Palette** — deep espresso browns with warm gold accents, defined as CSS
  variables in `src/styles/global.css`, with a light `data-theme="white"`
  variant toggled by `useTheme` and persisted in `localStorage`.
- **Tablet ergonomics** — 44 px minimum touch targets, fullscreen support,
  adjustable font size (`useFontSize`), a live clock, and `prefers-reduced-motion`
  support.
- **Breakpoints** — 560 px (mobile), 768–1024 px (tablet), ≥1025 px (desktop).

---

## Documentation

| Document | Contents |
|---|---|
| [docs/API-Reference.md](docs/API-Reference.md) | Full REST reference with request/response shapes and error codes |
| [docs/Architecture.md](docs/Architecture.md) | System design, component relationships, performance notes |
| [docs/Deployment.md](docs/Deployment.md) | Docker, TLS, Raspberry Pi and backup/restore walkthrough |
| [docs/AI-Analytics.md](docs/AI-Analytics.md) | Manager-only analytics and the Ollama briefing layer |
| [docs/Roadmap.md](docs/Roadmap.md) | Phase history and planned work |
| [docs/play-store-checklist.md](docs/play-store-checklist.md) | Google Play release checklist for the customer app |
| [print-server/README.md](print-server/README.md) | Rust print server: endpoints, env vars, Bluetooth/CUPS setup |
| [erlbrew_app/README.md](erlbrew_app/README.md) | Flutter customer app, Firebase setup, PayMongo checkout |
| [AGENTS.md](AGENTS.md) | Repository rules for coding agents (field mapping, conventions) |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |
| [SECURITY.md](SECURITY.md) | Security policy and reporting process |

---

## Contributing

The mandatory workflow is:

1. **Create an issue** describing the change.
2. **Create a branch** from `main` — `feature/xxx` or `fix/xxx`.
3. **Implement** and test on that branch.
4. **Open a pull request** targeting `main`.
5. **Merge**, then **delete the stale branch**.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):
`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. Never commit `.env`
files or secrets.

Full guidelines: [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md).

---

## License

Source-available for reference only. See [LICENSE](./LICENSE) — all rights
reserved.
