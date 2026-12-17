from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.services.sync_service import run_ogd_sync


logger = logging.getLogger("bmc.scheduler")


def _scheduled_sync() -> None:
    db = SessionLocal()
    try:
        log = run_ogd_sync(db)
        logger.info(
            "Scheduled OGD sync finished id=%s status=%s inserted=%s updated=%s error=%s",
            log.id,
            log.status,
            log.inserted,
            log.updated,
            log.error_message,
        )
    finally:
        db.close()


def start_scheduler() -> BackgroundScheduler:
    settings = get_settings()
    scheduler = BackgroundScheduler(timezone="Asia/Kolkata")
    scheduler.add_job(
        _scheduled_sync,
        CronTrigger(
            hour=settings.scheduler_hour_ist,
            minute=settings.scheduler_minute_ist,
            timezone="Asia/Kolkata",
        ),
        id="ogd-daily-mandi-sync",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=3600,
    )
    scheduler.start()
    logger.info("Scheduler started: daily OGD sync at configured IST time")
    return scheduler

