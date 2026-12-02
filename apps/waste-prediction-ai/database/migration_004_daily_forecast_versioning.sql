
-- ==========================================
-- ECOCOLLECT WASTE PREDICTION AI
-- Migration 004
-- Daily Forecast Versioning
-- ==========================================

BEGIN;

-- Prevent indefinite waiting for database locks.
SET LOCAL lock_timeout = '10s';

-- ==========================================
-- 1. LOCK EXISTING FORECAST TABLES
-- ==========================================

LOCK TABLE public.forecast_runs
IN ACCESS EXCLUSIVE MODE;

LOCK TABLE public.waste_predictions
IN SHARE ROW EXCLUSIVE MODE;


-- ==========================================
-- 2. CAPTURE EXISTING RECORDS
-- ==========================================

CREATE TEMP TABLE forecast_runs_before
ON COMMIT DROP
AS
SELECT *
FROM public.forecast_runs;

CREATE TEMP TABLE waste_predictions_before
ON COMMIT DROP
AS
SELECT *
FROM public.waste_predictions;


-- ==========================================
-- 3. ADD VERSIONING METADATA
-- ==========================================

ALTER TABLE public.forecast_runs

ADD COLUMN input_hash VARCHAR(64),

ADD COLUMN model_hash VARCHAR(64),

ADD COLUMN algorithm_version VARCHAR(50),

ADD COLUMN history_through_date DATE,

ADD COLUMN actual_record_count INTEGER,

ADD COLUMN synthetic_record_count INTEGER,

ADD COLUMN missed_working_days INTEGER,

ADD COLUMN history_is_fresh BOOLEAN;


-- ==========================================
-- 4. VALIDATE INPUT HASH FORMAT
-- ==========================================

ALTER TABLE public.forecast_runs

ADD CONSTRAINT forecast_runs_input_hash_check

CHECK (
    input_hash IS NULL
    OR input_hash ~ '^[0-9a-f]{64}$'
);


-- ==========================================
-- 5. VALIDATE MODEL HASH FORMAT
-- ==========================================

ALTER TABLE public.forecast_runs

ADD CONSTRAINT forecast_runs_model_hash_check

CHECK (
    model_hash IS NULL
    OR model_hash ~ '^[0-9a-f]{64}$'
);


-- ==========================================
-- 6. VALIDATE HISTORICAL DATE
-- ==========================================

ALTER TABLE public.forecast_runs

ADD CONSTRAINT forecast_runs_history_date_check

CHECK (
    history_through_date IS NULL
    OR history_through_date <= forecast_as_of
);


-- ==========================================
-- 7. VALIDATE RECORD COUNTS
-- ==========================================

ALTER TABLE public.forecast_runs

ADD CONSTRAINT forecast_runs_actual_count_check

CHECK (
    actual_record_count IS NULL
    OR actual_record_count >= 0
),

ADD CONSTRAINT forecast_runs_synthetic_count_check

CHECK (
    synthetic_record_count IS NULL
    OR synthetic_record_count >= 0
),

ADD CONSTRAINT forecast_runs_missed_days_check

CHECK (
    missed_working_days IS NULL
    OR missed_working_days >= 0
);


-- ==========================================
-- 8. REQUIRE COMPLETE VERSIONING METADATA
-- ==========================================

ALTER TABLE public.forecast_runs

ADD CONSTRAINT forecast_runs_version_metadata_check

CHECK (
    (
        input_hash IS NULL
        AND model_hash IS NULL
        AND algorithm_version IS NULL
        AND history_through_date IS NULL
        AND actual_record_count IS NULL
        AND synthetic_record_count IS NULL
        AND missed_working_days IS NULL
        AND history_is_fresh IS NULL
    )
    OR
    (
        input_hash IS NOT NULL
        AND model_hash IS NOT NULL
        AND algorithm_version IS NOT NULL
        AND LENGTH(TRIM(algorithm_version)) > 0
        AND history_through_date IS NOT NULL
        AND actual_record_count IS NOT NULL
        AND synthetic_record_count IS NOT NULL
        AND missed_working_days IS NOT NULL
        AND history_is_fresh IS NOT NULL
        AND (
            actual_record_count::bigint
            + synthetic_record_count::bigint
        ) > 0
    )
);


-- ==========================================
-- 9. PREVENT DUPLICATE COMPLETED VERSIONS
-- ==========================================

CREATE UNIQUE INDEX forecast_runs_version_unique_idx

ON public.forecast_runs (
    forecast_as_of,
    model_version,
    input_hash
)

WHERE input_hash IS NOT NULL
AND status = 'completed';


-- ==========================================
-- 10. SUPPORT LATEST FORECAST RETRIEVAL
-- ==========================================

CREATE INDEX forecast_runs_latest_completed_idx

ON public.forecast_runs (
    forecast_as_of DESC,
    created_at DESC,
    id DESC
)

WHERE status = 'completed';


-- ==========================================
-- 11. REJECT NON-FINITE PREDICTION VALUES
-- ==========================================

ALTER TABLE public.waste_predictions

ADD CONSTRAINT waste_predictions_finite_kg_check

CHECK (
    predicted_kg < 'Infinity'::double precision
);


-- ==========================================
-- 12. VERIFY EXISTING RECORD PRESERVATION
-- ==========================================

DO $$
BEGIN

    IF EXISTS (
        SELECT *
        FROM forecast_runs_before

        EXCEPT ALL

        SELECT
            id,
            forecast_as_of,
            model_version,
            data_source,
            status,
            created_at
        FROM public.forecast_runs
    )
    OR EXISTS (
        SELECT
            id,
            forecast_as_of,
            model_version,
            data_source,
            status,
            created_at
        FROM public.forecast_runs

        EXCEPT ALL

        SELECT *
        FROM forecast_runs_before
    )
    THEN

        RAISE EXCEPTION
            'Existing forecast run records changed';

    END IF;


    IF EXISTS (
        SELECT *
        FROM waste_predictions_before

        EXCEPT ALL

        SELECT *
        FROM public.waste_predictions
    )
    OR EXISTS (
        SELECT *
        FROM public.waste_predictions

        EXCEPT ALL

        SELECT *
        FROM waste_predictions_before
    )
    THEN

        RAISE EXCEPTION
            'Existing prediction records changed';

    END IF;


    IF EXISTS (
        SELECT 1
        FROM public.forecast_runs
        WHERE input_hash IS NOT NULL
           OR model_hash IS NOT NULL
           OR algorithm_version IS NOT NULL
           OR history_through_date IS NOT NULL
           OR actual_record_count IS NOT NULL
           OR synthetic_record_count IS NOT NULL
           OR missed_working_days IS NOT NULL
           OR history_is_fresh IS NOT NULL
    )
    THEN

        RAISE EXCEPTION
            'Unexpected metadata on existing records';

    END IF;


    RAISE NOTICE
        'PASS: Existing forecast runs preserved';

    RAISE NOTICE
        'PASS: Existing waste predictions preserved';

    RAISE NOTICE
        'PASS: Legacy metadata remains NULL';

    RAISE NOTICE
        'PASS: Daily forecast versioning schema created';

END;
$$;


-- ==========================================
-- 13. COMMIT MIGRATION
-- ==========================================

COMMIT;
