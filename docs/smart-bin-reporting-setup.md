# Smart Bin Reporting - Local Setup

## Features

- Area and road management
- Physical bin registration
- Unique QR code generation
- Anonymous citizen issue reporting
- Up to three evidence photos
- Admin report management and status history

## Backend setup

1. Open apps/backend.
2. Run npm ci.
3. Configure your local .env with DATABASE_URL and JWT_SECRET.
4. Check migrations:
   npx.cmd --no-install prisma migrate status --config prisma7.config.ts
5. For a new database or a database with valid migration history:
   npx.cmd --no-install prisma migrate deploy --config prisma7.config.ts
6. Generate Prisma client:
   npx.cmd --no-install prisma generate --config prisma7.config.ts

If an existing database has tables but no migration history,
stop and reconcile the history before applying migrations.

Never reset or schema-push an existing database.
The ML forecasting tables must be preserved.

## Seed the 12 Bope-Poddala areas

Run scripts/seed-bope-poddala-wards.sql using psql
against your configured local database.

Existing areas are preserved and duplicates are skipped.

## Local configuration

Backend PORT=4001
Backend PUBLIC_REPORT_BASE_URL=http://localhost:5174
Backend CORS_ORIGINS=http://localhost:5174
Frontend VITE_API_BASE_URL=http://localhost:4001/api/v1

Run npm run dev in apps/backend.

In apps/admin-web run:
npm ci
npm run dev -- --port 5174 --strictPort

Open http://localhost:5174

Localhost QR labels work only on the computer hosting
the website. Permanent public labels require a deployed
HTTPS website and a stable public URL.

## Testing

Backend:
npm run typecheck
npm test
npm audit

Frontend:
npm run build
npm audit

## Security

Never commit .env files, passwords, database backups,
citizen photos or other sensitive data.
