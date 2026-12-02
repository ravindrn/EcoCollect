
import unittest

from datetime import date, datetime, timezone
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd

from fastapi import HTTPException

import daily_versioning as versioning
import save_forecast as persistence
import forecast_api as api

from daily_versioning import build_daily_version

from test_daily_safeguards import MockModel


# ==========================================
# 1. COMMON TEST FIXTURES
# ==========================================

class DailyVersionFixtures(unittest.TestCase):

    def setUp(self):

        self.as_of_date = date(2026, 1, 30)

        self.model_hash = "a" * 64

        self.model_version = persistence.MODEL_VERSION

        self.data_source = persistence.DATA_SOURCE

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

        self.predictions = pd.DataFrame({
            "date": pd.date_range(
                "2026-01-31",
                periods=7,
                freq="D"
            ),
            "predicted_kg": [1000.0] * 7,
            "working_day": [1] * 7,
            "unit": ["kg"] * 7
        })

        self.model = MockModel(1000.0)

        # Force prototype mode only inside tests.
        # Original module values are restored afterward.

        self.start_patch(
            persistence,
            "APP_MODE",
            "prototype"
        )

        self.start_patch(
            api,
            "APP_MODE",
            "prototype"
        )

    def start_patch(self, target, attribute, value):

        patcher = patch.object(
            target,
            attribute,
            value
        )

        result = patcher.start()

        self.addCleanup(patcher.stop)

        return result

    def make_version(self, **overrides):

        arguments = {
            "history": self.history,
            "calendar": self.calendar,
            "as_of_date": self.as_of_date,
            "model_version": self.model_version,
            "model_hash": self.model_hash,
            "data_source": self.data_source
        }

        arguments.update(overrides)

        return build_daily_version(**arguments)

    def make_run(
        self,
        run_id=1,
        version=None,
        legacy=False
    ):

        if version is None:

            version = self.make_version()

        run = {
            "id": run_id,
            "forecast_as_of": self.as_of_date,
            "model_version": self.model_version,
            "data_source": self.data_source,
            "status": "completed",
            "created_at": datetime(
                2026, 1, 30,
                12, 0,
                tzinfo=timezone.utc
            )
        }

        if legacy:

            run.update({
                key: None
                for key in version
            })

        else:

            run.update(version)

        return run

    def make_mock_engine(self):

        engine = MagicMock(
            name="MockDatabaseEngine"
        )

        connection = MagicMock(
            name="MockDatabaseConnection"
        )

        transaction = MagicMock(
            name="MockDatabaseTransaction"
        )

        engine.connect.return_value.execution_options\
            .return_value.__enter__.return_value = connection

        connection.begin.return_value = transaction

        transaction.__exit__.return_value = False

        return engine, connection, transaction


# ==========================================
# 2. INPUT FINGERPRINT TESTS
# ==========================================

