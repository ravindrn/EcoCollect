
import asyncio
import logging

from contextlib import asynccontextmanager
from datetime import datetime
from zoneinfo import ZoneInfo

from config import APP_MODE
from save_forecast import run_daily_forecast_job


logger = logging.getLogger("daily_scheduler")

TIMEZONE = ZoneInfo("Asia/Colombo")
CHECK_INTERVAL_SECONDS = 60


def get_current_date():
    return datetime.now(TIMEZONE).date()


async def daily_forecast_scheduler(stop_event):
    last_successful_date = None

    logger.info("Daily forecast scheduler started")

    while not stop_event.is_set():

        current_date = get_current_date()

        if current_date != last_successful_date:

            try:
                result = await asyncio.to_thread(
                    run_daily_forecast_job,
                    as_of_date=current_date
                )

                last_successful_date = current_date

                logger.info(
                    "Daily forecast ready: date=%s, run_id=%s, created=%s",
                    current_date,
                    result["run_id"],
                    result["created"]
                )

            except Exception:
                logger.exception(
                    "Daily forecasting failed. Will retry."
                )

        try:
            await asyncio.wait_for(
                stop_event.wait(),
                timeout=CHECK_INTERVAL_SECONDS
            )

        except asyncio.TimeoutError:
            pass

    logger.info("Daily forecast scheduler stopped")


@asynccontextmanager
async def lifespan(app):

    if APP_MODE != "prototype":

        logger.warning(
            "Automatic prototype forecasting disabled "
            "outside prototype mode"
        )

        yield
        return

    stop_event = asyncio.Event()

    scheduler_task = asyncio.create_task(
        daily_forecast_scheduler(stop_event)
    )

    try:
        yield

    finally:
        stop_event.set()
        await scheduler_task
