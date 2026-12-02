# Waste Prediction AI — Bope-Poddala

## Overview

Local PostgreSQL-integrated research prototype for seven-day collected waste forecasts in kilograms and next-month degradable/non-degradable collection forecasts in loads. The integrated UI is `apps/admin-web`; the main API is `apps/backend`.

## Architecture

Historical records → PostgreSQL → forecasting jobs → saved forecast versions → FastAPI → authenticated Express admin API → dashboard.

Read endpoints retrieve saved forecasts. Monthly actual additions and corrections trigger an authenticated internal forecasting job after the database transaction commits. A failed refresh does not undo saved actuals; refresh can be retried. Corrections retain previous forecast versions and an audit trail.

## Models

Daily: saved Random Forest Regressor (`models/random_forest_v1.joblib`), using day of week, working-day indicator, lag-7, lag-14 and rolling seven-day average features. Calendar and freshness checks apply. Prototype mode permits stale/synthetic history with warnings.

Monthly: Naive, Mean3, Simple Exponential Smoothing, Ridge AR(1), ARIMA. Rolling-origin backtesting computes MAE and WAPE; selection is independent for each waste category. The selection safeguards require at least 12 evaluation months and at least 5% MAE improvement over Naive for a competing method. With 16 historical months and 10 evaluation months, Naive remains selected. A failed selected method can fall back to Naive. Monthly forecasts target the month following the latest confirmed record, not necessarily the current calendar month. Loads are not kilograms.

## Local demo installation (Windows PowerShell)

Requirements: Python 3.12, uv, Node.js and npm compatible with the repository dependencies (tested with Node 26), PostgreSQL (tested with 19), and Git. Install PostgreSQL and ensure it is running. Use a local development database server, not a production server.

From the EcoCollect root:

```powershell
cd apps/backend
npm ci
.\node_modules\.bin\prisma.cmd generate --config prisma7.config.ts
cd ../admin-web
npm ci
cd ../waste-prediction-ai
uv sync --locked
cd ../..
```

Configure local `.env` files from the corresponding `.env.example` files. Set backend `DATABASE_URL` to a Prisma-compatible PostgreSQL URL, `JWT_SECRET` to a private random value of at least 32 characters, and `AI_INTERNAL_API_KEY` to a private random key. Set AI `DATABASE_URL` to a SQLAlchemy `postgresql+psycopg://` URL (without Prisma-only query parameters), `APP_MODE=prototype`, `MAX_MISSING_WORKING_DAYS=1`, and `INTERNAL_API_KEY` to the same internal key. Set backend `AI_SERVICE_BASE_URL`, `AI_REQUEST_TIMEOUT_MS` (10000) and `AI_REFRESH_TIMEOUT_MS` (60000). Set frontend `VITE_API_BASE_URL` to the backend API base URL. URL-encode special characters in database credentials.

Create an empty database named `ecocollect_demo` on the configured PostgreSQL server using pgAdmin or createdb. Both backend and AI connection settings must point to the same server. The installer targets this demo database explicitly; it does not create the database or install dependencies.

From the repository root run:

```powershell
.\setup.ps1
```

The installer deploys backend Prisma migrations, initializes waste tables and applies AI migrations 001, 004, 005 and 006, imports synthetic daily history and calendar data, seeds 16 synthetic monthly records (January 2025–April 2026), and saves initial forecasts. It preserves existing populated demo data on reruns. Do not run the schema dump or historical cleanup migrations as additional fresh-install steps. Do not use destructive import utilities against a live database.

Installer verification: rerun on a populated demo database passed; an isolated fresh database installation completed after correcting and resuming a monthly seed SQL error. An uninterrupted fresh installation after the correction remains unverified.

## Start the demo services

Use three separate PowerShell terminals. These examples assume the `.env` files are configured as above; temporary environment overrides avoid editing the main system configuration. Start from the repository root in each terminal.

AI:

```powershell
cd apps/waste-prediction-ai
$env:DATABASE_URL = uv run python -c "from dotenv import dotenv_values;from sqlalchemy.engine import make_url;print(make_url(dotenv_values('.env')['DATABASE_URL']).set(database='ecocollect_demo').render_as_string(hide_password=False))"
$env:APP_MODE = 'prototype'
uv run uvicorn main:app --host 127.0.0.1 --port 8001
```

Backend:

```powershell
cd apps/backend
$env:DATABASE_URL = node -e "const d=require('dotenv').parse(require('fs').readFileSync('.env'));const u=new URL(d.DATABASE_URL);u.pathname='/ecocollect_demo';console.log(u.toString())"
$env:PORT = '4001'
$env:AI_SERVICE_BASE_URL = 'http://127.0.0.1:8001'
$env:CORS_ORIGINS = 'http://localhost:5174,http://127.0.0.1:5174'
npm run dev
```

Frontend:

```powershell
cd apps/admin-web
$env:VITE_API_BASE_URL = 'http://localhost:4001/api/v1'
npm run dev -- --port 5174 --strictPort
```

Open http://localhost:5174. The installer does not create an administrator. A demo administrator must be provisioned separately using the backend's existing `hashPassword` function and Prisma user model, with role ADMIN and a unique private password. Verify `SELECT current_database()` returns `ecocollect_demo` before provisioning. Never copy real user credentials. Close the dedicated terminals after testing to discard temporary environment overrides.

