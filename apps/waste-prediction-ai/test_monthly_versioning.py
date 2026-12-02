"""Read-only mocked tests for monthly forecast version retrieval."""
import unittest
from datetime import date, datetime, timezone
from unittest.mock import MagicMock, patch

import pandas as pd
from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError
import forecast_api as api

LATEST = date(2026, 4, 1)
EXPECTED = date(2026, 5, 1)
HASH = 'a' * 64


def saved_run(id=1, fingerprint=HASH):
    return dict(id=id, input_hash=fingerprint, forecast_month=EXPECTED,
                data_through_month=LATEST, data_source=api.MONTHLY_DATA_SOURCE,
                created_at=datetime(2026, 5, 1, tzinfo=timezone.utc))


def history():
    return pd.DataFrame(dict(month=pd.to_datetime(['2026-03-01', '2026-04-01']),
                             deg_loads=[46.5, 44.5], nondeg_loads=[10.5, 7.0],
                             status=['confirmed', 'confirmed']))


def predictions():
    return [dict(category=category, selected_method='naive', actual_method='naive',
                 predicted_loads=value, unit='loads')
            for category, value in [('deg_loads', 44.5), ('nondeg_loads', 7.0)]]


class TestMonthlySelection(unittest.TestCase):
    def setUp(self):
        self.connection = MagicMock()

    def select(self, *results):
        self.connection.execute.return_value.mappings.return_value.first.side_effect = results
        return api.select_monthly_run(self.connection, LATEST, EXPECTED, HASH)

    def test_exact_match(self):
        run = saved_run()
        self.assertEqual(self.select(run), (run, True))
        self.assertEqual(self.connection.execute.call_count, 1)
        sql, params = self.connection.execute.call_args.args
        for clause in ['input_hash = :input_hash', 'forecast_month = :expected_month',
                       'data_through_month = :latest_month', "status = 'completed'", 'data_source = :data_source']:
            self.assertIn(clause, str(sql))
        self.assertEqual(params['input_hash'], HASH)
        self.assertEqual(params['latest_month'], LATEST)
        self.assertEqual(params['expected_month'], EXPECTED)

    def test_restored_version_selected_first(self):
        original = saved_run(1)
        newer = saved_run(2, 'b' * 64)
        self.assertEqual(self.select(original, newer), (original, True))
        self.assertEqual(self.connection.execute.call_count, 1)

    def test_outdated_fallback(self):
        run = saved_run(2, 'b' * 64)
        self.assertEqual(self.select(None, run), (run, False))
        self.assertEqual(self.connection.execute.call_count, 2)

    def test_legacy_fallback(self):
        run = saved_run(fingerprint=None)
        self.assertEqual(self.select(None, run), (run, False))

    def test_no_eligible_run(self):
        self.assertEqual(self.select(None, None), (None, False))

    def test_fallback_sql_guards(self):
        self.select(None, None)
        sql, params = self.connection.execute.call_args.args
        for clause in ['forecast_month <= :expected_month', 'data_through_month <= :latest_month',
                       "status = 'completed'", 'data_source = :data_source',
                       "forecast_month = (data_through_month + INTERVAL '1 month')::date",
                       'ORDER BY forecast_month DESC, created_at DESC, id DESC']:
            self.assertIn(clause, str(sql))
        self.assertEqual(params['data_source'], api.MONTHLY_DATA_SOURCE)


