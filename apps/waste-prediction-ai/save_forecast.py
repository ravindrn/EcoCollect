
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path

import numpy as np
import pandas as pd

from sqlalchemy import text

from database import get_engine

from forecasting import (
    forecast_next_7_days,
    validate_history,
    validate_calendar
)

from config import APP_MODE, MAX_MISSING_WORKING_DAYS

from freshness import check_history_freshness

from daily_versioning import (
    build_daily_version,
    load_versioned_model,
    FORECAST_HORIZON_DAYS
)


# ==========================================
# CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = (
    BASE_DIR / "models" / "random_forest_v1.joblib"
)

MODEL_VERSION = "rf_v1"

TIMEZONE = ZoneInfo("Asia/Colombo")

DATA_SOURCE = "SYNTHETIC_PROTOTYPE"


# ==========================================
# 1. CURRENT SRI LANKAN DATE
# ==========================================

def get_forecast_date():

    return datetime.now(TIMEZONE).date()


# ==========================================
# 2. PRODUCTION SAFETY GUARD
# ==========================================

def ensure_prototype_mode():

    if APP_MODE != "prototype":

        raise RuntimeError(
            "PRODUCTION FORECAST BLOCKED: "
            "Verified actual-data forecasting "
            "is not implemented yet."
        )


# ==========================================
# 3. READ DATABASE INPUTS
# ==========================================

def load_forecasting_data(engine):

    with engine.connect().execution_options(
        isolation_level="REPEATABLE READ"
    ) as connection:

        with connection.begin():

            connection.execute(
                text("SET TRANSACTION READ ONLY")
            )

            history = pd.read_sql(
                text("""
                    SELECT
                        date,
                        collected_kg,
                        source_type
                    FROM public.daily_collection_history
                    ORDER BY date
                """),
                connection,
                parse_dates=["date"]
            )

            calendar = pd.read_sql(
                text("""
                    SELECT
                        date,
                        working_day
                    FROM public.collection_calendar
                    ORDER BY date
                """),
                connection,
                parse_dates=["date"]
            )

    history = validate_history(history)

    calendar = validate_calendar(calendar)

    if "source_type" not in history.columns:

        raise ValueError(
            "History is missing source_type"
        )

    if not history["source_type"].isin(
        ["actual", "synthetic"]
    ).all():

        raise ValueError(
            "History contains invalid source types"
        )

    return history, calendar


# ==========================================
# 4. VALIDATE FORECAST PREDICTIONS
# ==========================================

def validate_predictions(
    predictions,
    as_of_date
):

    if not isinstance(predictions, pd.DataFrame):

        raise ValueError(
            "Forecast must be a Pandas DataFrame"
        )

    if len(predictions) != FORECAST_HORIZON_DAYS:

        raise ValueError(
            "Expected exactly seven predictions"
        )

    required_columns = {
        "date",
        "predicted_kg",
        "working_day"
    }

    missing_columns = (
        required_columns - set(predictions.columns)
    )

    if missing_columns:

        raise ValueError(
            f"Missing forecast columns: {missing_columns}"
        )

    predictions = predictions.copy()

    predictions["date"] = pd.to_datetime(
        predictions["date"],
        errors="raise"
    )

    if predictions["date"].isna().any():

        raise ValueError(
            "Invalid forecast dates"
        )

    if predictions["date"].duplicated().any():

        raise ValueError(
            "Duplicate forecast dates"
        )

    predictions["predicted_kg"] = pd.to_numeric(
        predictions["predicted_kg"],
        errors="raise"
    )

    values = predictions["predicted_kg"].to_numpy(
        dtype=float
    )

    if not np.isfinite(values).all():

        raise ValueError(
            "Invalid or non-finite forecast values"
        )

    if (values < 0).any():

        raise ValueError(
            "Negative forecast detected"
        )

    expected_dates = pd.date_range(
        start=(
            pd.Timestamp(as_of_date)
            + pd.Timedelta(days=1)
        ),
        periods=FORECAST_HORIZON_DAYS,
        freq="D"
    )

    if not pd.DatetimeIndex(
        predictions["date"]
    ).equals(expected_dates):

        raise ValueError(
            "Forecast dates must be seven "
            "consecutive days"
        )

    if not predictions["working_day"].isin(
        [0, 1]
    ).all():

        raise ValueError(
            "Invalid working_day values"
        )

    non_working = predictions[
        predictions["working_day"] == 0
    ]

    if (non_working["predicted_kg"] != 0).any():

        raise ValueError(
            "Non-working day has nonzero prediction"
        )

    predictions["working_day"] = (
        predictions["working_day"].astype(int)
    )

    return predictions


