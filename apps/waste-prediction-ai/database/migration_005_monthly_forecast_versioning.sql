
-- =====================================================
-- Migration 005: Monthly Forecast Versioning
-- EcoCollect Waste Prediction AI
-- =====================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- =====================================================
-- 1. LOCK MONTHLY TABLES DURING MIGRATION
-- =====================================================

LOCK TABLE
    public.monthly_waste_loads,
    public.monthly_forecast_runs,
    public.monthly_forecast_predictions
IN ACCESS EXCLUSIVE MODE;


-- =====================================================
-- 2. PRESERVE EXISTING RECORDS FOR VERIFICATION
-- =====================================================

CREATE TEMP TABLE migration_005_history_before
ON COMMIT DROP
AS
SELECT *
FROM public.monthly_waste_loads;


CREATE TEMP TABLE migration_005_runs_before
ON COMMIT DROP
AS
SELECT *
FROM public.monthly_forecast_runs;


CREATE TEMP TABLE migration_005_predictions_before
ON COMMIT DROP
AS
SELECT *
FROM public.monthly_forecast_predictions;


-- =====================================================
-- 3. VALIDATE SHA-256 INPUT FINGERPRINTS
-- =====================================================

ALTER TABLE public.monthly_forecast_runs
ADD CONSTRAINT monthly_forecast_runs_input_hash_check
CHECK (
    input_hash IS NULL
    OR input_hash ~ '^[0-9a-f]{64}$'
);


-- =====================================================
-- 4. PREVENT DUPLICATE COMPLETED FORECAST VERSIONS
-- =====================================================

CREATE UNIQUE INDEX monthly_forecast_runs_version_unique_idx
ON public.monthly_forecast_runs (
    forecast_month,
    data_through_month,
    input_hash
)
WHERE status = 'completed'
  AND input_hash IS NOT NULL;


-- =====================================================
-- 5. IMPROVE FORECAST RETRIEVAL
-- =====================================================

CREATE INDEX monthly_forecast_runs_latest_completed_idx
ON public.monthly_forecast_runs (
    forecast_month DESC,
    created_at DESC,
    id DESC
)
WHERE status = 'completed';


-- =====================================================
-- 6. REJECT NON-FINITE PREDICTIONS
-- =====================================================

ALTER TABLE public.monthly_forecast_predictions
ADD CONSTRAINT monthly_forecast_predictions_finite_loads_check
CHECK (
    predicted_loads >= 0
    AND predicted_loads < 'Infinity'::double precision
);


-- =====================================================
-- 7. REJECT NON-FINITE HISTORICAL COLLECTION LOADS
-- =====================================================

ALTER TABLE public.monthly_waste_loads
ADD CONSTRAINT monthly_waste_loads_finite_deg_check
CHECK (
    deg_loads >= 0
    AND deg_loads < 'Infinity'::double precision
);


ALTER TABLE public.monthly_waste_loads
ADD CONSTRAINT monthly_waste_loads_finite_nondeg_check
CHECK (
    nondeg_loads >= 0
    AND nondeg_loads < 'Infinity'::double precision
);


-- =====================================================
-- 8. VERIFY ALL EXISTING RECORDS REMAIN UNCHANGED
-- =====================================================

DO $$
BEGIN

    -- Verify historical records.

    IF EXISTS (
        SELECT *
        FROM migration_005_history_before

        EXCEPT ALL

        SELECT *
        FROM public.monthly_waste_loads
    )
    OR EXISTS (
        SELECT *
        FROM public.monthly_waste_loads

        EXCEPT ALL

        SELECT *
        FROM migration_005_history_before
    )
    THEN
        RAISE EXCEPTION
            'Monthly historical records changed';
    END IF;

    RAISE NOTICE
        'PASS: Existing monthly history preserved';


    -- Verify forecast runs.

    IF EXISTS (
        SELECT *
        FROM migration_005_runs_before

        EXCEPT ALL

        SELECT *
        FROM public.monthly_forecast_runs
    )
    OR EXISTS (
        SELECT *
        FROM public.monthly_forecast_runs

        EXCEPT ALL

        SELECT *
        FROM migration_005_runs_before
    )
    THEN
        RAISE EXCEPTION
            'Existing monthly forecast runs changed';
    END IF;

    RAISE NOTICE
        'PASS: Existing monthly forecast runs preserved';


    -- Verify forecast predictions.

    IF EXISTS (
        SELECT *
        FROM migration_005_predictions_before

        EXCEPT ALL

        SELECT *
        FROM public.monthly_forecast_predictions
    )
    OR EXISTS (
        SELECT *
        FROM public.monthly_forecast_predictions

        EXCEPT ALL

        SELECT *
        FROM migration_005_predictions_before
    )
    THEN
        RAISE EXCEPTION
            'Existing monthly forecast predictions changed';
    END IF;

    RAISE NOTICE
        'PASS: Existing monthly predictions preserved';

    RAISE NOTICE
        'PASS: Monthly forecast versioning safeguards created';

END;
$$;


-- =====================================================
-- 9. COMMIT MIGRATION
-- =====================================================

COMMIT;
