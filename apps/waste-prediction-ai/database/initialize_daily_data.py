
from pathlib import Path
import os

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine, text


# ==========================================
# 1. PROJECT CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

load_dotenv(BASE_DIR / ".env", override=False)

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not configured.")

engine = create_engine(DATABASE_URL)


# ==========================================
# 2. VALIDATE DATE COLUMN
# ==========================================

def validate_dates(df, dataset_name):

    df["date"] = pd.to_datetime(
        df["date"],
        format="%Y-%m-%d",
        errors="raise"
    )

    if df["date"].isna().any():
        raise ValueError(
            f"{dataset_name}: missing dates detected."
        )

    if df["date"].duplicated().any():
        raise ValueError(
            f"{dataset_name}: duplicate dates detected."
        )

    df = df.sort_values("date").reset_index(drop=True)

    expected_dates = pd.date_range(
        start=df["date"].min(),
        end=df["date"].max(),
        freq="D"
    )

    missing_dates = expected_dates.difference(df["date"])

    if len(missing_dates) > 0:
        raise ValueError(
            f"{dataset_name}: missing dates: "
            f"{missing_dates.tolist()}"
        )

    return df


# ==========================================
# 3. LOAD DAILY HISTORY
# ==========================================

def load_history():

    history = pd.read_csv(DATA_DIR / "history.csv")

    required_columns = [
        "date",
        "collected_kg",
        "source_type"
    ]

    history = history[required_columns].copy()

    if history.empty:
        raise ValueError("Daily history CSV is empty.")

    history = validate_dates(history, "Daily history")

    history["collected_kg"] = pd.to_numeric(
        history["collected_kg"],
        errors="raise"
    )

    if not np.isfinite(history["collected_kg"]).all():
        raise ValueError("Invalid collected_kg values.")

    if (history["collected_kg"] < 0).any():
        raise ValueError("Negative waste quantities detected.")

    history["source_type"] = (
        history["source_type"]
        .astype("string")
        .str.strip()
        .str.lower()
    )

    if not history["source_type"].isin(
        ["actual", "synthetic"]
    ).all():
        raise ValueError("Invalid source_type detected.")

    return history


# ==========================================
# 4. LOAD COLLECTION CALENDAR
# ==========================================

def load_calendar():

    calendar = pd.read_csv(DATA_DIR / "calendar.csv")

    calendar = calendar[
        ["date", "working_day"]
    ].copy()

    if calendar.empty:
        raise ValueError("Collection calendar CSV is empty.")

    calendar = validate_dates(calendar, "Calendar")

    calendar["working_day"] = pd.to_numeric(
        calendar["working_day"],
        errors="raise"
    )

    if not calendar["working_day"].isin([0, 1]).all():
        raise ValueError("Invalid working_day values.")

    calendar["working_day"] = (
        calendar["working_day"].astype(int)
    )

    return calendar


# ==========================================
# 5. IMPORT INTO POSTGRESQL
# ==========================================

def initialize_database(history, calendar):

    history_records = [
        {
            "date": row.date.date(),
            "collected_kg": float(row.collected_kg),
            "source_type": str(row.source_type)
        }
        for row in history.itertuples(index=False)
    ]

    calendar_records = [
        {
            "date": row.date.date(),
            "working_day": int(row.working_day)
        }
        for row in calendar.itertuples(index=False)
    ]

    with engine.begin() as connection:

        connection.execute(text("""
            LOCK TABLE
                public.daily_collection_history,
                public.collection_calendar
            IN SHARE ROW EXCLUSIVE MODE
        """))

        history_count = connection.execute(text("""
            SELECT COUNT(*)
            FROM public.daily_collection_history
        """)).scalar_one()

        calendar_count = connection.execute(text("""
            SELECT COUNT(*)
            FROM public.collection_calendar
        """)).scalar_one()

        if history_count != 0 or calendar_count != 0:
            raise RuntimeError(
                "Import cancelled: database tables "
                "already contain records."
            )

        connection.execute(
            text("""
                INSERT INTO public.daily_collection_history
                    (date, collected_kg, source_type)
                VALUES
                    (:date, :collected_kg, :source_type)
            """),
            history_records
        )

        connection.execute(
            text("""
                INSERT INTO public.collection_calendar
                    (date, working_day)
                VALUES
                    (:date, :working_day)
            """),
            calendar_records
        )

        imported_history = connection.execute(text("""
            SELECT COUNT(*)
            FROM public.daily_collection_history
        """)).scalar_one()

        imported_calendar = connection.execute(text("""
            SELECT COUNT(*)
            FROM public.collection_calendar
        """)).scalar_one()

        if imported_history != len(history):
            raise RuntimeError(
                "Daily history record count mismatch."
            )

        if imported_calendar != len(calendar):
            raise RuntimeError(
                "Calendar record count mismatch."
            )

    print("\nDatabase transaction committed successfully.")
    print(f"Imported daily records: {imported_history}")
    print(f"Imported calendar records: {imported_calendar}")


# ==========================================
# 6. MAIN PROGRAM
# ==========================================

def main():

    print("=" * 55)
    print("EcoCollect - Safe Daily Data Initialization")
    print("=" * 55)

    history = load_history()
    calendar = load_calendar()

    print("\nDaily history validation passed.")
    print(f"Records: {len(history)}")
    print(f"Start date: {history['date'].min().date()}")
    print(f"End date: {history['date'].max().date()}")

    print("\nSource distribution:")
    print(history["source_type"].value_counts().to_string())

    print("\nCalendar validation passed.")
    print(f"Records: {len(calendar)}")
    print(f"Start date: {calendar['date'].min().date()}")
    print(f"End date: {calendar['date'].max().date()}")

    print("\nWorking-day distribution:")
    print(calendar["working_day"].value_counts().to_string())

    print("\nImporting validated data...")

    initialize_database(history, calendar)

    print("\nInitialization completed successfully.")


if __name__ == "__main__":
    try:
        main()
    finally:
        engine.dispose()
