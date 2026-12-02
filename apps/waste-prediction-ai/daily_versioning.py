
import hashlib
import io
import json
from pathlib import Path

import joblib
import pandas as pd

from config import MAX_MISSING_WORKING_DAYS
from forecasting import validate_history, validate_calendar
from freshness import check_history_freshness


# ==========================================
# VERSION CONFIGURATION
# ==========================================

ALGORITHM_VERSION = "daily_recursive_rf_v1"
FORECAST_HORIZON_DAYS = 7
HASH_SCHEMA_VERSION = 1


# ==========================================
# SHA-256 UTILITIES
# ==========================================

def calculate_sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def calculate_model_hash(model_path) -> str:
    """
    Calculate the fingerprint of the model file
    without loading the model.
    """

    model_path = Path(model_path)

    return calculate_sha256(
        model_path.read_bytes()
    )


def load_versioned_model(model_path):
    """
    Load and hash the exact same model bytes.

    This prevents a mismatch between the model
    used for forecasting and its fingerprint.
    """

    model_path = Path(model_path)

    model_bytes = model_path.read_bytes()

    model_hash = calculate_sha256(model_bytes)

    model = joblib.load(
        io.BytesIO(model_bytes)
    )

    return model, model_hash


# ==========================================
# MODEL HASH VALIDATION
# ==========================================

def validate_model_hash(model_hash):

    if not isinstance(model_hash, str):
        raise ValueError(
            "Model hash must be a string"
        )

    if len(model_hash) != 64:
        raise ValueError(
            "Model hash must contain 64 characters"
        )

    if any(
        character not in "0123456789abcdef"
        for character in model_hash
    ):
        raise ValueError(
            "Model hash must be lowercase hexadecimal"
        )


# ==========================================
# HISTORY NORMALIZATION
# ==========================================

def normalize_history(history):

    history = validate_history(history)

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

    history = history.sort_values(
        "date"
    ).reset_index(drop=True)

    return history


# ==========================================
# REQUIRED CALENDAR NORMALIZATION
# ==========================================

def normalize_required_calendar(
    calendar,
    last_history_date,
    as_of_date
):

    calendar = validate_calendar(calendar)

    required_dates = pd.date_range(
        start=(
            last_history_date
            + pd.Timedelta(days=1)
        ),
        end=(
            as_of_date
            + pd.Timedelta(
                days=FORECAST_HORIZON_DAYS
            )
        ),
        freq="D"
    )

    calendar = calendar.loc[
        calendar["date"].isin(required_dates)
    ].copy()

    available_dates = pd.DatetimeIndex(
        calendar["date"]
    )

    missing_dates = required_dates.difference(
        available_dates
    )

    if len(missing_dates) > 0:
        raise ValueError(
            f"Calendar missing "
            f"{len(missing_dates)} required dates"
        )

    return calendar.sort_values(
        "date"
    ).reset_index(drop=True)


# ==========================================
# CANONICAL INPUT RECORDS
# ==========================================

def serialize_history(history):

    records = []

    for row in history.itertuples(index=False):

        collected_kg = float(row.collected_kg)

        # Treat negative zero and positive zero
        # as the same numeric value.
        if collected_kg == 0:
            collected_kg = 0.0

        records.append({
            "date": row.date.strftime("%Y-%m-%d"),

            "collected_kg": collected_kg.hex(),

            "source_type": str(row.source_type)
        })

    return records


def serialize_calendar(calendar):

    records = []

    for row in calendar.itertuples(index=False):

        records.append({
            "date": row.date.strftime("%Y-%m-%d"),

            "working_day": int(row.working_day)
        })

    return records


# ==========================================
# BUILD DAILY FORECAST VERSION
# ==========================================

def build_daily_version(
    history,
    calendar,
    as_of_date,
    model_version,
    model_hash,
    data_source
):
    """
    Build a deterministic forecast input hash
    and its associated database metadata.

    This function does not modify the database.
    """

    validate_model_hash(model_hash)

    if (
        not isinstance(model_version, str)
        or not model_version.strip()
        or len(model_version) > 50
    ):
        raise ValueError(
            "Invalid model version"
        )

    if (
        not isinstance(data_source, str)
        or not data_source.strip()
        or len(data_source) > 50
    ):
        raise ValueError(
            "Invalid data source"
        )

    as_of_date = pd.Timestamp(
        as_of_date
    ).normalize()

    if pd.isna(as_of_date):
        raise ValueError(
            "Invalid forecast date"
        )

    if as_of_date.tzinfo is not None:
        raise ValueError(
            "Forecast date must be timezone-naive"
        )

    # --------------------------------------
    # Validate and normalize input data
    # --------------------------------------

    history = normalize_history(history)

    last_history_date = pd.Timestamp(
        history["date"].max()
    ).normalize()

    if last_history_date > as_of_date:
        raise ValueError(
            "History contains future dates"
        )

    required_calendar = (
        normalize_required_calendar(
            calendar=calendar,
            last_history_date=last_history_date,
            as_of_date=as_of_date
        )
    )

    # --------------------------------------
    # Calculate source counts
    # --------------------------------------

    actual_record_count = int(
        (history["source_type"] == "actual").sum()
    )

    synthetic_record_count = int(
        (history["source_type"] == "synthetic").sum()
    )

    # --------------------------------------
    # Calculate historical freshness
    # --------------------------------------

    freshness = check_history_freshness(
        history=history,
        calendar=required_calendar,
        as_of_date=as_of_date,
        max_missing_working_days=(
            MAX_MISSING_WORKING_DAYS
        )
    )

    # --------------------------------------
    # Construct canonical hash payload
    # --------------------------------------

    payload = {
        "hash_schema_version": HASH_SCHEMA_VERSION,

        "algorithm_version": ALGORITHM_VERSION,

        "forecast_as_of": as_of_date.strftime(
            "%Y-%m-%d"
        ),

        "forecast_horizon_days": (
            FORECAST_HORIZON_DAYS
        ),

        "model_version": model_version,

        "model_hash": model_hash,

        "data_source": data_source,

        "max_missing_working_days": (
            MAX_MISSING_WORKING_DAYS
        ),

        "history": serialize_history(history),

        "calendar": serialize_calendar(
            required_calendar
        )
    }

    # --------------------------------------
    # Generate deterministic SHA-256 hash
    # --------------------------------------

    canonical_json = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
        allow_nan=False
    )

    input_hash = calculate_sha256(
        canonical_json.encode("utf-8")
    )

    # --------------------------------------
    # Return database-ready metadata
    # --------------------------------------

    return {
        "input_hash": input_hash,

        "model_hash": model_hash,

        "algorithm_version": ALGORITHM_VERSION,

        "history_through_date": (
            last_history_date.date()
        ),

        "actual_record_count": (
            actual_record_count
        ),

        "synthetic_record_count": (
            synthetic_record_count
        ),

        "missed_working_days": int(
            freshness["missed_working_days"]
        ),

        "history_is_fresh": bool(
            freshness["is_fresh"]
        )
    }
