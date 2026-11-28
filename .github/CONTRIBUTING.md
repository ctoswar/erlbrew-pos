# Contributing to Erlbrew POS

Thank you for your interest in contributing! This document provides guidelines and steps for contributing.

## How to Contribute

### Reporting Bugs

1. Check [existing issues](https://github.com/ctoswar/erlbrew-pos/issues) to avoid duplicates
2. Open a new issue using the **Bug Report** template
3. Include:
   - Steps to reproduce
   - Expected behavior
   - Actual behavior
   - Screenshots if applicable
   - Environment details (OS, browser, Node version)

### Suggesting Features

1. Check [existing issues](https://github.com/ctoswar/erlbrew-pos/issues) for similar suggestions
2. Open a new issue using the **Feature Request** template
3. Describe the problem your feature would solve
4. Describe alternatives you've considered

### Submitting Changes

The repository workflow is **issue → branch → pull request → merge → delete the
stale branch**. Direct commits to `main` are reserved for trivial docs/config
changes.

1. Create an issue describing the change (use the **Bug Report** or
   **Feature Request** template).
2. Create a branch from `main`:
   ```bash
   git checkout main && git pull
   git checkout -b feature/your-feature-name   # or fix/your-feature-name
   ```
3. Make your changes
4. Follow the code style (see below)
5. Test your changes
6. Commit with a descriptive message:
   ```bash
   git commit -m "feat: add new feature description"
   ```
7. Push the branch:
   ```bash
   git push origin feature/your-feature-name
   ```
8. Open a Pull Request against `main`, reference the issue (`Closes #123`),
   and merge it once CI is green
9. Delete the branch locally and on the remote

## Development Setup

### Prerequisites

- Node.js `^20.19.0` or `>=22.12.0` (Vite 8 requirement; CI and Docker use 22)
- npm 9+
- MySQL 8 (external — it is **not** part of the Docker Compose stack)
- Docker + Compose v2 (optional, for the containerised stack)
- Rust stable (optional, only to build the print server from source)
- Flutter 3.44 (optional, only for the customer app)

### Local Development

```bash
# Clone the repository
git clone https://github.com/ctoswar/erlbrew-pos.git
cd erlbrew-pos

# Install frontend dependencies
npm install

# Install backend dependencies
npm install --prefix server

# Set up the backend environment (the template lives in server/)
cp server/.env.example server/.env
# Edit server/.env with your database credentials and a JWT_SECRET
# Generate one with:
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Create the database schema (the backend never auto-seeds)
mysql -u <user> -p erlbrew_pos < server/src/db/init.sql

# Start development servers
# Terminal 1 - Frontend
npm run dev

# Terminal 2 - Backend
npm run dev --prefix server
```

The frontend dev server runs on <http://localhost:3000> and proxies `/api` to
the backend on `http://localhost:3001`.

### Demo Credentials

Seeded by `server/src/db/init.sql` — local development only:

| Name | Role | RFID | PIN |
|------|------|------|-----|
| Demo Admin | Manager | `ADMIN_EXAMPLE` | `0000` |
| Jane Dela Cruz | Senior Barista | `RFID_EXAMPLE_1` | `0000` |
| Marco Santos | Barista | `RFID_EXAMPLE_2` | `0000` |
| Ana Reyes | Shift Supervisor | `RFID_EXAMPLE_3` | `0000` |
| Luis Garcia | Manager | `RFID_EXAMPLE_4` | `0000` |

### Docker Development

```bash
# Run from the repository root (compose paths are relative to it)
docker compose -f infra/docker-compose.yml up -d --build
```

This starts the API (`3001`), the POS web app over HTTPS (`3004`, needs
`infra/certs/` — see the README), the customer app PWA (`3005`) and, with
`--profile ai`, an Ollama container. MySQL stays external — point
`DATABASE_URL` at your own server.

### Other Services

```bash
# Rust print server (Raspberry Pi)
cd print-server && cp .env.example .env && cargo test

# Flutter customer app
cd erlbrew_app && cp config/env.example config/.env && flutter pub get && flutter test
```

## Code Style

### JavaScript/TypeScript

- Use ES modules (`import`/`export`)
- Follow existing patterns in the codebase
- Use meaningful variable names
- Add comments for complex logic
- Keep functions focused and small

### Commits

Follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation changes
- `style:` formatting changes
- `refactor:` code refactoring
- `test:` adding tests
- `chore:` maintenance tasks

### Security

- Never commit `.env` files or secrets
- Use environment variables for configuration
- Report security vulnerabilities privately via [SECURITY.md](../SECURITY.md)

## Pull Request Guidelines

- PR should target the `main` branch
- Include a clear description of changes
- Reference related issues (e.g., "Closes #123")
- Keep PRs focused on a single change
- Ensure `npm run type-check` passes and the CI jobs are green
- Update documentation if needed

## Questions?

Open an issue with the label "question" if you need help.
