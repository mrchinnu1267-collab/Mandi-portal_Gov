import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.core.config import get_settings


class InMemoryRateLimiter:
    """Small single-process limiter for auth abuse protection.

    For multi-instance production deployments replace the backing store with Redis
    or the hosting provider's edge rate limiter.
    """

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._hits[key]
            while bucket and now - bucket[0] > window_seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                retry = max(1, int(window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=429,
                    detail="Too many attempts. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry)},
                )
            bucket.append(now)
            if len(self._hits) > 10_000:
                stale = [k for k, v in self._hits.items() if not v or now - v[-1] > window_seconds * 5]
                for stale_key in stale:
                    self._hits.pop(stale_key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = InMemoryRateLimiter()


def rate_limit_auth(request: Request) -> None:
    settings = get_settings()
    client = request.client.host if request.client else "unknown"
    key = f"{client}:{request.url.path}"
    limiter.check(key, settings.auth_rate_limit_per_minute, 60)

