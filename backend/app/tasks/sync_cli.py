from __future__ import annotations

import argparse
import json
import sys

from app.core.database import SessionLocal
from app.services.sync_service import run_ogd_sync


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run Bharat Mandi Connect synchronization jobs."
    )
    parser.add_argument(
        "job", choices=["ogd", "anomalies"], nargs="?", default="ogd",
        help="ogd: fetch and store the official current daily price resource; anomalies: rerun screening.",
    )
    args = parser.parse_args()
    db = SessionLocal()
    try:
        if args.job == "anomalies":
            from app.analytics.anomalies import detect_and_store_anomalies

            count = detect_and_store_anomalies(db)
            print(json.dumps({"job": "anomalies", "signals_stored_or_refreshed": count}))
            return 0
        log = run_ogd_sync(db)
        print(
            json.dumps(
                {
                    "job": "ogd",
                    "log_id": log.id,
                    "status": log.status,
                    "records_fetched": log.records_fetched,
                    "inserted": log.inserted,
                    "updated": log.updated,
                    "records_rejected": log.records_rejected,
                    "duplicates_skipped": log.duplicates_skipped,
                    "pages_fetched": log.pages_fetched,
                    "error_message": log.error_message,
                },
                default=str,
            )
        )
        return 0 if log.status in ("success", "partial") else 1
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())

