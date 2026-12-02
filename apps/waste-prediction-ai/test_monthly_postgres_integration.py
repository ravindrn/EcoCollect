import unittest
from datetime import date
from unittest.mock import patch
from contextlib import redirect_stdout
from io import StringIO

import pandas as pd
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException
import forecast_api as api
import save_monthly_forecast as job
from database import get_engine

DB = 'ecocollect_monthly_test'
TABLES = ('monthly_waste_loads', 'monthly_forecast_runs', 'monthly_forecast_predictions')

class TestMonthlyPostgresIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        original = get_engine()
        try:
            url = original.url
            if url.get_backend_name() != 'postgresql' or url.database not in ('ecocollect', DB):
                raise RuntimeError('Unexpected database configuration')
            cls.engine = create_engine(url.set(database=DB), pool_pre_ping=True, hide_parameters=True)
        finally:
            original.dispose()
        @event.listens_for(cls.engine, 'connect')
        def guard(dbapi_connection, record):
            with dbapi_connection.cursor() as cursor:
                cursor.execute('SELECT current_database()')
                if cursor.fetchone()[0] != DB:
                    raise RuntimeError('Unsafe database connection')
            dbapi_connection.rollback()
        with cls.engine.connect() as c:
            names = set(c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")).scalars())
            if names != set(TABLES):
                raise RuntimeError('Unexpected test database tables')

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()

    def setUp(self):
        with self.engine.begin() as c:
            if c.execute(text('SELECT current_database()')).scalar_one() != DB:
                raise RuntimeError('Unsafe database')
            c.execute(text('TRUNCATE public.monthly_forecast_predictions, public.monthly_forecast_runs, public.monthly_waste_loads RESTART IDENTITY'))
            c.execute(text("INSERT INTO public.monthly_waste_loads (month, deg_loads, nondeg_loads, status) VALUES (:month,:deg,:nondeg,'confirmed')"), [dict(month=m.date(), deg=30+i%5, nondeg=10+i%3) for i,m in enumerate(pd.date_range('2025-01-01', periods=16, freq='MS'))])
        for module in (api, job):
            p = patch.object(module, 'get_engine', return_value=self.engine)
            p.start()
            self.addCleanup(p.stop)

    def generate(self):
        with redirect_stdout(StringIO()):
            return job.run_monthly_forecast_job()

    def snapshot(self):
        with self.engine.connect() as c:
            return [c.execute(text('SELECT * FROM public.'+t+' ORDER BY 1')).all() for t in TABLES]

    def counts(self):
        return tuple(map(len, self.snapshot()))

    def edit(self, value):
        with self.engine.begin() as c:
            c.execute(text("UPDATE public.monthly_waste_loads SET deg_loads=:v WHERE month='2026-04-01'"), {'v':value})

    def test_initial_generation(self):
        r=self.generate()
        self.assertTrue(r['created'])
        self.assertEqual(self.counts(), (16,1,2))
        a=api.get_latest_monthly_forecast()
        self.assertEqual(a['run_id'],r['run_id'])
        self.assertEqual(a['forecast_month'],'2026-05')
        self.assertEqual(a['version_status'],'current')
        self.assertEqual(len(a['predictions']),2)

    def test_identical_reuse(self):
        a=self.generate(); b=self.generate()
        self.assertFalse(b['created'])
        self.assertEqual(a['run_id'],b['run_id'])
        self.assertEqual(self.counts(),(16,1,2))

    def test_edit_and_restore(self):
        a=self.generate(); self.edit(45)
        stale=api.get_latest_monthly_forecast()
        self.assertEqual(stale['version_status'],'outdated')
        self.assertTrue(stale['refresh_required'])
        b=self.generate()
        self.assertTrue(b['created'])
        self.assertNotEqual(a['run_id'],b['run_id'])
        self.assertEqual(api.get_latest_monthly_forecast()['run_id'],b['run_id'])
        self.edit(30)
        self.assertEqual(api.get_latest_monthly_forecast()['run_id'],a['run_id'])
        self.assertFalse(self.generate()['created'])
        self.assertEqual(self.counts(),(16,2,4))

    def test_legacy(self):
        self.generate()
        with self.engine.begin() as c:
            c.execute(text('UPDATE public.monthly_forecast_runs SET input_hash=NULL'))
        a=api.get_latest_monthly_forecast()
        self.assertEqual(a['version_status'],'legacy')
        self.assertTrue(a['refresh_required'])

    def test_missing_run(self):
        with self.assertRaises(HTTPException) as e:
            api.get_latest_monthly_forecast()
        self.assertEqual(e.exception.status_code,404)

    def test_read_only_api(self):
        self.generate(); before=self.snapshot()
        api.get_latest_monthly_forecast()
        self.assertEqual(before,self.snapshot())

    def test_duplicate_constraint(self):
        self.generate(); before=self.snapshot()
        with self.assertRaises(IntegrityError):
            with self.engine.begin() as c:
                c.execute(text('INSERT INTO public.monthly_forecast_runs (forecast_month,data_through_month,data_source,input_hash,status) SELECT forecast_month,data_through_month,data_source,input_hash,status FROM public.monthly_forecast_runs'))
        self.assertEqual(before,self.snapshot())

    def test_invalid_prediction_rollback(self):
        monthly=job.load_monthly_data(self.engine)
        result=job.generate_monthly_forecast(monthly)
        result['forecast']=result['forecast'].copy()
        result['forecast'].loc[result['forecast'].index[-1],'forecast_loads']=-1.0
        before=self.snapshot()
        with self.assertRaises(IntegrityError):
            job.save_monthly_predictions(self.engine,result,date(2026,4,1),job.calculate_input_hash(monthly))
        self.assertEqual(before,self.snapshot())
        self.assertTrue(self.generate()['created'])

    def test_future_failed_wrong_source_excluded(self):
        a=self.generate(); self.edit(45)
        with self.engine.begin() as c:
            for fm,dm,source,status,h in [('2026-06-01','2026-05-01',job.DATA_SOURCE,'completed','a'*64),('2026-05-01','2026-04-01',job.DATA_SOURCE,'failed','b'*64),('2026-05-01','2026-04-01','OTHER_SOURCE','completed','c'*64)]:
                c.execute(text('INSERT INTO public.monthly_forecast_runs (forecast_month,data_through_month,data_source,status,input_hash) VALUES (:fm,:dm,:source,:status,:h)'),dict(fm=date.fromisoformat(fm),dm=date.fromisoformat(dm),source=source,status=status,h=h))
        self.assertEqual(api.get_latest_monthly_forecast()['run_id'],a['run_id'])

if __name__ == '__main__':
    unittest.main()
