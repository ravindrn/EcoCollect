
import logging
import math

import pandas as pd

from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from config import APP_MODE
from database import get_engine

from save_monthly_forecast import calculate_input_hash, DATA_SOURCE as MONTHLY_DATA_SOURCE

from daily_versioning import (
    build_daily_version,
    calculate_model_hash,
    FORECAST_HORIZON_DAYS
)

from save_forecast import (
    get_forecast_date,
    load_saved_predictions,
    MODEL_PATH,
    MODEL_VERSION,
    DATA_SOURCE
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/forecasts",
    tags=["Saved Forecasts"]
)


# ==========================================
# 1. DAILY FORECAST VERSION SELECTION
# ==========================================

def select_daily_run(
    connection,
    as_of_date,
    current_input_hash
):

    # First, search for the exact current version.

    run = connection.execute(
        text("""
            SELECT *
            FROM public.forecast_runs
            WHERE forecast_as_of = :forecast_as_of
              AND model_version = :model_version
              AND data_source = :data_source
              AND input_hash = :input_hash
              AND status = 'completed'
            ORDER BY id DESC
            LIMIT 1
        """),
        {
            "forecast_as_of": as_of_date,
            "model_version": MODEL_VERSION,
            "data_source": DATA_SOURCE,
            "input_hash": current_input_hash
        }
    ).mappings().first()

    if run is not None:

        return run, True

    # No exact match exists.
    # Retrieve the latest eligible saved forecast.
    # Never select a future-dated forecast.

    run = connection.execute(
        text("""
            SELECT *
            FROM public.forecast_runs
            WHERE status = 'completed'
              AND forecast_as_of <= :forecast_as_of
              AND model_version = :model_version
              AND data_source = :data_source
            ORDER BY
                forecast_as_of DESC,
                created_at DESC,
                id DESC
            LIMIT 1
        """),
        {
            "forecast_as_of": as_of_date,
            "model_version": MODEL_VERSION,
            "data_source": DATA_SOURCE
        }
    ).mappings().first()

    return run, False


# ==========================================
# 2. GET VERSION-AWARE DAILY FORECAST
# ==========================================

