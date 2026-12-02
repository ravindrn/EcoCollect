
-- EcoCollect Waste Prediction AI
-- Migration 001: Create missing AI tables
-- Existing monthly_waste_loads table is preserved.

BEGIN;

-- =====================================================
-- 1. COLLECTION CALENDAR
-- =====================================================

CREATE TABLE public.collection_calendar (
    date DATE PRIMARY KEY,
    working_day INTEGER NOT NULL,

    CONSTRAINT collection_calendar_working_day_check
        CHECK (working_day IN (0, 1))
);


-- =====================================================
-- 2. DAILY COLLECTION HISTORY
-- =====================================================

CREATE TABLE public.daily_collection_history (
    date DATE PRIMARY KEY,
    collected_kg DOUBLE PRECISION NOT NULL,
    source_type VARCHAR(20) NOT NULL,

    CONSTRAINT daily_collection_history_collected_kg_check
        CHECK (collected_kg >= 0),

    CONSTRAINT daily_collection_history_source_type_check
        CHECK (source_type IN ('actual', 'synthetic'))
);


-- =====================================================
-- 3. DAILY HISTORY REPLACEMENT AUDIT
-- =====================================================

CREATE TABLE public.daily_collection_history_replacements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    record_date DATE NOT NULL,
    previous_kg DOUBLE PRECISION NOT NULL,
    previous_source VARCHAR(20) NOT NULL,
    replacement_kg DOUBLE PRECISION NOT NULL,
    replacement_source VARCHAR(20) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================
-- 4. DAILY FORECAST RUNS
-- =====================================================

CREATE TABLE public.forecast_runs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    forecast_as_of DATE NOT NULL,
    model_version VARCHAR(50) NOT NULL,
    data_source VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT forecast_runs_status_check
        CHECK (status IN ('completed', 'failed'))
);


-- =====================================================
-- 5. DAILY WASTE PREDICTIONS
-- =====================================================

CREATE TABLE public.waste_predictions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id BIGINT NOT NULL,
    target_date DATE NOT NULL,
    predicted_kg DOUBLE PRECISION NOT NULL,
    working_day INTEGER NOT NULL,
    unit VARCHAR(10) NOT NULL DEFAULT 'kg',

    CONSTRAINT waste_predictions_predicted_kg_check
        CHECK (predicted_kg >= 0),

    CONSTRAINT waste_predictions_unit_check
        CHECK (unit = 'kg'),

    CONSTRAINT waste_predictions_working_day_check
        CHECK (working_day IN (0, 1)),

    CONSTRAINT waste_predictions_run_id_target_date_key
        UNIQUE (run_id, target_date),

    CONSTRAINT waste_predictions_run_id_fkey
        FOREIGN KEY (run_id)
        REFERENCES public.forecast_runs(id)
        ON DELETE CASCADE
);


-- =====================================================
-- 6. MONTHLY FORECAST RUNS
-- =====================================================

CREATE TABLE public.monthly_forecast_runs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    forecast_month DATE NOT NULL,
    data_through_month DATE NOT NULL,
    data_source VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    input_hash VARCHAR(64),

    CONSTRAINT monthly_forecast_runs_status_check
        CHECK (status IN ('completed', 'failed'))
);


-- =====================================================
-- 7. MONTHLY FORECAST PREDICTIONS
-- =====================================================

CREATE TABLE public.monthly_forecast_predictions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id BIGINT NOT NULL,
    category VARCHAR(30) NOT NULL,
    selected_method VARCHAR(50) NOT NULL,
    actual_method VARCHAR(50) NOT NULL,
    predicted_loads DOUBLE PRECISION NOT NULL,
    unit VARCHAR(10) NOT NULL DEFAULT 'loads',

    CONSTRAINT monthly_forecast_predictions_category_check
        CHECK (category IN ('deg_loads', 'nondeg_loads')),

    CONSTRAINT monthly_forecast_predictions_predicted_loads_check
        CHECK (predicted_loads >= 0),

    CONSTRAINT monthly_forecast_predictions_unit_check
        CHECK (unit = 'loads'),

    CONSTRAINT monthly_forecast_predictions_run_id_category_key
        UNIQUE (run_id, category),

    CONSTRAINT monthly_forecast_predictions_run_id_fkey
        FOREIGN KEY (run_id)
        REFERENCES public.monthly_forecast_runs(id)
        ON DELETE CASCADE
);

COMMIT;

-- End of Migration 001
