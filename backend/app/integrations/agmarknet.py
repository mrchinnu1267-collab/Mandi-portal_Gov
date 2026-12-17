from __future__ import annotations

import logging
import time
from datetime import date
from decimal import Decimal
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.integrations.base import ProviderError


logger = logging.getLogger("bmc.agmarknet")


class AgmarknetLastWeekProvider:
    """Public AGMARKNET 2.0 last-week modal-price report client.

    Verified on 2026-12-17:
      GET https://api.agmarknet.gov.in/v1/prices-and-arrivals/commodity-price/lastweek
      ?marketId=112&stateId=16&commodityId=65&includeExcel=false
    Returns modal prices for up to seven dates, with "NR" for non-reported days.
    It does NOT return min/max prices or arrival quantities. Those fields remain
    NULL when imported to price_history. The separate detailed report endpoint
    requires a CAPTCHA and is intentionally not automated.
    """

    code = "AGMARKNET_LASTWEEK"
    name = "AGMARKNET 2.0 last-week modal prices"

    def __init__(self, settings: Settings | None = None, client: httpx.Client | None = None):
        self.settings = settings or get_settings()
        self._owns_client = client is None
        self.client = client or httpx.Client(
            timeout=httpx.Timeout(45),
            follow_redirects=True,
            headers={
                "User-Agent": self.settings.agmarknet_user_agent,
                "Accept": "application/json",
                "Origin": "https://agmarknet.gov.in",
                "Referer": "https://agmarknet.gov.in/",
            },
        )

    def close(self) -> None:
        if self._owns_client:
            self.client.close()

    def fetch_last_week(
        self, *, state_agmarknet_id: int, market_agmarknet_id: int, commodity_agmarknet_id: int
    ) -> dict[str, Any]:
        url = f"{self.settings.agmarknet_base_url.rstrip('/')}/prices-and-arrivals/commodity-price/lastweek"
        params = {
            "marketId": market_agmarknet_id,
            "stateId": state_agmarknet_id,
            "commodityId": commodity_agmarknet_id,
            "includeExcel": "false",
        }
        retries = 0
        last_error = "AGMARKNET request failed"
        for attempt in range(3):
            try:
                response = self.client.get(url, params=params)
                if response.status_code in (429, 500, 502, 503, 504):
                    last_error = f"AGMARKNET responded with HTTP {response.status_code}"
                    if attempt < 2:
                        time.sleep(2 ** attempt)
                        retries += 1
                        continue
                    raise ProviderError(last_error, retry_count=retries)
                if response.status_code >= 400:
                    raise ProviderError(
                        f"AGMARKNET returned HTTP {response.status_code}", retry_count=retries
                    )
                return response.json()
            except ProviderError:
                raise
            except (httpx.TimeoutException, httpx.NetworkError, ValueError) as exc:
                last_error = f"AGMARKNET network/parse error: {exc.__class__.__name__}"
                if attempt < 2:
                    time.sleep(2 ** attempt)
                    retries += 1
                    continue
                raise ProviderError(last_error, retry_count=retries) from exc
        raise ProviderError(last_error, retry_count=retries)


def parse_lastweek_payload(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Convert the wide date-columns payload into modal observation rows.

    Non-reported tokens (NR, NA, '-', blank) are skipped; missing days are never
    interpolated or filled.
    """

    if not payload or not payload.get("data"):
        return []
    date_keys: list[str] = []
    for col in payload.get("columns", []):
        key = str(col.get("key", ""))
        if len(key) == 10 and key[4] == "-" and key[7] == "-":
            try:
                date.fromisoformat(key)
                date_keys.append(key)
            except ValueError:
                continue
    rows: list[dict[str, Any]] = []
    for row in payload.get("data", []):
        variety = str(row.get("variety") or "").strip()
        unit = str(row.get("unitOfPrice") or "INR/quintal").strip()
        for market_date in date_keys:
            value = row.get(market_date)
            if value is None:
                continue
            text = str(value).strip().upper()
            if text in ("NR", "NA", "N/A", "-", "", "NONE", "NULL"):
                continue
            try:
                amount = Decimal(text.replace(",", ""))
            except Exception:
                continue
            if not amount.is_finite() or amount <= 0:
                continue
            rows.append(
                {
                    "market_date": date.fromisoformat(market_date),
                    "variety": variety,
                    "modal_price": amount.quantize(Decimal("0.01")),
                    "price_unit": "INR/quintal" if "quintal" in unit.lower() else unit,
                }
            )
    return rows