## API interfaces

AI documentation: http://127.0.0.1:8001/docs

| Method | AI endpoint | Purpose |
|---|---|---|
| GET | /forecasts/daily | Saved daily forecast |
| GET | /forecasts/monthly | Saved monthly forecast |
| GET | /forecasts/accuracy | Eligible daily accuracy metrics |
| POST | /internal/forecasts/monthly/refresh | Generate monthly forecast; requires X-Internal-API-Key |

Admin endpoints (prefix `/api/v1/admin`, administrator authentication required):

| Method | Path |
|---|---|
| GET | /waste/forecast/daily |
| GET | /waste/forecast/monthly |
| GET | /waste/forecast/accuracy |
| GET | /waste/history |
| POST | /waste/actuals |
| PATCH | /waste/actuals/:month |
| POST | /waste/forecast/monthly/refresh |

Legacy `/predict/next-7-days` and `/predict/next-month-categories` endpoints are prototype interfaces, not the preferred integration path. Private CSV files are not distributed with the demo.

## Database and versioning

Daily tables: `daily_collection_history`, `collection_calendar`, `daily_collection_history_replacements`, `forecast_runs`, `waste_predictions`.

Monthly tables: `monthly_waste_loads`, `monthly_forecast_runs`, `monthly_forecast_predictions`, `monthly_waste_load_revisions`. The backend maintains the legacy `WasteRecord` table alongside confirmed monthly records in a transaction. Forecast input fingerprints identify versions and prevent duplicate saved runs for identical inputs. Monthly edits record old/new values, actor and timestamp. Dashboard chart shows the current Sri Lanka calendar year; all historical months remain available for forecasting and editing.

## Forecast jobs and scheduling

From the AI directory with the intended database environment verified:

```powershell
uv run python save_forecast.py
uv run python save_monthly_forecast.py
```

Monthly actual changes trigger the monthly job automatically. Daily scheduling is not configured or verified; `run_daily_forecast.ps1` is an existing manual job wrapper. A future scheduler should use Asia/Colombo time. Automated model retraining is not implemented.

## Testing and verification

AI unit/regression tests (from AI directory):

```powershell
uv run python -m unittest test_daily_safeguards test_daily_versioning test_monthly_versioning
```

PostgreSQL integration tests: `test_daily_postgres_integration.py` and `test_monthly_postgres_integration.py`. Inspect their database requirements and use isolated test databases only; never run them against live data.

Backend: `npm run typecheck`, `npm run build`, `npm test`. Admin web: `npm run build`.

Reported local results: 105 cumulative AI tests and two backend tests passed across development checkpoints; not a single final full-suite run. Frontend build passed with a bundle-size warning. Demo administrator login and end-to-end historical editing passed. Editing April 2026 synthetic values from 59/32 to 60/33 produced a new May forecast, preserved the original run, retained 16 records in both monthly tables and recorded one audit entry. Both selected and actual methods were Naive. Full latest comparison scores were not independently inspected.

## Data quality and limitations

The verified daily database contains 648 synthetic observations and no actual observations; latest historical date October 24, 2026. The demo calendar contains 457 dates. Seven audit observations mentioned in older documentation are not present in the verified active database. Daily real-world accuracy is not established; accuracy endpoint reports insufficient eligible data. Monthly demo values are synthetic even though the current monthly source label uses COUNCIL_MONTHLY_RECORDS. Genuine local monthly history ends April 2026 and is excluded from Git. Non-degradable historical errors were relatively high. New confirmed data is required for operational forecasts.

## Security and deployment

Do not commit .env files, credentials, private datasets, database dumps or temporary source-review files. Review synthetic data, model artifacts, example environment files and migration scripts before publication. Rotate exposed credentials. Coordinate cleanup of sensitive files in previous remote commits with the repository owner; ignore rules do not erase history. Keep the AI internal service private in deployment. Cloud hosting, scheduling, production security, monitoring, real data ingestion and operational validation remain incomplete.

**Status: locally integrated and tested research prototype; not production-ready.**

## Automatic Daily Forecast Scheduling

The FastAPI service automatically manages daily waste forecasting through `daily_scheduler.py`.

- Automatically executes the daily forecasting job on application startup.
- Uses the Asia/Colombo timezone.
- Checks for date changes every 60 seconds.
- Generates a rolling seven-day forecast.
- Reuses existing matching forecast versions to prevent duplicate database records.
- Retries failed forecasting jobs after 60 seconds.
- Runs forecasting in a background thread.
- Supports graceful application shutdown.
- Enables automatic daily forecasting only in prototype mode.

### Testing

Run the scheduler unit test:

```bash
uv run python -m unittest test_daily_scheduler -v
```

The test verifies simulated date rollover, daily execution and same-day duplicate prevention.

### Limitations

The AI service must be running for scheduled forecasting. If stopped, forecasting resumes on the next startup. An open dashboard may require refreshing to display new predictions.

The daily model uses synthetic prototype data and has not been validated for operational use. Actual midnight rollover and automatic retry behaviour require further runtime verification.