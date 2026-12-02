
import os
import unittest

from datetime import date, timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch

import numpy as np

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

import config
import forecast_api as api
import save_forecast as persistence

from daily_versioning import build_daily_version


# ==========================================
# 1. TEST CONFIGURATION
# ==========================================

TEST_DATABASE = "ecocollect_test"

AS_OF_DATE = date(2026, 1, 30)

MODEL_HASH = "a" * 64

TABLES = (
    "daily_collection_history",
    "collection_calendar",
    "forecast_runs",
    "waste_predictions"
)


# ==========================================
# 2. SAFE TEST DATABASE CONNECTION
# ==========================================

def create_test_engine():

    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is not configured"
        )

    original_url = make_url(database_url)

    if original_url.get_backend_name() != "postgresql":
        raise RuntimeError(
            "PostgreSQL is required"
        )

    if original_url.database not in {
        "ecocollect",
        TEST_DATABASE
    }:
        raise RuntimeError(
            "Unexpected database configuration"
        )

    test_url = original_url.set(
        database=TEST_DATABASE
    )

    if test_url.database != TEST_DATABASE:
        raise RuntimeError(
            "Unsafe test database URL"
        )

    engine = create_engine(
        test_url,
        pool_pre_ping=True,
        connect_args={
            "connect_timeout": 5
        },
        hide_parameters=True
    )

    @event.listens_for(engine, "connect")
    def verify_database(dbapi_connection, connection_record):

        cursor = dbapi_connection.cursor()

        try:

            cursor.execute(
                "SELECT current_database()"
            )

            database_name = cursor.fetchone()[0]

            if database_name != TEST_DATABASE:
                raise RuntimeError(
                    "SAFETY BLOCK: Incorrect database"
                )

        finally:

            cursor.close()

            dbapi_connection.rollback()

    return engine


def assert_test_database(connection):

    database_name = connection.execute(
        text("SELECT current_database()")
    ).scalar_one()

    if database_name != TEST_DATABASE:
        raise RuntimeError(
            "SAFETY BLOCK: Database writes prohibited"
        )


# ==========================================
# 3. DETERMINISTIC TEST MODEL
# ==========================================

class ConstantTestModel:

    def predict(self, features):

        return np.full(
            len(features),
            1000.0,
            dtype=float
        )


# ==========================================
# 4. POSTGRESQL INTEGRATION TESTS
# ==========================================

