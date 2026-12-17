from __future__ import annotations

from decimal import Decimal
import logging
import time
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.integrations.base import FetchResult, MarketDataProvider, ProviderError, RawPriceRecord
from app.services.normalization import (
    canonical_state,
    clean_text,
    normalize_name,
    parse_date_flexible,
    parse_price,
)


logger = logging.getLogger("bmc.ogd")


class OGDCurrentDailyPriceProvider(MarketDataProvider):
    """Official data.gov.in resource 9ef84268... (current daily mandi prices).

    Verified on 2026-12-17: GET /resource/{id}?api-key=...&format=json&limit=1000
    returns records, total, count, updated_date. The dataset is a daily reported
    snapshot, not a real-time auction feed, and its records do not contain
    arrival quantities or a per-row price unit. We therefore leave arrivals NULL
    and record the published dataset convention (Rs./quintal) explicitly.
    """

    code = "OGD_MANDI_DAILY"
    name = "data.gov.in Current Daily Mandi Prices"

    def __init__(self, settings: Settings | None = None, client: httpx.Client | None = None):
        self.settings = settings or get_settings()
        self._owns_client = client is None
        self.client = client or httpx.Client(
            timeout=httpx.Timeout(self.settings.sync_request_timeout_seconds),
            follow_redirects=True,
            headers={"User-Agent": "BharatMandiConnect/1.0 (official data sync)"},
        )

    def close(self) -> None:
        if self._owns_client:
            self.client.close()

    def _request_page(self, offset: int, limit: int) -> tuple[dict, int]:
        settings = self.settings
        if not settings.ogd_api_key:
            raise ProviderError(
                "OGD API key is not configured. Set OGD_API_KEY in the backend environment.",
                retry_count=0,
            )
        url = f"{settings.ogd_base_url.rstrip('/')}/{settings.ogd_resource_id}"
        params = {
            "api-key": settings.ogd_api_key,
            "format": "json",
            "limit": limit,
            "offset": offset,
        }
        retries = 0
        last_error = "Unknown OGD API error"
        for attempt in range(settings.sync_max_retries + 1):
            try:
                response = self.client.get(url, params=params)
                if response.status_code in (429, 500, 502, 503, 504):
                    last_error = f"OGD API responded with HTTP {response.status_code}"
                    if attempt < settings.sync_max_retries:
                        time.sleep(min(30, 2 ** attempt))
                        retries += 1
                        continue
                    raise ProviderError(last_error, retry_count=retries)
                if response.status_code >= 400:
                    message = last_error
                    try:
                        message = response.json().get("error") or message
                    except ValueError:
                        message = f"OGD API responded with HTTP {response.status_code}"
                    raise ProviderError(f"OGD API rejected the request: {message}", retry_count=retries)
                payload = response.json()
                if payload.get("status") not in (None, "ok") and "records" not in payload:
                    raise ProviderError(
                        f"OGD API returned an unexpected payload: {payload.get('message', 'unknown error')}",
                        retry_count=retries,
                    )
                return payload, retries
            except ProviderError:
                raise
            except (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError, ValueError) as exc:
                last_error = f"OGD API network/parse error: {exc.__class__.__name__}"
                logger.warning("OGD page offset=%s attempt=%s failed: %s", offset, attempt, exc)
                if attempt < settings.sync_max_retries:
                    time.sleep(min(30, 2 ** attempt))
                    retries += 1
                    continue
                raise ProviderError(last_error, retry_count=retries) from exc
        raise ProviderError(last_error, retry_count=retries)

    def fetch(self) -> FetchResult:
        settings = self.settings
        records: list[RawPriceRecord] = []
        rejected: list[dict[str, Any]] = []
        pages = 0
        retries = 0
        offset = 0
        total = 0
        metadata: dict[str, Any] = {}
        seen_keys: set[tuple] = set()
        rejected_total = 0
        deduplicated = 0

        while pages < settings.ogd_sync_max_pages:
            payload, page_retries = self._request_page(offset, settings.ogd_page_size)
            retries += page_retries
            pages += 1
            batch = payload.get("records") or []
            if not metadata:
                metadata = {
                    k: payload.get(k)
                    for k in ("title", "updated_date", "updated", "source", "org", "total")
                }
                metadata["resource_id"] = settings.ogd_resource_id
                metadata["dataset_url"] = (
                    "https://www.data.gov.in/catalog/"
                    "current-daily-price-various-commodities-various-markets-mandi"
                )
                total = int(payload.get("total") or 0)
            for raw in batch:
                parsed, reason = self._normalize(raw)
                if reason:
                    rejected_total += 1
                    if len(rejected) < 200:
                        rejected.append({"reason": reason, "raw": {k: raw.get(k) for k in ("state", "district", "market", "commodity", "variety", "arrival_date")}})
                    continue
                assert parsed is not None
                key = (
                    canonical_state(parsed.state),
                    normalize_name(parsed.district),
                    normalize_name(parsed.market),
                    normalize_name(parsed.commodity),
                    normalize_name(parsed.variety),
                    normalize_name(parsed.grade),
                    parsed.market_date,
                    parsed.record_type,
                )
                if key in seen_keys:
                    deduplicated += 1
                    continue
                seen_keys.add(key)
                records.append(parsed)
            if not batch:
                break
            offset += len(batch)
            if offset >= total:
                break
            time.sleep(0.25)
        else:
            raise ProviderError(
                f"OGD pagination reached the configured cap ({settings.ogd_sync_max_pages} pages) before all rows were fetched."
            )
        metadata["total_reported"] = total
        metadata["unique_records_parsed"] = len(records)
        return FetchResult(
            records=records,
            pages_fetched=pages,
            retry_count=retries,
            total_reported=total,
            metadata=metadata,
            rejected=rejected,
            rejected_total=rejected_total,
            deduplicated=deduplicated,
        )

    @staticmethod
    def _normalize(raw: dict[str, Any]) -> tuple[RawPriceRecord | None, str | None]:
        try:
            state = clean_text(raw.get("state"), 120)
            district = clean_text(raw.get("district"), 160)
            market = clean_text(raw.get("market"), 240)
            commodity = clean_text(raw.get("commodity"), 200)
            if not all((state, district, market, commodity)):
                return None, "missing required location or commodity field"
            market_date = parse_date_flexible(raw.get("arrival_date"))
            min_price = parse_price(raw.get("min_price"))
            max_price = parse_price(raw.get("max_price"))
            modal_price = parse_price(raw.get("modal_price"))
            if min_price is None or max_price is None or modal_price is None:
                return None, "missing price value"
            if min_price <= 0 or max_price <= 0 or modal_price <= 0:
                return None, "price must be positive"
            if min_price > max_price:
                return None, "min_price exceeds max_price"
            tolerance = max(max_price * Decimal("0.01"), Decimal("1"))
            if modal_price < min_price - tolerance or modal_price > max_price + tolerance:
                return None, "modal_price outside min/max range"
            return (
                RawPriceRecord(
                    state=state,
                    district=district,
                    market=market,
                    commodity=commodity,
                    variety=clean_text(raw.get("variety"), 200),
                    grade=clean_text(raw.get("grade"), 120),
                    market_date=market_date,
                    min_price=min_price,
                    max_price=max_price,
                    modal_price=modal_price,
                    price_unit="INR/quintal",
                    record_type="daily_reported",
                    raw=raw,
                ),
                None,
            )
        except (ValueError, TypeError) as exc:
            return None, str(exc)
