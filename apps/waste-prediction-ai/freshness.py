
import pandas as pd

from config import MAX_MISSING_WORKING_DAYS
from forecasting import validate_dates, validate_calendar


# ==========================================
# HISTORY FRESHNESS VALIDATION
# ==========================================

def check_history_freshness(
    history,
    calendar,
    as_of_date,
    max_missing_working_days=MAX_MISSING_WORKING_DAYS
):

    """
    Check how many scheduled collection days
    have passed since the last history record.

    Freshness does not establish whether historical
    data is actual or synthetic.
    """

    if (
        not isinstance(max_missing_working_days, int)
        or max_missing_working_days < 0
    ):
        raise ValueError(
            "Invalid freshness threshold"
        )

    history = validate_dates(
        history,
        "History"
    )

    calendar = validate_calendar(calendar)

    last_date = history["date"].max()

    forecast_date = pd.Timestamp(
        as_of_date
    ).normalize()

    if pd.isna(forecast_date):
        raise ValueError(
            "Invalid forecast reference date"
        )

    if last_date > forecast_date:
        raise ValueError(
            "History contains dates after forecast date"
        )

    # Exclude the current forecast reference date,
    # because today's collection may not be finalized.
    expected_dates = pd.date_range(
        start=last_date + pd.Timedelta(days=1),
        end=forecast_date - pd.Timedelta(days=1),
        freq="D"
    )

    missing_period = calendar.loc[
        (calendar["date"] > last_date)
        & (calendar["date"] < forecast_date)
    ].copy()

    available_dates = pd.DatetimeIndex(
        missing_period["date"]
    )

    missing_calendar_dates = (
        expected_dates.difference(available_dates)
    )

    if len(missing_calendar_dates) > 0:
        raise ValueError(
            "Calendar is missing dates needed "
            "for freshness validation"
        )

    missed_working_days = int(
        missing_period["working_day"].sum()
    )

    return {
        "last_history_date": last_date.strftime(
            "%Y-%m-%d"
        ),
        "forecast_as_of": forecast_date.strftime(
            "%Y-%m-%d"
        ),
        "missed_working_days": missed_working_days,
        "is_fresh": (
            missed_working_days
            <= max_missing_working_days
        )
    }
