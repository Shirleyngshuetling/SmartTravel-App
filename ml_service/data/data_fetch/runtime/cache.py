"""data.data_fetch.runtime.cache - Shared caching utilities.

Provides in-memory caching with TTL support for weather and event data.
"""

from __future__ import annotations

import time
from typing import Any, Generic, Optional, Tuple, TypeVar

T = TypeVar("T")


class TTLCache(Generic[T]):
    """Simple in-memory cache with time-to-live expiration.

    Parameters
    ----------
    ttl_seconds : int
        Time-to-live in seconds.  Entries older than this are evicted.
    """

    def __init__(self, ttl_seconds: int = 3600):
        self._cache: dict[tuple, Tuple[T, float]] = {}
        self._ttl = ttl_seconds

    def get(self, key: tuple) -> Optional[T]:
        """Return cached value if not expired, else None."""
        if key in self._cache:
            value, timestamp = self._cache[key]
            if time.time() - timestamp < self._ttl:
                return value
            del self._cache[key]
        return None

    def put(self, key: tuple, value: T) -> None:
        """Store a value with the current timestamp."""
        self._cache[key] = (value, time.time())

    def clear(self) -> None:
        """Evict all cached entries."""
        self._cache.clear()

    @property
    def size(self) -> int:
        """Number of cached entries (may include expired)."""
        return len(self._cache)


# Shared cache for Open-Meteo monthly averages
# Key: (city_lower, month) -> (weather, temp)
openmeteo_cache: TTLCache[Tuple[Optional[str], Optional[float]]] = TTLCache(ttl_seconds=86400)
