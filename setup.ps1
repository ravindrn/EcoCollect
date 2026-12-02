$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backend = Join-Path $root 'apps\backend'
$ai = Join-Path $root 'apps\waste-prediction-ai'
$oldUrl = $env:DATABASE_URL
$oldMode = $env:APP_MODE
function Check-Exit { if ($LASTEXITCODE -ne 0) { throw 'Setup command failed. Review the preceding output.' } }
try {
    Set-Location $backend
    $env:DATABASE_URL = node -e "const d=require('dotenv').parse(require('fs').readFileSync('.env'));const u=new URL(d.DATABASE_URL);u.pathname='/ecocollect_demo';console.log(u.toString())"
    Check-Exit
    if (([uri]$env:DATABASE_URL).AbsolutePath -ne '/ecocollect_demo') { throw 'Unsafe database target' }
    & .\node_modules\.bin\prisma.cmd migrate deploy --config prisma7.config.ts
    Check-Exit
    Set-Location $ai
    $env:DATABASE_URL = uv run python -c "from dotenv import dotenv_values;from sqlalchemy.engine import make_url;print(make_url(dotenv_values('.env')['DATABASE_URL']).set(database='ecocollect_demo').render_as_string(hide_password=False))"
    Check-Exit
    $env:APP_MODE = 'prototype'
    $python = @'
import os
from pathlib import Path
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
import runpy
u = make_url(os.environ['DATABASE_URL'])
if u.database != 'ecocollect_demo':
    raise RuntimeError('Unsafe database target')
e = create_engine(u)
with e.connect() as c:
    if c.execute(text('SELECT current_database()')).scalar_one() != 'ecocollect_demo':
        raise RuntimeError('Wrong database')
# Execute each existing transactional migration only when its schema is absent.
with e.begin() as c:
    c.exec_driver_sql('''CREATE TABLE IF NOT EXISTS public."WasteRecord" (id text PRIMARY KEY, month text NOT NULL, "degradableLoads" double precision NOT NULL, "nonDegradableLoads" double precision NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)''')
    c.exec_driver_sql('''CREATE TABLE IF NOT EXISTS public.monthly_waste_loads (month date PRIMARY KEY, nondeg_loads double precision NOT NULL CHECK(nondeg_loads>=0), deg_loads double precision NOT NULL CHECK(deg_loads>=0), status varchar(20) NOT NULL DEFAULT 'confirmed')''')
checks = [
 ('migration_001_missing_ai_tables.sql', "SELECT to_regclass('public.forecast_runs') IS NOT NULL"),
 ('migration_004_daily_forecast_versioning.sql', "SELECT to_regclass('public.forecast_runs_version_unique_idx') IS NOT NULL"),
 ('migration_005_monthly_forecast_versioning.sql', "SELECT to_regclass('public.monthly_forecast_runs_version_unique_idx') IS NOT NULL"),
 ('migration_006_monthly_revisions.sql', "SELECT to_regclass('public.monthly_waste_load_revisions') IS NOT NULL"),
]
for filename, query in checks:
    with e.connect() as c:
        exists = c.execute(text(query)).scalar_one()
    if exists:
        print('Skipping existing:', filename)
        continue
    raw = e.raw_connection()
    try:
        with raw.cursor() as cur:
            cur.execute(Path('database', filename).read_text(encoding='utf-8-sig'))
        raw.commit()
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.close()
    print('Applied:', filename)
with e.connect() as c:
    h = c.execute(text('SELECT count(*) FROM public.daily_collection_history')).scalar_one()
    k = c.execute(text('SELECT count(*) FROM public.collection_calendar')).scalar_one()
if h == k == 0:
    initializer = runpy.run_path(str(Path("database", "initialize_daily_data.py").resolve()))
    try:
        history = initializer["load_history"]()
        if not history.source_type.eq("synthetic").all():
            raise RuntimeError("Demo history must be synthetic")
        initializer["initialize_database"](history, initializer["load_calendar"]())
    finally:
        initializer["engine"].dispose()
elif h and k:
    print('Daily data already present; preserving it')
else:
    raise RuntimeError('Partial daily initialization; inspect database')
with e.begin() as c:
    c.exec_driver_sql('LOCK TABLE public.monthly_waste_loads, public."WasteRecord" IN SHARE ROW EXCLUSIVE MODE')
    m = c.execute(text('SELECT count(*) FROM public.monthly_waste_loads')).scalar_one()
    w = c.execute(text('SELECT count(*) FROM public."WasteRecord"')).scalar_one()
    if m == w == 0:
        c.exec_driver_sql("""INSERT INTO public.monthly_waste_loads(month,nondeg_loads,deg_loads,status) SELECT month::date,12+(MOD(i*7,23)),35+(MOD(i*5,28)),'confirmed' FROM generate_series(DATE '2025-01-01',DATE '2026-04-01',INTERVAL '1 month') WITH ORDINALITY AS g(month,i)""")
        c.exec_driver_sql('''INSERT INTO public."WasteRecord"(id,month,"degradableLoads","nonDegradableLoads") SELECT 'demo-'||to_char(month,'YYYY-MM'),to_char(month,'YYYY-MM'),deg_loads,nondeg_loads FROM public.monthly_waste_loads''')
    elif m and m == w:
        print('Monthly data already present; preserving it')
    else:
        raise RuntimeError('Partial monthly initialization; inspect database')
e.dispose()
'@
    $python | uv run python -
    Check-Exit
    uv run python save_forecast.py
    Check-Exit
    uv run python save_monthly_forecast.py
    Check-Exit
    Write-Host 'Demo database setup completed.'
} finally {
    $env:DATABASE_URL = $oldUrl
    $env:APP_MODE = $oldMode
    Set-Location $root
}

