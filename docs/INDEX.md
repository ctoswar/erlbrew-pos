# Erlbrew POS - Project Index

## 📋 Core Documentation

### Architecture
- [[Architecture Overview]] - System design and component relationships
- [[Frontend Architecture]] - React/Vite structure and component hierarchy
- [[Backend Architecture]] - Express API routes and middleware
- [[Database Schema]] - MySQL tables and relationships

### Features
- [[Receipt Printing]] - 57mm, 58mm, and 80mm thermal printer support
- [[Timekeeping System]] - Clock in/out with time adjustment
- [[Point of Sale]] - Order management and payment processing
- [[Login Flow]] - Two-step card + PIN sign-in, state machines and tokens
- [[Admin Dashboard]] - Analytics and system management
- [[Loyalty Program]] - Points, rewards catalog and missions
- [[Customer App]] - Flutter rewards & pickup PWA

### Setup & Deployment
- [[Environment Setup]] - Installation and configuration
- [[Database Setup]] - MySQL initialization and seeding
- [[Google Sheets Integration]] - Orders sync to Sheets
- [[Print Server]] - Rust print server on the Raspberry Pi

### Development
- [[API Reference]] - REST endpoints documentation
- [[Field Mapping]] - snake_case ↔ camelCase conversions
- [[Error Handling]] - Common errors and solutions
- [[Testing]] - Test procedures and validation

## 🔗 Graph Visualization
- See `.graph/architecture.json` for project dependency graph

## 📁 Project Structure
```
erlbrew-pos/
├── src/                  # POS + admin frontend (React/Vite + TypeScript)
│   ├── components/       # POS, KitchenBoard, CustomerDisplay, Admin* panels
│   ├── hooks/            # Custom React hooks
│   ├── contexts/         # LocationContext (branch scoping)
│   ├── utils/            # API client, offline DB, background sync
│   └── types/            # TypeScript definitions
├── server/               # Backend (Express + MySQL)
│   ├── src/
│   │   ├── routes/       # API endpoints (22 route modules)
│   │   ├── middleware/   # Auth, admin, customer auth, location scope
│   │   ├── services/     # Sheets, PayMongo, accounting, PII crypto, mailer
│   │   ├── db/init.sql   # Base schema + demo seed rows
│   │   └── index.js      # Entry point (DB pool, SSE, cron jobs)
│   ├── test/             # 13 node:test suites
│   └── .env.example
├── erlbrew_app/          # Flutter customer app (Web PWA + Android)
│   ├── lib/              # Screens, widgets, models, services
│   └── functions/        # Firebase Functions (PayMongo checkout, points)
├── print-server/         # Rust print server (Raspberry Pi)
│   ├── src/              # axum server, Bluetooth, ESC/POS, TLS, CUPS
│   └── .env.example
├── infra/                # Docker Compose + nginx configs
├── docs/                 # Documentation vault
└── .gitlab-ci.yml        # CI pipeline
```

## 🚀 Quick Start
1. `cp server/.env.example server/.env` — set `DATABASE_URL` and `JWT_SECRET`
2. `mysql -u <user> -p erlbrew_pos < server/src/db/init.sql` — create the schema
3. Backend: `npm run dev --prefix server` (port 3001)
4. Frontend: `npm run dev` (port 3000)
5. Access: http://localhost:3000

## 👥 Team Members
| Name | Role | RFID | PIN |
|------|------|------|-----|
| Demo Admin | Manager | `ADMIN_EXAMPLE` | `0000` |
| Jane Dela Cruz | Senior Barista | `RFID_EXAMPLE_1` | `0000` |
| Marco Santos | Barista | `RFID_EXAMPLE_2` | `0000` |
| Ana Reyes | Shift Supervisor | `RFID_EXAMPLE_3` | `0000` |
| Luis Garcia | Manager | `RFID_EXAMPLE_4` | `0000` |

## 📊 Recent Changes
- ✅ Rust print server rewrite for low-latency receipt printing
- ✅ Loyalty missions, rewards catalog and custom point scanning
- ✅ Customer PII encryption at rest (AES-256-GCM + HMAC lookups)
- ✅ Google sign-in, email marketing and in-app order notifications
- ✅ GitLab CI pipeline with gitleaks secret scanning
- ✅ Added 57mm receipt size support
- ✅ Implemented time adjustment system with audit trail

---
*Last updated: 2026-11-29*
*MCP Servers: Graphify, Obsidian Vault*
