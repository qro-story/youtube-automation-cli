"""YouTube Data API quota tracking."""

from __future__ import annotations

import sys


class QuotaExceededError(RuntimeError):
    pass


class QuotaTracker:
    def __init__(
        self,
        daily_limit: int = 10_000,
        warn_pct: float = 0.80,
        refuse_pct: float = 0.95,
    ):
        self.daily_limit = daily_limit
        self.warn_pct = warn_pct
        self.refuse_pct = refuse_pct
        self.used = 0
        self._warned = False

    @property
    def remaining(self) -> int:
        return self.daily_limit - self.used

    @property
    def used_pct(self) -> float:
        return self.used / self.daily_limit

    def charge(self, operation: str, units: int) -> None:
        self.used += units
        if not self._warned and self.used_pct >= self.warn_pct:
            self._warned = True
            print(
                f"⚠️  quota warning: {self.used}/{self.daily_limit} "
                f"({self.used_pct:.0%}) used after '{operation}'",
                file=sys.stderr,
            )

    def check_can_continue(self) -> None:
        if self.used_pct >= self.refuse_pct:
            raise QuotaExceededError(
                f"Quota at {self.used_pct:.0%} ({self.used}/{self.daily_limit}). "
                f"Refusing new operations. Wait until midnight Pacific Time."
            )
