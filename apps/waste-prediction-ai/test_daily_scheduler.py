
import asyncio
import unittest

from datetime import date
from unittest.mock import patch

from daily_scheduler import daily_forecast_scheduler


class TestDailyScheduler(unittest.IsolatedAsyncioTestCase):

    async def test_date_rollover(self):

        stop_event = asyncio.Event()

        simulated_dates = [
            date(2026, 12, 2),
            date(2026, 12, 2),
            date(2026, 12, 3),
            date(2026, 12, 3),
            date(2026, 12, 4),
        ]

        generated_dates = []

        def fake_forecast_job(as_of_date):
            generated_dates.append(as_of_date)

            return {
                "run_id": len(generated_dates),
                "created": True
            }

        async def fake_wait_for(awaitable, timeout):
            awaitable.close()

            if len(generated_dates) == 3:
                stop_event.set()

            raise asyncio.TimeoutError

        with (
            patch(
                "daily_scheduler.get_current_date",
                side_effect=simulated_dates
            ),
            patch(
                "daily_scheduler.run_daily_forecast_job",
                side_effect=fake_forecast_job
            ),
            patch(
                "daily_scheduler.asyncio.wait_for",
                side_effect=fake_wait_for
            )
        ):
            await daily_forecast_scheduler(stop_event)

        self.assertEqual(
            generated_dates,
            [
                date(2026, 12, 2),
                date(2026, 12, 3),
                date(2026, 12, 4)
            ]
        )

        print("\nPASS: Automatic date rollover")
        print("PASS: One forecast job per day")
        print("PASS: No repeated same-day execution")


if __name__ == "__main__":
    unittest.main()