@router.get("/daily")
def get_latest_daily_forecast():

    engine = None

    # --------------------------------------
    # Production protection
    # --------------------------------------

    if APP_MODE != "prototype":

        raise HTTPException(
            status_code=503,
            detail=(
                "Production daily forecasting is "
                "not operationally validated"
            )
        )

    try:

        as_of_date = get_forecast_date()

        # Hash the model without loading it.
        # A GET request does not perform inference.

        model_hash = calculate_model_hash(
            MODEL_PATH
        )

        engine = get_engine()

        with engine.connect().execution_options(
            isolation_level="REPEATABLE READ"
        ) as connection:

            with connection.begin():

                connection.execute(
                    text("SET TRANSACTION READ ONLY")
                )

                # ----------------------------------
                # READ CURRENT HISTORICAL DATA
                # ----------------------------------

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

                # ----------------------------------
                # READ CURRENT COLLECTION CALENDAR
                # ----------------------------------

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

                # ----------------------------------
                # CALCULATE CURRENT INPUT VERSION
                # ----------------------------------

                current_version = build_daily_version(
                    history=history,
                    calendar=calendar,
                    as_of_date=as_of_date,
                    model_version=MODEL_VERSION,
                    model_hash=model_hash,
                    data_source=DATA_SOURCE
                )

                current_input_hash = (
                    current_version["input_hash"]
                )

                # ----------------------------------
                # SELECT MATCHING OR FALLBACK RUN
                # ----------------------------------

                run, forecast_is_current = (
                    select_daily_run(
                        connection=connection,
                        as_of_date=as_of_date,
                        current_input_hash=(
                            current_input_hash
                        )
                    )
                )

                if run is None:

                    raise HTTPException(
                        status_code=404,
                        detail=(
                            "No eligible saved daily "
                            "forecasts available"
                        )
                    )

                # ----------------------------------
                # LOAD AND VALIDATE PREDICTIONS
                # ----------------------------------

                predictions = load_saved_predictions(
                    connection=connection,
                    run_id=run["id"],
                    as_of_date=run["forecast_as_of"]
                )

        # --------------------------------------
        # IDENTIFY VERSION STATUS
        # --------------------------------------

        is_legacy_forecast = (
            run["input_hash"] is None
        )

        if forecast_is_current:

            version_status = "current"

        elif is_legacy_forecast:

            version_status = "legacy"

        else:

            version_status = "outdated"

        # --------------------------------------
        # BUILD WARNINGS
        # --------------------------------------

        warnings = [
            (
                "Daily forecasting uses a prototype "
                "model that has not been validated "
                "for operational use."
            )
        ]

        if not current_version["history_is_fresh"]:

            warnings.append(
                "Current historical collection "
                "data is stale."
            )

        if run["history_is_fresh"] is False:

            warnings.append(
                "The saved forecast was generated "
                "using stale historical data."
            )

        if is_legacy_forecast:

            warnings.append(
                "The saved forecast has no recorded "
                "input fingerprint or version metadata."
            )

        if not forecast_is_current:

            warnings.append(
                "The saved forecast does not match "
                "the current forecasting inputs. "
                "A refresh is required."
            )

        if run["forecast_as_of"] != as_of_date:

            warnings.append(
                "The saved forecast was generated "
                "for an earlier reference date."
            )

        # --------------------------------------
        # BUILD PREDICTION RESPONSE
        # --------------------------------------

        prediction_rows = []

        for row in predictions.itertuples(
            index=False
        ):

            prediction_rows.append({
                "date": pd.Timestamp(
                    row.date
                ).strftime("%Y-%m-%d"),

                "predicted_kg": float(
                    row.predicted_kg
                ),

                "working_day": int(
                    row.working_day
                ),

                "unit": row.unit
            })

        # --------------------------------------
        # RETURN BACKWARD-COMPATIBLE RESPONSE
        # --------------------------------------

        return {
            "run_id": int(run["id"]),

            "forecast_as_of": (
                run["forecast_as_of"].isoformat()
            ),

            "model_version": run["model_version"],

            "data_source": run["data_source"],

            "created_at": (
                run["created_at"].isoformat()
            ),

            # Version identification

            "input_hash": run["input_hash"],

            "current_input_hash": current_input_hash,

            "model_hash": run["model_hash"],

            "current_model_hash": model_hash,

            "algorithm_version": (
                run["algorithm_version"]
            ),

            "current_algorithm_version": (
                current_version["algorithm_version"]
            ),

            "current_forecast_as_of": (
                as_of_date.isoformat()
            ),

            "forecast_is_current": (
                forecast_is_current
            ),

            "refresh_required": (
                not forecast_is_current
            ),

            "version_status": version_status,

            "is_legacy_forecast": (
                is_legacy_forecast
            ),

            "forecast_horizon_days": (
                FORECAST_HORIZON_DAYS
            ),

            # Saved forecast metadata

            "history_through_date": (
                run["history_through_date"].isoformat()
                if run["history_through_date"]
                is not None
                else None
            ),

            "actual_record_count": (
                run["actual_record_count"]
            ),

            "synthetic_record_count": (
                run["synthetic_record_count"]
            ),

            "missed_working_days": (
                run["missed_working_days"]
            ),

            "history_is_fresh": (
                run["history_is_fresh"]
            ),

            # Current input metadata

            "current_history_through_date": (
                current_version[
                    "history_through_date"
                ].isoformat()
            ),

            "current_actual_record_count": (
                current_version[
                    "actual_record_count"
                ]
            ),

            "current_synthetic_record_count": (
                current_version[
                    "synthetic_record_count"
                ]
            ),

            "current_missed_working_days": (
                current_version[
                    "missed_working_days"
                ]
            ),

            "current_history_is_fresh": (
                current_version[
                    "history_is_fresh"
                ]
            ),

            # Application safety metadata

            "app_mode": APP_MODE,

            "is_prototype": True,

            "operationally_validated": False,

            "warnings": warnings,

            # Original predictions field

            "predictions": prediction_rows
        }

    except HTTPException:

        raise

    except SQLAlchemyError as error:

        logger.error(
            "Daily forecast database error: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=503,
            detail="Forecast database is unavailable"
        ) from error

    except OSError as error:

        logger.error(
            "Daily model file error: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=503,
            detail="Daily forecasting model is unavailable"
        ) from error

    except (ValueError, KeyError, TypeError) as error:

        logger.warning(
            "Daily forecast validation error: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=409,
            detail=(
                "Daily forecasting inputs or saved "
                "predictions failed validation"
            )
        ) from error

    except RuntimeError as error:

        logger.error(
            "Daily forecast runtime error: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=503,
            detail="Daily forecast service is unavailable"
        ) from error

    finally:

        if engine is not None:

            engine.dispose()