# ==========================================
# 5. GENERATE RANDOM FOREST FORECAST
# ==========================================

def generate_forecast(
    history,
    calendar,
    as_of_date,
    model=None
):

    ensure_prototype_mode()

    history = validate_history(history)

    calendar = validate_calendar(calendar)

    if "source_type" not in history.columns:

        raise ValueError(
            "History is missing source_type"
        )

    if not history["source_type"].isin(
        ["actual", "synthetic"]
    ).all():

        raise ValueError(
            "Invalid historical source types"
        )

    # Preserve compatibility with existing
    # three-argument function calls.

    if model is None:

        model, _ = load_versioned_model(
            MODEL_PATH
        )

    predictions = forecast_next_7_days(
        model=model,
        history=history,
        calendar=calendar,
        as_of_date=as_of_date.isoformat()
    )

    return validate_predictions(
        predictions,
        as_of_date
    )


# ==========================================
# 6. FIND MATCHING FORECAST VERSION
# ==========================================

def find_existing_run(
    connection,
    as_of_date,
    input_hash
):

    return connection.execute(
        text("""
            SELECT id
            FROM public.forecast_runs
            WHERE forecast_as_of = :forecast_as_of
              AND model_version = :model_version
              AND input_hash = :input_hash
              AND status = 'completed'
            ORDER BY id DESC
            LIMIT 1
        """),
        {
            "forecast_as_of": as_of_date,
            "model_version": MODEL_VERSION,
            "input_hash": input_hash
        }
    ).scalar_one_or_none()


# ==========================================
# 7. LOAD SAVED PREDICTIONS
# ==========================================

def load_saved_predictions(
    connection,
    run_id,
    as_of_date
):

    predictions = pd.read_sql(
        text("""
            SELECT
                target_date AS date,
                predicted_kg,
                working_day,
                unit
            FROM public.waste_predictions
            WHERE run_id = :run_id
            ORDER BY target_date
        """),
        connection,
        params={
            "run_id": int(run_id)
        },
        parse_dates=["date"]
    )

    if not predictions["unit"].eq("kg").all():

        raise ValueError(
            "Saved forecast contains invalid units"
        )

    return validate_predictions(
        predictions,
        as_of_date
    )


# ==========================================
# 8. INSERT FORECAST RUN AND METADATA
# ==========================================

def insert_forecast_run(
    connection,
    as_of_date,
    version
):

    ensure_prototype_mode()

    result = connection.execute(
        text("""
            INSERT INTO public.forecast_runs (
                forecast_as_of,
                model_version,
                data_source,
                status,
                input_hash,
                model_hash,
                algorithm_version,
                history_through_date,
                actual_record_count,
                synthetic_record_count,
                missed_working_days,
                history_is_fresh
            )
            VALUES (
                :forecast_as_of,
                :model_version,
                :data_source,
                'completed',
                :input_hash,
                :model_hash,
                :algorithm_version,
                :history_through_date,
                :actual_record_count,
                :synthetic_record_count,
                :missed_working_days,
                :history_is_fresh
            )
            RETURNING id
        """),
        {
            "forecast_as_of": as_of_date,
            "model_version": MODEL_VERSION,
            "data_source": DATA_SOURCE,

            "input_hash": version["input_hash"],

            "model_hash": version["model_hash"],

            "algorithm_version": (
                version["algorithm_version"]
            ),

            "history_through_date": (
                version["history_through_date"]
            ),

            "actual_record_count": (
                version["actual_record_count"]
            ),

            "synthetic_record_count": (
                version["synthetic_record_count"]
            ),

            "missed_working_days": (
                version["missed_working_days"]
            ),

            "history_is_fresh": (
                version["history_is_fresh"]
            )
        }
    )

    return int(result.scalar_one())


# ==========================================
# 9. INSERT FORECAST PREDICTIONS
# ==========================================

def insert_predictions(
    connection,
    run_id,
    predictions,
    as_of_date
):

    ensure_prototype_mode()

    predictions = validate_predictions(
        predictions,
        as_of_date
    )

    records = []

    for row in predictions.itertuples(
        index=False
    ):

        records.append({
            "run_id": int(run_id),

            "target_date": pd.Timestamp(
                row.date
            ).date(),

            "predicted_kg": float(
                row.predicted_kg
            ),

            "working_day": int(
                row.working_day
            )
        })

    connection.execute(
        text("""
            INSERT INTO public.waste_predictions (
                run_id,
                target_date,
                predicted_kg,
                working_day,
                unit
            )
            VALUES (
                :run_id,
                :target_date,
                :predicted_kg,
                :working_day,
                'kg'
            )
        """),
        records
    )