class TestMonthlyAPI(unittest.TestCase):
    def setUp(self):
        self.engine = MagicMock()
        self.connection = self.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        self.connection.execute.return_value.mappings.return_value.all.return_value = predictions()
        for name, value in [('get_engine', self.engine), ('calculate_input_hash', HASH),
                            ('select_monthly_run', (saved_run(), True))]:
            p = patch.object(api, name, return_value=value)
            setattr(self, name, p.start())
            self.addCleanup(p.stop)
        p = patch.object(api.pd, 'read_sql', return_value=history())
        self.read_sql = p.start()
        self.addCleanup(p.stop)

    def assert_status(self, status):
        with self.assertRaises(HTTPException) as cm:
            api.get_latest_monthly_forecast()
        self.assertEqual(cm.exception.status_code, status)
        self.engine.dispose.assert_called_once()

    def test_current_response(self):
        result = api.get_latest_monthly_forecast()
        self.assertEqual(result['run_id'], 1)
        self.assertEqual(result['forecast_month'], '2026-05')
        self.assertEqual(result['latest_confirmed_month'], '2026-04')
        self.assertEqual(result['expected_forecast_month'], '2026-05')
        self.assertEqual(result['current_input_hash'], HASH)
        self.assertEqual(result['input_hash'], HASH)
        self.assertTrue(result['forecast_is_current'])
        self.assertFalse(result['refresh_required'])
        self.assertFalse(result['is_legacy_forecast'])
        self.assertEqual(result['version_status'], 'current')
        self.assertEqual(result['warnings'], [])
        self.assertEqual(result['predictions'], predictions())
        self.select_monthly_run.assert_called_once_with(self.connection, LATEST, EXPECTED, HASH)
        self.engine.dispose.assert_called_once()

    def test_outdated_response(self):
        self.select_monthly_run.return_value = (saved_run(2, 'b' * 64), False)
        result = api.get_latest_monthly_forecast()
        self.assertEqual(result['version_status'], 'outdated')
        self.assertFalse(result['forecast_is_current'])
        self.assertTrue(result['refresh_required'])
        self.assertTrue(result['warnings'])

    def test_legacy_response(self):
        self.select_monthly_run.return_value = (saved_run(fingerprint=None), False)
        result = api.get_latest_monthly_forecast()
        self.assertEqual(result['version_status'], 'legacy')
        self.assertTrue(result['is_legacy_forecast'])
        self.assertTrue(result['refresh_required'])

    def test_missing_run(self):
        self.select_monthly_run.return_value = (None, False)
        self.assert_status(404)

    def test_empty_history(self):
        self.read_sql.return_value = history().iloc[:0]
        self.assert_status(409)
        self.select_monthly_run.assert_not_called()

    def test_unconfirmed_history(self):
        self.read_sql.return_value = history().assign(status='draft')
        self.assert_status(409)

    def test_duplicate_month(self):
        self.read_sql.return_value = history().assign(month=pd.Timestamp('2026-04-01'))
        self.assert_status(409)

    def test_non_month_start(self):
        self.read_sql.return_value = history().assign(month=pd.Timestamp('2026-04-02'))
        self.assert_status(409)

    def test_negative_history(self):
        self.read_sql.return_value = history().assign(deg_loads=-1)
        self.assert_status(409)

    def test_nonfinite_history(self):
        self.read_sql.return_value = history().assign(nondeg_loads=float('nan'))
        self.assert_status(409)

    def test_incomplete_predictions(self):
        self.connection.execute.return_value.mappings.return_value.all.return_value = predictions()[:1]
        self.assert_status(409)

    def test_duplicate_categories(self):
        rows = predictions()
        rows[1]['category'] = rows[0]['category']
        self.connection.execute.return_value.mappings.return_value.all.return_value = rows
        self.assert_status(409)

    def test_invalid_prediction_values(self):
        for value in [-1, float('inf'), float('nan')]:
            with self.subTest(value=value):
                self.engine.dispose.reset_mock()
                rows = predictions()
                rows[0]['predicted_loads'] = value
                self.connection.execute.return_value.mappings.return_value.all.return_value = rows
                self.assert_status(409)

    def test_invalid_units(self):
        rows = predictions()
        rows[0]['unit'] = 'kg'
        self.connection.execute.return_value.mappings.return_value.all.return_value = rows
        self.assert_status(409)

    def test_read_only_transaction(self):
        api.get_latest_monthly_forecast()
        self.engine.connect.return_value.execution_options.assert_called_once_with(isolation_level='REPEATABLE READ')
        self.connection.begin.assert_called_once()
        statements = [str(c.args[0]).strip().upper() for c in self.connection.execute.call_args_list]
        self.assertEqual(statements[0], 'SET TRANSACTION READ ONLY')
        self.assertTrue(all(s.startswith('SELECT') for s in statements[1:]))

    def test_database_error(self):
        self.read_sql.side_effect = SQLAlchemyError('test failure')
        self.assert_status(503)


if __name__ == '__main__':
    unittest.main()
