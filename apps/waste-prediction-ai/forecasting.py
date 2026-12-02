
import numpy as np
import pandas as pd


FEATURES = [
    "day_of_week",
    "working_day",
    "lag_7",
    "lag_14",
    "rolling_7_day_avg"
]


# ==========================================
# 1. VALIDATE DATE COLUMN
# ==========================================

def validate_dates(data, name):

    if data.empty:
        raise ValueError(f"{name} is empty")

    if "date" not in data.columns:
        raise ValueError(f"{name} is missing date column")

    data = data.copy()

    data["date"] = pd.to_datetime(
        data["date"],
        errors="raise"
    ).dt.normalize()

    if data["date"].isna().any():
        raise ValueError(f"{name} contains missing dates")

    if data["date"].duplicated().any():
        raise ValueError(f"{name} contains duplicate dates")

    return data.sort_values("date").reset_index(drop=True)


# ==========================================
# 2. VALIDATE HISTORICAL DATA
# ==========================================

def validate_history(history):

    history = validate_dates(history, "History")

    if "collected_kg" not in history.columns:
        raise ValueError(
            "History is missing collected_kg column"
        )

    history["collected_kg"] = pd.to_numeric(
        history["collected_kg"],
        errors="raise"
    )

    values = history["collected_kg"].to_numpy(
        dtype=float
    )

    if not np.isfinite(values).all():
        raise ValueError(
            "History contains invalid collection weights"
        )

    if (values < 0).any():
        raise ValueError(
            "History contains negative collection weights"
        )

    expected_dates = pd.date_range(
        history["date"].min(),
        history["date"].max(),
        freq="D"
    )

    missing_dates = expected_dates.difference(
        history["date"]
    )

    if len(missing_dates) > 0:
        raise ValueError(
            f"History contains {len(missing_dates)} missing dates"
        )

    if len(history) < 14:
        raise ValueError(
            "At least 14 consecutive historical days are required"
        )

    return history


# ==========================================
# 3. VALIDATE COLLECTION CALENDAR
# ==========================================

def validate_calendar(calendar):

    calendar = validate_dates(
        calendar,
        "Collection calendar"
    )

    if "working_day" not in calendar.columns:
        raise ValueError(
            "Calendar is missing working_day column"
        )

    if not calendar["working_day"].isin([0, 1]).all():
        raise ValueError(
            "Calendar contains invalid working_day values"
        )

    calendar["working_day"] = (
        calendar["working_day"].astype(int)
    )

    # Derive the weekday directly from the date.
    calendar["day_of_week"] = (
        calendar["date"].dt.day_of_week
    )

    return calendar


# ==========================================
# 4. GENERATE SEVEN-DAY FORECAST
# ==========================================

def forecast_next_7_days(
    model,
    history,
    calendar,
    as_of_date
):

    as_of_date = pd.Timestamp(
        as_of_date
    ).normalize()

    if pd.isna(as_of_date):
        raise ValueError("Invalid forecast reference date")

    history = validate_history(history)
    calendar = validate_calendar(calendar)

    cal = calendar.set_index("date").sort_index()

    waste = (
        history.set_index("date")["collected_kg"]
        .sort_index()
        .astype(float)
        .copy()
    )

    last_known_date = waste.index.max()

    if as_of_date < last_known_date:
        raise ValueError(
            "Forecast date is before the history ends"
        )

    all_dates = pd.date_range(
        last_known_date + pd.Timedelta(days=1),
        as_of_date + pd.Timedelta(days=7),
        freq="D"
    )

    missing_calendar = all_dates.difference(
        cal.index
    )

    if len(missing_calendar) > 0:
        raise ValueError(
            f"Calendar missing {len(missing_calendar)} "
            "required dates"
        )

    rows = []

    for date in all_dates:

        info = cal.loc[date]

        lag_7_date = date - pd.Timedelta(days=7)
        lag_14_date = date - pd.Timedelta(days=14)

        if (
            lag_7_date not in waste.index
            or lag_14_date not in waste.index
        ):
            raise ValueError(
                f"Missing lag features for {date.date()}"
            )

        lag_7 = waste.loc[lag_7_date]
        lag_14 = waste.loc[lag_14_date]

        rolling_dates = pd.date_range(
            date - pd.Timedelta(days=13),
            date - pd.Timedelta(days=7),
            freq="D"
        )

        rolling_values = waste.reindex(
            rolling_dates
        )

        if rolling_values.isna().any():
            raise ValueError(
                f"Incomplete rolling history for {date.date()}"
            )

        rolling_7 = rolling_values.mean()

        X_future = pd.DataFrame([{
            "day_of_week": int(info["day_of_week"]),
            "working_day": int(info["working_day"]),
            "lag_7": lag_7,
            "lag_14": lag_14,
            "rolling_7_day_avg": rolling_7
        }])[FEATURES]

        if not np.isfinite(
            X_future.to_numpy(dtype=float)
        ).all():
            raise ValueError(
                f"Invalid model features for {date.date()}"
            )

        if int(info["working_day"]) == 0:

            predicted_kg = 0.0

        else:

            raw_prediction = float(
                model.predict(X_future)[0]
            )

            if not np.isfinite(raw_prediction):
                raise ValueError(
                    f"Invalid model prediction for {date.date()}"
                )

            predicted_kg = max(
                0.0,
                raw_prediction
            )

        # Preserve recursive forecasting behaviour.
        waste.loc[date] = predicted_kg

        rows.append({
            "date": date,
            "predicted_kg": round(predicted_kg, 1),
            "working_day": int(info["working_day"]),
            "record_type": "PREDICTED",
            "forecast_as_of": as_of_date
        })

    result = pd.DataFrame(rows)

    result = result[
        (result["date"] > as_of_date)
        & (
            result["date"]
            <= as_of_date + pd.Timedelta(days=7)
        )
    ].copy()

    result = result.reset_index(drop=True)

    expected_dates = pd.date_range(
        as_of_date + pd.Timedelta(days=1),
        periods=7,
        freq="D"
    )

    if not pd.DatetimeIndex(
        result["date"]
    ).equals(expected_dates):
        raise ValueError(
            "Forecast must contain seven consecutive days"
        )

    return result