# ==========================================
# 10. TRANSACTIONAL FORECAST VERSIONING
# ==========================================

def save_predictions(
    engine,
    history,
    calendar,
    as_of_date,
    model,
    version
):

    ensure_prototype_mode()

    with engine.connect().execution_options(
        isolation_level="READ COMMITTED"
    ) as connection:

        with connection.begin():

            forecast_key = (
                f"daily:{as_of_date.isoformat()}:"
                f"{MODEL_VERSION}"
            )

            # Prevent concurrent forecast jobs
            # from creating duplicate versions.

            connection.execute(
                text("""
                    SELECT pg_advisory_xact_lock(
                        hashtextextended(
                            CAST(:forecast_key AS text),
                            0
                        )
                    )
                """),
                {
                    "forecast_key": forecast_key
                }
            )

            existing_run_id = find_existing_run(
                connection=connection,
                as_of_date=as_of_date,
                input_hash=version["input_hash"]
            )

            # ----------------------------------
            # REUSE EXISTING MATCHING VERSION
            # ----------------------------------

            if existing_run_id is not None:

                predictions = load_saved_predictions(
                    connection=connection,
                    run_id=existing_run_id,
                    as_of_date=as_of_date
                )

                return (
                    int(existing_run_id),
                    False,
                    predictions
                )

            # ----------------------------------
            # GENERATE NEW VERSION
            # ----------------------------------

            print(
                "\nNo matching forecast version found."
            )

            print(
                "Generating seven-day forecast..."
            )

            predictions = generate_forecast(
                history=history,
                calendar=calendar,
                as_of_date=as_of_date,
                model=model
            )

            # ----------------------------------
            # SAVE RUN METADATA
            # ----------------------------------

            run_id = insert_forecast_run(
                connection=connection,
                as_of_date=as_of_date,
                version=version
            )

            # ----------------------------------
            # SAVE SEVEN PREDICTIONS
            # ----------------------------------

            insert_predictions(
                connection=connection,
                run_id=run_id,
                predictions=predictions,
                as_of_date=as_of_date
            )

            # ----------------------------------
            # VERIFY SAVED PREDICTIONS
            # ----------------------------------

            saved_predictions = (
                load_saved_predictions(
                    connection=connection,
                    run_id=run_id,
                    as_of_date=as_of_date
                )
            )

            if not np.array_equal(
                predictions["predicted_kg"].to_numpy(
                    dtype=float
                ),
                saved_predictions["predicted_kg"].to_numpy(
                    dtype=float
                )
            ):

                raise RuntimeError(
                    "Saved prediction values do not "
                    "match generated values"
                )

            if not np.array_equal(
                predictions["working_day"].to_numpy(
                    dtype=int
                ),
                saved_predictions["working_day"].to_numpy(
                    dtype=int
                )
            ):

                raise RuntimeError(
                    "Saved working days do not "
                    "match generated values"
                )

            return (
                run_id,
                True,
                saved_predictions
            )


# ==========================================
# 11. COMPLETE DAILY FORECAST JOB
# ==========================================

