# SETU Deployment, PostgreSQL Migration & Operations Guide

## 1. Environment Setup

Copy the example env files and fill in strong, unique values (never commit `.env` files):

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Generate cryptographically strong secrets with Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Required backend variables:
- `DATABASE_URL` — PostgreSQL connection string
- `JWT_ACCESS_SECRET` — minimum 32 characters
- `JWT_REFRESH_SECRET` — minimum 32 characters (different from access secret)
- `ENCRYPTION_KEY` — minimum 32 characters (AES-256-GCM for DigiLocker tokens)
- `ALLOWED_ORIGINS` — comma-separated list of approved frontend origins

## 2. Running PostgreSQL & Migrations

Start PostgreSQL via Docker Compose:

```bash
docker compose up -d postgres
```

Apply schema migrations (development):

```bash
cd backend
npx prisma migrate dev --name init_postgresql
npm run db:seed
```

Production deployments:

```bash
cd backend
npx prisma migrate deploy
npm run build
npm start
```

## 3. Health & Readiness Checks

- **Liveness**: `GET /health`
- **Readiness (verifies PostgreSQL)**: `GET /ready`
- **OpenAPI Docs**: `GET /api/docs`

## 4. Database Backup & Restore

Backup:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=setu_backup_$(date +%Y%m%d_%H%M%S).dump
```

Restore:

```bash
pg_restore --clean --if-exists --dbname="$DATABASE_URL" setu_backup_YYYYMMDD_HHMMSS.dump
```

Also back up the private document upload directory (`STORAGE_LOCAL_DIR`, default `backend/private_uploads`) on the same schedule, or use an encrypted S3-compatible bucket in production.

## 5. Rollback Strategy

1. Keep previous Docker image tags or Git release commit SHAs.
2. Take a `pg_dump` snapshot before running any migration.
3. Revert the application container to the previous tag and restore the pre-migration dump if a destructive migration occurred.

## 6. Integration Labeling Policy

- `MOCK_SIMULATION` — simulated local/academic responses (default). Never present as official government APIs.
- `PUBLIC_OPEN_DATA` — public open datasets where configured.
- `OFFICIAL_SANDBOX` / `OFFICIAL` — requires authorized partner credentials (e.g. DigiLocker, e-District).