# ==========================================
# 3. VERSION-AWARE MONTHLY FORECAST
# ==========================================

def select_monthly_run(connection, latest_month, expected_month, current_input_hash):
    params = {
        'latest_month': latest_month,
        'expected_month': expected_month,
        'input_hash': current_input_hash,
        'data_source': MONTHLY_DATA_SOURCE,
    }
    run = connection.execute(text("""
        SELECT * FROM public.monthly_forecast_runs
        WHERE status = 'completed'
          AND data_source = :data_source
          AND forecast_month = :expected_month
          AND data_through_month = :latest_month
          AND input_hash = :input_hash
        ORDER BY id DESC LIMIT 1
    """), params).mappings().first()
    if run is not None:
        return run, True

    run = connection.execute(text("""
        SELECT * FROM public.monthly_forecast_runs
        WHERE status = 'completed'
          AND data_source = :data_source
          AND forecast_month <= :expected_month
          AND data_through_month <= :latest_month
          AND EXTRACT(DAY FROM data_through_month) = 1
          AND forecast_month = (data_through_month + INTERVAL '1 month')::date
        ORDER BY forecast_month DESC, created_at DESC, id DESC
        LIMIT 1
    """), params).mappings().first()
    return run, False


@router.get('/monthly')
def get_latest_monthly_forecast():
    engine = None
    try:
        engine = get_engine()
        with engine.connect().execution_options(
            isolation_level='REPEATABLE READ'
        ) as connection:
            with connection.begin():
                connection.execute(text('SET TRANSACTION READ ONLY'))
                monthly = pd.read_sql(text("""
                    SELECT month, nondeg_loads, deg_loads, status
                    FROM public.monthly_waste_loads ORDER BY month
                """), connection, parse_dates=['month'])
                confirmed = monthly.loc[monthly['status'] == 'confirmed'].copy()
                if confirmed.empty:
                    raise HTTPException(409, 'No confirmed monthly records')
                months = pd.to_datetime(confirmed['month'], errors='raise')
                if months.isna().any() or (months.dt.day != 1).any() or months.duplicated().any():
                    raise ValueError('Invalid confirmed monthly dates')
                for column in ('deg_loads', 'nondeg_loads'):
                    if not all(math.isfinite(float(v)) and float(v) >= 0 for v in confirmed[column]):
                        raise ValueError('Invalid confirmed monthly quantities')
                latest = months.max()
                latest_month = latest.date()
                expected_month = (latest + pd.offsets.MonthBegin(1)).date()
                current_input_hash = calculate_input_hash(monthly)
                run, forecast_is_current = select_monthly_run(
                    connection, latest_month, expected_month, current_input_hash
                )
                if run is None:
                    raise HTTPException(404, 'No eligible saved monthly forecasts available')
                rows = connection.execute(text("""
                    SELECT category, selected_method, actual_method, predicted_loads, unit
                    FROM public.monthly_forecast_predictions
                    WHERE run_id = :run_id ORDER BY category
                """), {'run_id': run['id']}).mappings().all()
                if len(rows) != 2 or {r['category'] for r in rows} != {'deg_loads', 'nondeg_loads'}:
                    raise ValueError('Monthly forecast run is incomplete')
                predictions = []
                for row in rows:
                    value = float(row['predicted_loads'])
                    if not math.isfinite(value) or value < 0 or row['unit'] != 'loads':
                        raise ValueError('Invalid saved monthly prediction')
                    predictions.append({**dict(row), 'predicted_loads': value})
        legacy = run['input_hash'] is None
        warnings = []
        if not forecast_is_current:
            warnings.append('Saved forecast does not match current confirmed history. Refresh required.')
        if legacy:
            warnings.append('Saved forecast has no input fingerprint.')
        return {
            'run_id': int(run['id']),
            'forecast_month': run['forecast_month'].strftime('%Y-%m'),
            'data_through_month': run['data_through_month'].strftime('%Y-%m'),
            'latest_confirmed_month': latest_month.strftime('%Y-%m'),
            'data_source': run['data_source'],
            'created_at': run['created_at'].isoformat(),
            'input_hash': run['input_hash'],
            'forecast_is_current': forecast_is_current,
            'refresh_required': not forecast_is_current,
            'predictions': predictions,
            'current_input_hash': current_input_hash,
            'expected_forecast_month': expected_month.strftime('%Y-%m'),
            'version_status': 'current' if forecast_is_current else ('legacy' if legacy else 'outdated'),
            'is_legacy_forecast': legacy,
            'warnings': warnings,
        }
    except HTTPException:
        raise
    except (ValueError, TypeError, KeyError, OverflowError) as error:
        logger.warning('Monthly forecast validation error: %s', type(error).__name__)
        raise HTTPException(409, 'Monthly history or saved predictions failed validation') from error
    except SQLAlchemyError as error:
        logger.error('Monthly forecast database error: %s', type(error).__name__)
        raise HTTPException(503, 'Monthly forecast database is unavailable') from error
    finally:
        if engine is not None:
            engine.dispose()