class TestDailyFingerprints(DailyVersionFixtures):

    def test_identical_inputs_same_hash(self):

        first = self.make_version()

        second = self.make_version()

        self.assertEqual(first, second)

        self.assertRegex(
            first["input_hash"],
            r"^[0-9a-f]{64}$"
        )

    def test_changed_collection_weight(self):

        original = self.make_version()

        modified = self.history.copy()

        modified.loc[0, "collected_kg"] = 1250.0

        changed = self.make_version(
            history=modified
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_source_type(self):

        original = self.make_version()

        modified = self.history.copy()

        modified.loc[0, "source_type"] = "actual"

        changed = self.make_version(
            history=modified
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

        self.assertEqual(
            changed["actual_record_count"],
            1
        )

        self.assertEqual(
            changed["synthetic_record_count"],
            29
        )

    def test_changed_relevant_calendar(self):

        original = self.make_version()

        modified = self.calendar.copy()

        modified.loc[
            modified["date"] == pd.Timestamp(
                "2026-01-31"
            ),
            "working_day"
        ] = 0

        changed = self.make_version(
            calendar=modified
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_model_hash(self):

        original = self.make_version()

        changed = self.make_version(
            model_hash="b" * 64
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_model_version(self):

        original = self.make_version()

        changed = self.make_version(
            model_version="rf_test_v2"
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_forecast_date(self):

        original = self.make_version()

        changed = self.make_version(
            as_of_date=date(2026, 1, 31)
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_algorithm_version(self):

        original = self.make_version()

        with patch.object(
            versioning,
            "ALGORITHM_VERSION",
            "daily_test_algorithm_v2"
        ):

            changed = self.make_version()

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_changed_data_source(self):

        original = self.make_version()

        changed = self.make_version(
            data_source="TEST_SOURCE"
        )

        self.assertNotEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_reordered_history_same_hash(self):

        original = self.make_version()

        reordered = self.history.sample(
            frac=1,
            random_state=42
        ).reset_index(drop=True)

        changed = self.make_version(
            history=reordered
        )

        self.assertEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_reordered_calendar_same_hash(self):

        original = self.make_version()

        reordered = self.calendar.sample(
            frac=1,
            random_state=42
        ).reset_index(drop=True)

        changed = self.make_version(
            calendar=reordered
        )

        self.assertEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_irrelevant_calendar_same_hash(self):

        original = self.make_version()

        modified = self.calendar.copy()

        # February 20 is outside the required
        # January 31 to February 6 calendar range.

        modified.loc[
            modified["date"] == pd.Timestamp(
                "2026-02-20"
            ),
            "working_day"
        ] = 0

        changed = self.make_version(
            calendar=modified
        )

        self.assertEqual(
            original["input_hash"],
            changed["input_hash"]
        )

    def test_invalid_model_hash_rejected(self):

        invalid_hashes = [
            None,
            "",
            "a" * 63,
            "a" * 65,
            "g" * 64,
            "A" * 64
        ]

        for invalid_hash in invalid_hashes:

            with self.subTest(
                model_hash=invalid_hash
            ):

                with self.assertRaises(ValueError):

                    self.make_version(
                        model_hash=invalid_hash
                    )

    def test_missing_required_calendar_rejected(self):

        modified = self.calendar.loc[
            self.calendar["date"] != pd.Timestamp(
                "2026-02-02"
            )
        ].copy()

        with self.assertRaises(ValueError):

            self.make_version(
                calendar=modified
            )

    def test_invalid_source_type_rejected(self):

        modified = self.history.copy()

        modified.loc[0, "source_type"] = "unknown"

        with self.assertRaises(ValueError):

            self.make_version(
                history=modified
            )

    def test_input_reversion_a_b_a(self):

        version_a = self.make_version()

        modified = self.history.copy()

        modified.loc[0, "collected_kg"] = 1500.0

        version_b = self.make_version(
            history=modified
        )

        restored = modified.copy()

        restored.loc[0, "collected_kg"] = 1000.0

        version_a_again = self.make_version(
            history=restored
        )

        self.assertNotEqual(
            version_a["input_hash"],
            version_b["input_hash"]
        )

        self.assertEqual(
            version_a,
            version_a_again
        )

    def test_version_metadata(self):

        version = self.make_version()

        self.assertEqual(
            version["history_through_date"],
            date(2026, 1, 30)
        )

        self.assertEqual(
            version["actual_record_count"],
            0
        )

        self.assertEqual(
            version["synthetic_record_count"],
            30
        )

        self.assertEqual(
            version["missed_working_days"],
            0
        )

        self.assertTrue(
            version["history_is_fresh"]
        )

    def test_stale_history_metadata(self):

        version = self.make_version(
            as_of_date=date(2026, 2, 5)
        )

        self.assertEqual(
            version["missed_working_days"],
            5
        )

        self.assertFalse(
            version["history_is_fresh"]
        )


# ==========================================
# 3. DATABASE VERSION SELECTION TESTS
# ==========================================

class TestDailyVersionSelection(DailyVersionFixtures):

    def test_exact_version_selected(self):

        connection = MagicMock()

        version = self.make_version()

        expected_run = self.make_run(
            run_id=10,
            version=version
        )

        connection.execute.return_value\
            .mappings.return_value.first\
            .return_value = expected_run

        run, is_current = api.select_daily_run(
            connection,
            self.as_of_date,
            version["input_hash"]
        )

        self.assertEqual(run["id"], 10)

        self.assertTrue(is_current)

        self.assertEqual(
            connection.execute.call_count,
            1
        )

        parameters = (
            connection.execute.call_args.args[1]
        )

        self.assertEqual(
            parameters["input_hash"],
            version["input_hash"]
        )

    def test_outdated_version_fallback(self):

        connection = MagicMock()

        version = self.make_version()

        old_run = self.make_run(run_id=11)

        old_run["input_hash"] = "b" * 64

        connection.execute.return_value\
            .mappings.return_value.first\
            .side_effect = [
                None,
                old_run
            ]

        run, is_current = api.select_daily_run(
            connection,
            self.as_of_date,
            version["input_hash"]
        )

        self.assertEqual(run["id"], 11)

        self.assertFalse(is_current)

        self.assertEqual(
            connection.execute.call_count,
            2
        )

    def test_legacy_version_fallback(self):

        connection = MagicMock()

        legacy_run = self.make_run(
            run_id=12,
            legacy=True
        )

        connection.execute.return_value\
            .mappings.return_value.first\
            .side_effect = [
                None,
                legacy_run
            ]

        run, is_current = api.select_daily_run(
            connection,
            self.as_of_date,
            self.make_version()["input_hash"]
        )

        self.assertEqual(run["id"], 12)

        self.assertIsNone(run["input_hash"])

        self.assertFalse(is_current)

    def test_no_saved_version(self):

        connection = MagicMock()

        connection.execute.return_value\
            .mappings.return_value.first\
            .return_value = None

        run, is_current = api.select_daily_run(
            connection,
            self.as_of_date,
            self.make_version()["input_hash"]
        )

        self.assertIsNone(run)

        self.assertFalse(is_current)

    def test_reverted_version_selected_before_latest(self):

        connection = MagicMock()

        version_a = self.make_version()

        modified = self.history.copy()

        modified.loc[0, "collected_kg"] = 2000.0

        version_b = self.make_version(
            history=modified
        )

        run_a = self.make_run(
            run_id=20,
            version=version_a
        )

        run_b = self.make_run(
            run_id=21,
            version=version_b
        )

        # Simulate the database's exact-match query.

        def execute_query(statement, parameters):

            result = MagicMock()

            if "input_hash" in parameters:

                matches = [
                    run
                    for run in [run_a, run_b]
                    if run["input_hash"] ==
                    parameters["input_hash"]
                ]

                selected = (
                    matches[0]
                    if matches
                    else None
                )

            else:

                selected = run_b

            result.mappings.return_value.first\
                .return_value = selected

            return result

        connection.execute.side_effect = execute_query

        selected_a, current_a = api.select_daily_run(
            connection,
            self.as_of_date,
            version_a["input_hash"]
        )

        selected_b, current_b = api.select_daily_run(
            connection,
            self.as_of_date,
            version_b["input_hash"]
        )

        selected_again, current_again = (
            api.select_daily_run(
                connection,
                self.as_of_date,
                version_a["input_hash"]
            )
        )

        self.assertEqual(selected_a["id"], 20)

        self.assertEqual(selected_b["id"], 21)

        self.assertEqual(selected_again["id"], 20)

        self.assertTrue(current_a)

        self.assertTrue(current_b)

        self.assertTrue(current_again)


# ==========================================
# 4. SAVED PREDICTION VALIDATION TESTS
# ==========================================

class TestSavedPredictions(DailyVersionFixtures):

    def test_valid_saved_predictions(self):

        result = persistence.validate_predictions(
            self.predictions,
            self.as_of_date
        )

        self.assertEqual(len(result), 7)

        self.assertEqual(
            result["predicted_kg"].sum(),
            7000.0
        )

    def test_incomplete_predictions_rejected(self):

        with self.assertRaises(ValueError):

            persistence.validate_predictions(
                self.predictions.iloc[:6],
                self.as_of_date
            )

    def test_duplicate_prediction_dates_rejected(self):

        invalid = self.predictions.copy()

        invalid.loc[1, "date"] = invalid.loc[
            0, "date"
        ]

        with self.assertRaises(ValueError):

            persistence.validate_predictions(
                invalid,
                self.as_of_date
            )

    def test_nonfinite_predictions_rejected(self):

        for value in [np.nan, np.inf, -np.inf]:

            with self.subTest(value=value):

                invalid = self.predictions.copy()

                invalid.loc[0, "predicted_kg"] = value

                with self.assertRaises(ValueError):

                    persistence.validate_predictions(
                        invalid,
                        self.as_of_date
                    )

    def test_negative_prediction_rejected(self):

        invalid = self.predictions.copy()

        invalid.loc[0, "predicted_kg"] = -100.0

        with self.assertRaises(ValueError):

            persistence.validate_predictions(
                invalid,
                self.as_of_date
            )

    def test_nonworking_day_nonzero_rejected(self):

        invalid = self.predictions.copy()

        invalid.loc[0, "working_day"] = 0

        with self.assertRaises(ValueError):

            persistence.validate_predictions(
                invalid,
                self.as_of_date
            )

    def test_invalid_saved_units_rejected(self):

        invalid = self.predictions.copy()

        invalid.loc[0, "unit"] = "loads"

        with patch.object(
            persistence.pd,
            "read_sql",
            return_value=invalid
        ):

            with self.assertRaises(ValueError):

                persistence.load_saved_predictions(
                    MagicMock(),
                    1,
                    self.as_of_date
                )


# ==========================================
# 5. DAILY API RESPONSE TESTS
# ==========================================

class TestDailyAPIResponses(DailyVersionFixtures):

    def setUp(self):

        super().setUp()

        self.engine, self.connection, self.transaction = (
            self.make_mock_engine()
        )

        self.start_patch(
            api,
            "get_engine",
            MagicMock(return_value=self.engine)
        )

        self.start_patch(
            api,
            "get_forecast_date",
            MagicMock(return_value=self.as_of_date)
        )

        self.start_patch(
            api,
            "calculate_model_hash",
            MagicMock(return_value=self.model_hash)
        )

        self.start_patch(
            api.pd,
            "read_sql",
            MagicMock(
                side_effect=lambda *args, **kwargs:
                    self.read_mock_data(*args, **kwargs)
            )
        )

        self.select_run = self.start_patch(
            api,
            "select_daily_run",
            MagicMock()
        )

        self.load_predictions = self.start_patch(
            api,
            "load_saved_predictions",
            MagicMock(
                return_value=self.predictions.copy()
            )
        )

    def read_mock_data(self, statement, *args, **kwargs):

        query = str(statement)

        if "daily_collection_history" in query:

            return self.history.copy()

        if "collection_calendar" in query:

            return self.calendar.copy()

        raise AssertionError(
            "Unexpected database query"
        )

    def test_current_api_response(self):

        run = self.make_run(run_id=30)

        self.select_run.return_value = (
            run,
            True
        )

        result = api.get_latest_daily_forecast()

        self.assertEqual(result["run_id"], 30)

        self.assertTrue(
            result["forecast_is_current"]
        )

        self.assertFalse(
            result["refresh_required"]
        )

        self.assertEqual(
            result["version_status"],
            "current"
        )

        self.assertEqual(
            result["input_hash"],
            result["current_input_hash"]
        )

        self.assertEqual(
            len(result["predictions"]),
            7
        )

        self.assertTrue(result["is_prototype"])

        self.assertFalse(
            result["operationally_validated"]
        )

        self.engine.dispose.assert_called_once()

    def test_outdated_api_response(self):

        run = self.make_run(run_id=31)

        run["input_hash"] = "b" * 64

        self.select_run.return_value = (
            run,
            False
        )

        result = api.get_latest_daily_forecast()

        self.assertFalse(
            result["forecast_is_current"]
        )

        self.assertTrue(
            result["refresh_required"]
        )

        self.assertEqual(
            result["version_status"],
            "outdated"
        )

        self.assertFalse(
            result["is_legacy_forecast"]
        )

    def test_legacy_api_response(self):

        run = self.make_run(
            run_id=32,
            legacy=True
        )

        self.select_run.return_value = (
            run,
            False
        )

        result = api.get_latest_daily_forecast()

        self.assertTrue(
            result["is_legacy_forecast"]
        )

        self.assertTrue(
            result["refresh_required"]
        )

        self.assertFalse(
            result["forecast_is_current"]
        )

        self.assertEqual(
            result["version_status"],
            "legacy"
        )

        self.assertIsNone(
            result["history_is_fresh"]
        )

        self.assertIsNone(
            result["history_through_date"]
        )

    def test_missing_forecast_returns_404(self):

        self.select_run.return_value = (
            None,
            False
        )

        with self.assertRaises(
            HTTPException
        ) as context:

            api.get_latest_daily_forecast()

        self.assertEqual(
            context.exception.status_code,
            404
        )

        self.load_predictions.assert_not_called()

        self.engine.dispose.assert_called_once()

    def test_invalid_predictions_return_409(self):

        self.select_run.return_value = (
            self.make_run(),
            True
        )

        self.load_predictions.side_effect = ValueError(
            "Invalid saved predictions"
        )

        with self.assertRaises(
            HTTPException
        ) as context:

            api.get_latest_daily_forecast()

        self.assertEqual(
            context.exception.status_code,
            409
        )

        self.engine.dispose.assert_called_once()

    def test_production_mode_returns_503(self):

        with patch.object(
            api,
            "APP_MODE",
            "production"
        ):

            with self.assertRaises(
                HTTPException
            ) as context:

                api.get_latest_daily_forecast()

        self.assertEqual(
            context.exception.status_code,
            503
        )

        api.get_engine.assert_not_called()

    def test_api_requests_read_only_transaction(self):

        self.select_run.return_value = (
            self.make_run(),
            True
        )

        api.get_latest_daily_forecast()

        self.engine.connect.return_value\
            .execution_options.assert_called_once_with(
                isolation_level="REPEATABLE READ"
            )

        statements = [
            str(call.args[0])
            for call in
            self.connection.execute.call_args_list
        ]

        self.assertIn(
            "SET TRANSACTION READ ONLY",
            statements
        )

        self.assertEqual(
            len(statements),
            1
        )


# ==========================================
# 6. TRANSACTIONAL PERSISTENCE TESTS
# ==========================================

class TestDailyPersistence(DailyVersionFixtures):

    def setUp(self):

        super().setUp()

        self.engine, self.connection, self.transaction = (
            self.make_mock_engine()
        )

        self.find_existing = self.start_patch(
            persistence,
            "find_existing_run",
            MagicMock(return_value=None)
        )

        self.generate = self.start_patch(
            persistence,
            "generate_forecast",
            MagicMock(
                return_value=self.predictions.copy()
            )
        )

        self.insert_run = self.start_patch(
            persistence,
            "insert_forecast_run",
            MagicMock(return_value=50)
        )

        self.insert_predictions = self.start_patch(
            persistence,
            "insert_predictions",
            MagicMock()
        )

        self.load_predictions = self.start_patch(
            persistence,
            "load_saved_predictions",
            MagicMock(
                return_value=self.predictions.copy()
            )
        )

    def save(self, version=None):

        if version is None:

            version = self.make_version()

        return persistence.save_predictions(
            engine=self.engine,
            history=self.history,
            calendar=self.calendar,
            as_of_date=self.as_of_date,
            model=self.model,
            version=version
        )

    def test_existing_version_reused(self):

        self.find_existing.return_value = 40

        run_id, created, predictions = self.save()

        self.assertEqual(run_id, 40)

        self.assertFalse(created)

        self.assertEqual(len(predictions), 7)

        self.generate.assert_not_called()

        self.insert_run.assert_not_called()

        self.insert_predictions.assert_not_called()

    def test_new_version_created(self):

        run_id, created, predictions = self.save()

        self.assertEqual(run_id, 50)

        self.assertTrue(created)

        self.assertEqual(len(predictions), 7)

        self.generate.assert_called_once()

        self.insert_run.assert_called_once()

        self.insert_predictions.assert_called_once()

        self.load_predictions.assert_called_once()

        self.transaction.__exit__.assert_called_once_with(
            None,
            None,
            None
        )

    def test_advisory_lock_requested(self):

        self.save()

        lock_call = (
            self.connection.execute.call_args_list[0]
        )

        statement = str(lock_call.args[0])

        parameters = lock_call.args[1]

        self.assertIn(
            "pg_advisory_xact_lock",
            statement
        )

        self.assertEqual(
            parameters["forecast_key"],
            (
                f"daily:{self.as_of_date.isoformat()}:"
                f"{self.model_version}"
            )
        )

    def test_failed_insert_exits_transaction_with_error(self):

        self.insert_predictions.side_effect = RuntimeError(
            "Simulated prediction insertion failure"
        )

        with self.assertRaises(RuntimeError):

            self.save()

        self.transaction.__exit__.assert_called_once()

        exception_type = (
            self.transaction.__exit__.call_args.args[0]
        )

        self.assertIs(
            exception_type,
            RuntimeError
        )

        self.load_predictions.assert_not_called()

    def test_saved_value_mismatch_rejected(self):

        modified = self.predictions.copy()

        modified.loc[0, "predicted_kg"] = 9999.0

        self.load_predictions.return_value = modified

        with self.assertRaisesRegex(
            RuntimeError,
            "Saved prediction values"
        ):

            self.save()

        exception_type = (
            self.transaction.__exit__.call_args.args[0]
        )

        self.assertIs(
            exception_type,
            RuntimeError
        )

    def test_saved_working_day_mismatch_rejected(self):

        modified = self.predictions.copy()

        modified.loc[0, "working_day"] = 0

        self.load_predictions.return_value = modified

        with self.assertRaisesRegex(
            RuntimeError,
            "Saved working days"
        ):

            self.save()

        exception_type = (
            self.transaction.__exit__.call_args.args[0]
        )

        self.assertIs(
            exception_type,
            RuntimeError
        )

    def test_production_persistence_blocked(self):

        with patch.object(
            persistence,
            "APP_MODE",
            "production"
        ):

            with self.assertRaises(RuntimeError):

                self.save()

        self.engine.connect.assert_not_called()

        self.insert_run.assert_not_called()

        self.insert_predictions.assert_not_called()


# ==========================================
# 7. RUN ALL VERSIONING TESTS
# ==========================================

if __name__ == "__main__":

    unittest.main(verbosity=2)
