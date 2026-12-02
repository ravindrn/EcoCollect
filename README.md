# EcoCollect

**AI-Powered Smart Waste Management System with IoT Integration**

University of Ruhuna — Department of Computer Science — Final Year Project

Target area: Bope-Poddala, Sri Lanka.

## Team components

| Component | Technology |
|---|---|
| Citizen mobile app | React Native, Expo, TypeScript |
| Driver and collection app | React Native, TypeScript |
| Admin web dashboard | React, TypeScript, Vite |
| Waste Prediction AI | Python, FastAPI |
| Route Optimization AI (project component) | Python, FastAPI, OR-Tools |
| SmartSort IoT prototype (project component) | ESP32, MQTT |

Shared backend: Node.js, Express, TypeScript, PostgreSQL, Prisma. The project architecture also includes PostGIS.

## Monorepo layout

```text
apps/
  admin-dashboard/
  admin-web/             # Integrated admin dashboard
  backend/               # Main TypeScript API
  citizen-mobile/
  driver-mobile/
  waste-prediction-ai/   # Forecasting service
setup.ps1                # Local demo database initialization
```

## Waste prediction integration

Historical data → PostgreSQL → Python forecasting → PostgreSQL → FastAPI → Express backend → Admin dashboard.

The dashboard retrieves saved seven-day collection forecasts (kg) and monthly category forecasts (loads). Administrators can correct historical monthly records and automatically refresh forecasts. Previous forecast versions and correction audit records are retained.

See [Waste Prediction AI documentation](apps/waste-prediction-ai/README.md) for dependencies, demo installation, startup, testing and limitations.

## Security and status

Never commit credentials, private council datasets or database backups. Use synthetic demo data for demonstrations. Previously committed sensitive files require a coordinated repository-history review.

The waste prediction integration has been tested locally. This does not establish production readiness or real-world forecasting accuracy. Other team components are outside the scope of this integration verification.