def run_daily_forecast_job(
    as_of_date=None
):

    ensure_prototype_mode()

    if as_of_date is None:

        as_of_date = get_forecast_date()

    as_of_timestamp = pd.Timestamp(
        as_of_date
    ).normalize()

    if pd.isna(as_of_timestamp):

        raise ValueError(
            "Invalid forecast date"
        )

    if as_of_timestamp.tzinfo is not None:

        raise ValueError(
            "Forecast date must be timezone-naive"
        )

    as_of_date = as_of_timestamp.date()

    print("\n======================================")
    print("ECOCOLLECT WASTE PREDICTION AI")
    print("DAILY FORECAST VERSIONING")
    print("======================================")

    print(
        "Forecast as of:",
        as_of_date.isoformat()
    )

    print(
        "Application mode:",
        APP_MODE
    )

    print(
        "Model version:",
        MODEL_VERSION
    )

    print("\nConnecting to PostgreSQL...")

    engine = get_engine()

    try:

        # --------------------------------------
        # LOAD DATABASE INPUTS
        # --------------------------------------

        history, calendar = (
            load_forecasting_data(engine)
        )

        print("\nDATABASE RECORDS")

        print(
            "Daily records:",
            len(history)
        )

        print(
            "Calendar records:",
            len(calendar)
        )

        # --------------------------------------
        # CHECK HISTORY FRESHNESS
        # --------------------------------------

        freshness = check_history_freshness(
            history=history,
            calendar=calendar,
            as_of_date=as_of_date,
            max_missing_working_days=(
                MAX_MISSING_WORKING_DAYS
            )
        )

        print("\nHISTORY FRESHNESS")

        print(
            "Latest history date:",
            freshness["last_history_date"]
        )

        print(
            "Missed working days:",
            freshness["missed_working_days"]
        )

        print(
            "History fresh:",
            freshness["is_fresh"]
        )

        if not freshness["is_fresh"]:

            print(
                "\nWARNING: Prototype forecast uses "
                "stale historical data."
            )

            print(
                "Predictions may depend on recursively "
                "generated historical estimates."
            )

        print(
            "\nWARNING: Daily forecasting uses a "
            "prototype model that has not been "
            "validated for operational use."
        )

        # --------------------------------------
        # LOAD AND HASH THE SAME MODEL BYTES
        # --------------------------------------

        print("\nLoading trained model...")

        model, model_hash = (
            load_versioned_model(MODEL_PATH)
        )

        # --------------------------------------
        # BUILD FORECAST INPUT VERSION
        # --------------------------------------

        version = build_daily_version(
            history=history,
            calendar=calendar,
            as_of_date=as_of_date,
            model_version=MODEL_VERSION,
            model_hash=model_hash,
            data_source=DATA_SOURCE
        )

        print("\nVERSION METADATA")

        print(
            "Input hash:",
            version["input_hash"]
        )

        print(
            "Model hash:",
            version["model_hash"]
        )

        print(
            "Algorithm version:",
            version["algorithm_version"]
        )

        print(
            "History through date:",
            version["history_through_date"]
        )

        print(
            "Actual records:",
            version["actual_record_count"]
        )

        print(
            "Synthetic records:",
            version["synthetic_record_count"]
        )

        print(
            "Missed working days:",
            version["missed_working_days"]
        )

        print(
            "History fresh:",
            version["history_is_fresh"]
        )

        # --------------------------------------
        # CREATE OR REUSE FORECAST VERSION
        # --------------------------------------

        print(
            "\nChecking saved forecast versions..."
        )

        run_id, created, predictions = (
            save_predictions(
                engine=engine,
                history=history,
                calendar=calendar,
                as_of_date=as_of_date,
                model=model,
                version=version
            )
        )

        # --------------------------------------
        # DISPLAY ACTUAL SAVED RESULT
        # --------------------------------------

        total_kg = float(
            predictions["predicted_kg"].sum()
        )

        print("\n======================================")

        if created:

            print(
                "PASS: NEW FORECAST VERSION SAVED"
            )

        else:

            print(
                "PASS: EXISTING FORECAST VERSION REUSED"
            )

        print("======================================")

        print(
            "Forecast run ID:",
            run_id
        )

        print(
            "Forecast as of:",
            as_of_date.isoformat()
        )

        print(
            "Prediction count:",
            len(predictions)
        )

        print(
            "Saved forecast total:",
            round(total_kg, 2),
            "kg"
        )

        print(
            "Data source:",
            DATA_SOURCE
        )

        print(
            "History fresh:",
            version["history_is_fresh"]
        )

        print("\nSAVED FORECAST PREDICTIONS")

        print(
            predictions.to_string(index=False)
        )

        return {
            "run_id": run_id,

            "created": created,

            "forecast_as_of": (
                as_of_date.isoformat()
            ),

            "model_version": MODEL_VERSION,

            "data_source": DATA_SOURCE,

            "input_hash": version["input_hash"],

            "prediction_count": len(predictions),

            "total_kg": round(total_kg, 2),

            "history_is_fresh": (
                version["history_is_fresh"]
            ),

            "missed_working_days": (
                version["missed_working_days"]
            ),

            "app_mode": APP_MODE,

            "is_prototype": True,

            "operationally_validated": False
        }

    finally:

        engine.dispose()


# ==========================================
# 12. APPLICATION ENTRY POINT
# ==========================================

def main():

    run_daily_forecast_job()


if __name__ == "__main__":

    main()