# ==========================================
# 4. DAILY FORECAST ACCURACY MONITORING
# ==========================================

@router.get("/accuracy")
def get_forecast_accuracy():

    engine = None

    try:

        engine = get_engine()

        with engine.connect() as connection:

            # Select eligible historical forecasts.
            # Only real actual weights are evaluated.
            #
            # Predictions from explicitly synthetic
            # prototype runs are excluded.

            rows = connection.execute(
                text("""
                    SELECT DISTINCT ON (p.target_date)
                        p.target_date,
                        p.predicted_kg,
                        h.collected_kg AS actual_kg,
                        r.forecast_as_of,
                        r.model_version,
                        r.data_source
                    FROM waste_predictions p
                    JOIN forecast_runs r
                        ON r.id = p.run_id
                    JOIN daily_collection_history h
                        ON h.date = p.target_date
                    WHERE h.source_type = 'actual'
                      AND r.status = 'completed'
                      AND r.data_source !=
                          'SYNTHETIC_PROTOTYPE'
                      AND r.forecast_as_of <
                          p.target_date
                      AND r.created_at::date <=
                          p.target_date
                    ORDER BY
                        p.target_date,
                        r.created_at DESC,
                        r.id DESC
                """)
            ).mappings().all()

        if not rows:

            return {
                "status": "insufficient_data",

                "message": (
                    "No eligible forecasts match "
                    "actual collection records yet."
                ),

                "matched_days": 0,

                "metrics": {
                    "MAE_kg": None,
                    "RMSE_kg": None,
                    "WAPE_percent": None
                },

                "comparisons": []
            }

        comparisons = []

        absolute_errors = []

        squared_errors = []

        total_actual = 0.0

        for row in rows:

            predicted = float(
                row["predicted_kg"]
            )

            actual = float(
                row["actual_kg"]
            )

            absolute_error = abs(
                predicted - actual
            )

            squared_error = (
                predicted - actual
            ) ** 2

            absolute_errors.append(
                absolute_error
            )

            squared_errors.append(
                squared_error
            )

            total_actual += actual

            comparisons.append({
                "date": (
                    row["target_date"].isoformat()
                ),

                "predicted_kg": round(
                    predicted, 2
                ),

                "actual_kg": round(
                    actual, 2
                ),

                "absolute_error_kg": round(
                    absolute_error, 2
                ),

                "model_version": (
                    row["model_version"]
                )
            })

        count = len(comparisons)

        mae = (
            sum(absolute_errors) / count
        )

        rmse = (
            sum(squared_errors) / count
        ) ** 0.5

        wape = (
            100 * sum(absolute_errors) / total_actual
            if total_actual > 0
            else None
        )

        return {
            "status": "evaluated",

            "matched_days": count,

            "metrics": {
                "MAE_kg": round(mae, 2),

                "RMSE_kg": round(rmse, 2),

                "WAPE_percent": (
                    round(wape, 2)
                    if wape is not None
                    else None
                )
            },

            "comparisons": comparisons
        }

    except SQLAlchemyError as error:

        raise HTTPException(
            status_code=503,
            detail=(
                "Accuracy monitoring database "
                "unavailable"
            )
        ) from error

    finally:

        if engine is not None:

            engine.dispose()