class TestDailyPostgresIntegration(unittest.TestCase):

    @classmethod
    def setUpClass(cls):

        cls.engine = create_test_engine()

        cls.addClassCleanup(
            cls.engine.dispose
        )

        with cls.engine.connect() as connection:

            assert_test_database(connection)

            existing_tables = set(
                connection.execute(
                    text("""
                        SELECT table_name
                        FROM information_schema.tables
                        WHERE table_schema = 'public'
                          AND table_type = 'BASE TABLE'
                    """)
                ).scalars().all()
            )

            if existing_tables != set(TABLES):

                raise RuntimeError(
                    "Unexpected test database schema"
                )

            print(
                "\nPASS: Isolated test database verified"
            )


    # --------------------------------------
    # TEST FIXTURE SETUP
    # --------------------------------------

    def setUp(self):

        self.as_of_date = AS_OF_DATE

        self.model = ConstantTestModel()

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

        self.start_patch(
            api,
            "get_engine",
            side_effect=create_test_engine
        )

        self.start_patch(
            api,
            "get_forecast_date",
            return_value=self.as_of_date
        )

        self.start_patch(
            api,
            "calculate_model_hash",
            return_value=MODEL_HASH
        )

        self.addCleanup(
            self.clear_test_data
        )

        self.clear_test_data()

        self.seed_test_data()


    def start_patch(self, module, attribute, *args, **kwargs):

        patcher = patch.object(
            module,
            attribute,
            *args,
            **kwargs
        )

        result = patcher.start()

        self.addCleanup(patcher.stop)

        return result


    # --------------------------------------
    # RESET ISOLATED TEST DATA
    # --------------------------------------

    def clear_test_data(self):

        with self.engine.begin() as connection:

            assert_test_database(connection)

            connection.execute(
                text("""
                    TRUNCATE TABLE
                        public.waste_predictions,
                        public.forecast_runs,
                        public.daily_collection_history,
                        public.collection_calendar
                    RESTART IDENTITY
                """)
            )


    # --------------------------------------
    # INSERT ARTIFICIAL TEST RECORDS
    # --------------------------------------

    def seed_test_data(self):

        start_date = date(2026, 1, 1)

        history_records = [
            {
                "date": start_date + timedelta(days=i),
                "collected_kg": 1000.0,
                "source_type": "synthetic"
            }
            for i in range(30)
        ]

        calendar_records = [
            {
                "date": start_date + timedelta(days=i),
                "working_day": 1
            }
            for i in range(60)
        ]

        with self.engine.begin() as connection:

            assert_test_database(connection)

            connection.execute(
                text("""
                    INSERT INTO public.daily_collection_history (
                        date,
                        collected_kg,
                        source_type
                    )
                    VALUES (
                        :date,
                        :collected_kg,
                        :source_type
                    )
                """),
                history_records
            )

            connection.execute(
                text("""
                    INSERT INTO public.collection_calendar (
                        date,
                        working_day
                    )
                    VALUES (
                        :date,
                        :working_day
                    )
                """),
                calendar_records
            )


    # --------------------------------------
    # BUILD CURRENT INPUT VERSION
    # --------------------------------------

    def load_current_inputs(self):

        history, calendar = (
            persistence.load_forecasting_data(
                self.engine
            )
        )

        version = build_daily_version(
            history=history,
            calendar=calendar,
            as_of_date=self.as_of_date,
            model_version=persistence.MODEL_VERSION,
            model_hash=MODEL_HASH,
            data_source=persistence.DATA_SOURCE
        )

        return history, calendar, version


    # --------------------------------------
    # SAVE USING REAL PERSISTENCE FUNCTION
    # --------------------------------------

    def save_current_forecast(self):

        history, calendar, version = (
            self.load_current_inputs()
        )

        return persistence.save_predictions(
            engine=self.engine,
            history=history,
            calendar=calendar,
            as_of_date=self.as_of_date,
            model=self.model,
            version=version
        )


    # --------------------------------------
    # MODIFY TEST HISTORY
    # --------------------------------------

    def change_history(self, collected_kg):

        with self.engine.begin() as connection:

            assert_test_database(connection)

            result = connection.execute(
                text("""
                    UPDATE public.daily_collection_history
                    SET collected_kg = :collected_kg
                    WHERE date = :record_date
                """),
                {
                    "collected_kg": collected_kg,
                    "record_date": date(2026, 1, 1)
                }
            )

            self.assertEqual(
                result.rowcount,
                1
            )


    # --------------------------------------
    # DATABASE COUNTS
    # --------------------------------------

    def get_counts(self):

        with self.engine.connect() as connection:

            assert_test_database(connection)

            result = connection.execute(
                text("""
                    SELECT
                        (
                            SELECT COUNT(*)
                            FROM public.forecast_runs
                        ) AS run_count,
                        (
                            SELECT COUNT(*)
                            FROM public.waste_predictions
                        ) AS prediction_count
                """)
            ).mappings().one()

            return (
                int(result["run_count"]),
                int(result["prediction_count"])
            )


    # --------------------------------------
    # DATABASE SNAPSHOT
    # --------------------------------------

    def get_snapshot(self):

        queries = {
            "history": """
                SELECT *
                FROM public.daily_collection_history
                ORDER BY date
            """,
            "calendar": """
                SELECT *
                FROM public.collection_calendar
                ORDER BY date
            """,
            "runs": """
                SELECT *
                FROM public.forecast_runs
                ORDER BY id
            """,
            "predictions": """
                SELECT *
                FROM public.waste_predictions
                ORDER BY id
            """
        }

        snapshot = {}

        with self.engine.connect().execution_options(
            isolation_level="REPEATABLE READ"
        ) as connection:

            with connection.begin():

                connection.execute(
                    text("SET TRANSACTION READ ONLY")
                )

                assert_test_database(connection)

                for name, query in queries.items():

                    rows = connection.execute(
                        text(query)
                    ).mappings().all()

                    snapshot[name] = [
                        dict(row)
                        for row in rows
                    ]

        return snapshot


    # ======================================
    # TEST 1: INITIAL FORECAST CREATION
    # ======================================

    def test_initial_forecast_creation(self):

        run_id, created, predictions = (
            self.save_current_forecast()
        )

        self.assertTrue(created)

        self.assertGreater(run_id, 0)

        self.assertEqual(len(predictions), 7)

        self.assertEqual(
            predictions["predicted_kg"].sum(),
            7000.0
        )

        self.assertTrue(
            predictions["unit"].eq("kg").all()
        )

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )

        snapshot = self.get_snapshot()

        run = snapshot["runs"][0]

        self.assertEqual(
            run["status"],
            "completed"
        )

        self.assertEqual(
            run["model_hash"],
            MODEL_HASH
        )

        self.assertEqual(
            run["synthetic_record_count"],
            30
        )

        self.assertEqual(
            run["actual_record_count"],
            0
        )

        self.assertTrue(
            run["history_is_fresh"]
        )

        self.assertEqual(
            run["history_through_date"],
            self.as_of_date
        )


    # ======================================
    # TEST 2: IDENTICAL INPUT REUSES VERSION
    # ======================================

    def test_identical_input_reuses_version(self):

        first_id, first_created, first_predictions = (
            self.save_current_forecast()
        )

        with patch.object(
            persistence,
            "generate_forecast",
            side_effect=AssertionError(
                "Inference must not run for reused versions"
            )
        ):

            second_id, second_created, second_predictions = (
                self.save_current_forecast()
            )

        self.assertTrue(first_created)

        self.assertFalse(second_created)

        self.assertEqual(first_id, second_id)

        self.assertTrue(
            first_predictions.equals(
                second_predictions
            )
        )

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )


    # ======================================
    # TEST 3: CHANGED INPUT CREATES VERSION
    # ======================================

    def test_changed_input_creates_version(self):

        first_id, _, _ = (
            self.save_current_forecast()
        )

        first_hash = self.get_snapshot()[
            "runs"
        ][0]["input_hash"]

        self.change_history(1500.0)

        second_id, created, _ = (
            self.save_current_forecast()
        )

        self.assertTrue(created)

        self.assertNotEqual(
            first_id,
            second_id
        )

        runs = self.get_snapshot()["runs"]

        self.assertNotEqual(
            first_hash,
            runs[1]["input_hash"]
        )

        self.assertEqual(
            self.get_counts(),
            (2, 14)
        )


    # ======================================
    # TEST 4: A -> B -> A VERSION REUSE
    # ======================================

    def test_reverted_input_reuses_original(self):

        run_a, created_a, _ = (
            self.save_current_forecast()
        )

        self.change_history(1500.0)

        run_b, created_b, _ = (
            self.save_current_forecast()
        )

        self.change_history(1000.0)

        run_a_again, created_again, _ = (
            self.save_current_forecast()
        )

        self.assertTrue(created_a)

        self.assertTrue(created_b)

        self.assertFalse(created_again)

        self.assertNotEqual(run_a, run_b)

        self.assertEqual(run_a, run_a_again)

        self.assertEqual(
            self.get_counts(),
            (2, 14)
        )

        response = api.get_latest_daily_forecast()

        self.assertEqual(
            response["run_id"],
            run_a
        )

        self.assertTrue(
            response["forecast_is_current"]
        )


    # ======================================
    # TEST 5: CONCURRENT FORECAST CREATION
    # ======================================

    def test_concurrent_forecast_creation(self):

        history, calendar, version = (
            self.load_current_inputs()
        )

        barrier = Barrier(2)

        def worker():

            worker_engine = create_test_engine()

            try:

                barrier.wait(timeout=15)

                return persistence.save_predictions(
                    engine=worker_engine,
                    history=history.copy(deep=True),
                    calendar=calendar.copy(deep=True),
                    as_of_date=self.as_of_date,
                    model=ConstantTestModel(),
                    version=version.copy()
                )

            finally:

                worker_engine.dispose()

        with ThreadPoolExecutor(
            max_workers=2
        ) as executor:

            first_future = executor.submit(worker)

            second_future = executor.submit(worker)

            first_result = first_future.result(
                timeout=60
            )

            second_result = second_future.result(
                timeout=60
            )

        first_id, first_created, first_predictions = (
            first_result
        )

        second_id, second_created, second_predictions = (
            second_result
        )

        self.assertEqual(
            first_id,
            second_id
        )

        self.assertEqual(
            sorted([
                first_created,
                second_created
            ]),
            [False, True]
        )

        self.assertEqual(
            len(first_predictions),
            7
        )

        self.assertTrue(
            first_predictions.equals(
                second_predictions
            )
        )

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )


    # ======================================
    # TEST 6: REAL TRANSACTION ROLLBACK
    # ======================================

    def test_failed_insert_rolls_back(self):

        original_insert = (
            persistence.insert_predictions
        )

        before = self.get_snapshot()

        def insert_then_fail(
            connection,
            run_id,
            predictions,
            as_of_date
        ):

            # Insert all seven valid predictions.

            original_insert(
                connection=connection,
                run_id=run_id,
                predictions=predictions,
                as_of_date=as_of_date
            )

            # Force a real PostgreSQL CHECK violation.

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
                        -100.0,
                        1,
                        'kg'
                    )
                """),
                {
                    "run_id": run_id,
                    "target_date": (
                        as_of_date + timedelta(days=8)
                    )
                }
            )

        with patch.object(
            persistence,
            "insert_predictions",
            side_effect=insert_then_fail
        ):

            with self.assertRaises(
                IntegrityError
            ) as context:

                self.save_current_forecast()

        self.assertEqual(
            getattr(
                context.exception.orig,
                "sqlstate",
                None
            ),
            "23514"
        )

        self.assertEqual(
            self.get_counts(),
            (0, 0)
        )

        self.assertEqual(
            before,
            self.get_snapshot()
        )

        # Verify that saving works after rollback.

        run_id, created, predictions = (
            self.save_current_forecast()
        )

        self.assertGreater(run_id, 0)

        self.assertTrue(created)

        self.assertEqual(len(predictions), 7)

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )


    # ======================================
    # TEST 7: EXACT API VERSION RETRIEVAL
    # ======================================

    def test_api_returns_matching_version(self):

        run_id, _, _ = (
            self.save_current_forecast()
        )

        result = api.get_latest_daily_forecast()

        self.assertEqual(
            result["run_id"],
            run_id
        )

        self.assertEqual(
            result["version_status"],
            "current"
        )

        self.assertTrue(
            result["forecast_is_current"]
        )

        self.assertFalse(
            result["refresh_required"]
        )

        self.assertFalse(
            result["is_legacy_forecast"]
        )

        self.assertEqual(
            result["input_hash"],
            result["current_input_hash"]
        )

        self.assertEqual(
            len(result["predictions"]),
            7
        )

        self.assertEqual(
            sum(
                row["predicted_kg"]
                for row in result["predictions"]
            ),
            7000.0
        )

        self.assertTrue(
            result["is_prototype"]
        )

        self.assertFalse(
            result["operationally_validated"]
        )


    # ======================================
    # TEST 8: OUTDATED API VERSION
    # ======================================

    def test_api_reports_outdated_version(self):

        run_id, _, _ = (
            self.save_current_forecast()
        )

        self.change_history(1500.0)

        result = api.get_latest_daily_forecast()

        self.assertEqual(
            result["run_id"],
            run_id
        )

        self.assertEqual(
            result["version_status"],
            "outdated"
        )

        self.assertFalse(
            result["forecast_is_current"]
        )

        self.assertTrue(
            result["refresh_required"]
        )

        self.assertFalse(
            result["is_legacy_forecast"]
        )

        self.assertNotEqual(
            result["input_hash"],
            result["current_input_hash"]
        )

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )


    # ======================================
    # TEST 9: LEGACY API VERSION
    # ======================================

    def test_api_returns_legacy_version(self):

        history, calendar, _ = (
            self.load_current_inputs()
        )

        predictions = persistence.generate_forecast(
            history=history,
            calendar=calendar,
            as_of_date=self.as_of_date,
            model=self.model
        )

        with self.engine.begin() as connection:

            assert_test_database(connection)

            run_id = connection.execute(
                text("""
                    INSERT INTO public.forecast_runs (
                        forecast_as_of,
                        model_version,
                        data_source,
                        status
                    )
                    VALUES (
                        :forecast_as_of,
                        :model_version,
                        :data_source,
                        'completed'
                    )
                    RETURNING id
                """),
                {
                    "forecast_as_of": self.as_of_date,
                    "model_version": (
                        persistence.MODEL_VERSION
                    ),
                    "data_source": (
                        persistence.DATA_SOURCE
                    )
                }
            ).scalar_one()

            persistence.insert_predictions(
                connection=connection,
                run_id=run_id,
                predictions=predictions,
                as_of_date=self.as_of_date
            )

        result = api.get_latest_daily_forecast()

        self.assertEqual(
            result["run_id"],
            run_id
        )

        self.assertEqual(
            result["version_status"],
            "legacy"
        )

        self.assertTrue(
            result["is_legacy_forecast"]
        )

        self.assertTrue(
            result["refresh_required"]
        )

        self.assertFalse(
            result["forecast_is_current"]
        )

        self.assertIsNone(
            result["input_hash"]
        )

        self.assertIsNone(
            result["history_is_fresh"]
        )

        self.assertIsNone(
            result["history_through_date"]
        )

        self.assertEqual(
            len(result["predictions"]),
            7
        )


    # ======================================
    # TEST 10: READ-ONLY API RETRIEVAL
    # ======================================

    def test_api_does_not_modify_database(self):

        self.save_current_forecast()

        before = self.get_snapshot()

        with patch.object(
            persistence,
            "generate_forecast",
            side_effect=AssertionError(
                "GET must not perform inference"
            )
        ):

            first_response = (
                api.get_latest_daily_forecast()
            )

            second_response = (
                api.get_latest_daily_forecast()
            )

        after = self.get_snapshot()

        self.assertEqual(
            first_response,
            second_response
        )

        self.assertEqual(
            before,
            after
        )

        self.assertEqual(
            self.get_counts(),
            (1, 7)
        )


# ==========================================
# 5. RUN INTEGRATION TESTS
# ==========================================

if __name__ == "__main__":

    unittest.main(verbosity=2)
