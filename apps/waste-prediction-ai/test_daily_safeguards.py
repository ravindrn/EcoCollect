
import unittest

import numpy as np
import pandas as pd

from forecasting import (
    validate_history,
    validate_calendar,
    forecast_next_7_days
)

from freshness import check_history_freshness


# ==========================================
# MOCK RANDOM FOREST MODEL
# ==========================================

class MockModel:

    def __init__(self, prediction=1000.0):
        self.prediction = prediction

    def predict(self, features):
        return np.array([self.prediction])


# ==========================================
# DAILY FORECAST SAFEGUARD TESTS
# ==========================================

class TestDailySafeguards(unittest.TestCase):

    def setUp(self):

        self.history = pd.DataFrame({
            "date": pd.date_range(
                "2026-01-01",
                periods=30,
                freq="D"
            ),
            "collected_kg": [1000.0] * 30,
            "source_type": ["synthetic"] * 30
        })

        self.calendar = pd.DataFrame({
            "date": pd.date_range(
                "2026-01-01",
                periods=60,
                freq="D"
            ),
            "working_day": [1] * 60
        })

        self.as_of_date = "2026-01-30"


    # ======================================
    # HISTORY VALIDATION
    # ======================================

    def test_valid_history(self):

        result = validate_history(self.history)

        self.assertEqual(len(result), 30)


    def test_empty_history(self):

        with self.assertRaises(ValueError):

            validate_history(
                self.history.iloc[0:0]
            )


    def test_duplicate_history_dates(self):

        invalid_history = pd.concat([
            self.history,
            self.history.iloc[[0]]
        ])

        with self.assertRaises(ValueError):

            validate_history(invalid_history)


    def test_missing_history_date(self):

        invalid_history = self.history.drop(
            index=10
        )

        with self.assertRaises(ValueError):

            validate_history(invalid_history)


    def test_negative_collection_weight(self):

        invalid_history = self.history.copy()

        invalid_history.loc[
            0, "collected_kg"
        ] = -100

        with self.assertRaises(ValueError):

            validate_history(invalid_history)


    def test_nan_collection_weight(self):

        invalid_history = self.history.copy()

        invalid_history.loc[
            0, "collected_kg"
        ] = np.nan

        with self.assertRaises(ValueError):

            validate_history(invalid_history)


    def test_infinite_collection_weight(self):

        invalid_history = self.history.copy()

        invalid_history.loc[
            0, "collected_kg"
        ] = np.inf

        with self.assertRaises(ValueError):

            validate_history(invalid_history)


    def test_insufficient_history(self):

        with self.assertRaises(ValueError):

            validate_history(
                self.history.iloc[:13]
            )


    # ======================================
    # CALENDAR VALIDATION
    # ======================================

    def test_invalid_working_day(self):

        invalid_calendar = self.calendar.copy()

        invalid_calendar.loc[
            0, "working_day"
        ] = 2

        with self.assertRaises(ValueError):

            validate_calendar(invalid_calendar)


    def test_duplicate_calendar_dates(self):

        invalid_calendar = pd.concat([
            self.calendar,
            self.calendar.iloc[[0]]
        ])

        with self.assertRaises(ValueError):

            validate_calendar(invalid_calendar)


    def test_missing_future_calendar_date(self):

        invalid_calendar = self.calendar.drop(
            index=32
        )

        with self.assertRaises(ValueError):

            forecast_next_7_days(
                MockModel(),
                self.history,
                invalid_calendar,
                self.as_of_date
            )


    # ======================================
    # FORECAST VALIDATION
    # ======================================

    def test_seven_day_forecast(self):

        result = forecast_next_7_days(
            MockModel(),
            self.history,
            self.calendar,
            self.as_of_date
        )

        self.assertEqual(len(result), 7)

        expected_dates = pd.date_range(
            "2026-01-31",
            periods=7,
            freq="D"
        )

        self.assertTrue(
            pd.DatetimeIndex(
                result["date"]
            ).equals(expected_dates)
        )


    def test_non_working_day_prediction(self):

        calendar = self.calendar.copy()

        calendar.loc[
            calendar["date"] == pd.Timestamp(
                "2026-01-31"
            ),
            "working_day"
        ] = 0

        result = forecast_next_7_days(
            MockModel(),
            self.history,
            calendar,
            self.as_of_date
        )

        self.assertEqual(
            result.iloc[0]["predicted_kg"],
            0.0
        )


    def test_nan_model_prediction(self):

        with self.assertRaises(ValueError):

            forecast_next_7_days(
                MockModel(np.nan),
                self.history,
                self.calendar,
                self.as_of_date
            )


    def test_infinite_model_prediction(self):

        with self.assertRaises(ValueError):

            forecast_next_7_days(
                MockModel(np.inf),
                self.history,
                self.calendar,
                self.as_of_date
            )


    def test_negative_model_prediction(self):

        result = forecast_next_7_days(
            MockModel(-100.0),
            self.history,
            self.calendar,
            self.as_of_date
        )

        self.assertTrue(
            (result["predicted_kg"] == 0).all()
        )


    # ======================================
    # FRESHNESS VALIDATION
    # ======================================

    def test_fresh_history(self):

        result = check_history_freshness(
            self.history,
            self.calendar,
            "2026-01-31"
        )

        self.assertTrue(result["is_fresh"])

        self.assertEqual(
            result["missed_working_days"],
            0
        )


    def test_stale_history(self):

        result = check_history_freshness(
            self.history,
            self.calendar,
            "2026-02-05"
        )

        self.assertFalse(result["is_fresh"])

        self.assertEqual(
            result["missed_working_days"],
            5
        )


    def test_future_history(self):

        with self.assertRaises(ValueError):

            check_history_freshness(
                self.history,
                self.calendar,
                "2026-01-20"
            )


    def test_missing_freshness_calendar(self):

        invalid_calendar = self.calendar.drop(
            index=31
        )

        with self.assertRaises(ValueError):

            check_history_freshness(
                self.history,
                invalid_calendar,
                "2026-02-05"
            )


# ==========================================
# RUN ALL TESTS
# ==========================================

if __name__ == "__main__":
    unittest.main(verbosity=2)
