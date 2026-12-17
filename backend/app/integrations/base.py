from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any


class ProviderError(RuntimeError):
    def __init__(self, message: str, *, retry_count: int = 0, details: dict | None = None):
        super().__init__(message)
        self.retry_count = retry_count
        self.details = details or {}


@dataclass
class RawPriceRecord:
    """Normalized shape of a price row before master-data resolution."""

    state: str
    district: str
    market: str
    commodity: str
    variety: str
    grade: str
    market_date: date
    min_price: Decimal | None
    max_price: Decimal | None
    modal_price: Decimal | None
    price_unit: str = "INR/quintal"
    record_type: str = "daily_reported"
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class FetchResult:
    records: list[RawPriceRecord]
    pages_fetched: int = 0
    retry_count: int = 0
    total_reported: int = 0
    metadata: dict[str, Any] = field(default_factory=dict)
    rejected: list[dict[str, Any]] = field(default_factory=list)
    rejected_total: int = 0
    deduplicated: int = 0


class MarketDataProvider(ABC):
    """Independent provider contract so new official sources can be added.

    Implementations must never invent endpoints or prices. Network failures are
    raised as ProviderError and persisted by the synchronization service.
    """

    code: str
    name: str

    @abstractmethod
    def fetch(self) -> FetchResult:
        raise NotImplementedError
