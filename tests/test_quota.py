import pytest

from yt_scraper.api.quota import QuotaExceededError, QuotaTracker


def test_initial_state():
    tracker = QuotaTracker(daily_limit=10_000)
    assert tracker.used == 0
    assert tracker.remaining == 10_000


def test_charge_accumulates():
    tracker = QuotaTracker(daily_limit=10_000)
    tracker.charge("search.list", 100)
    tracker.charge("videos.list", 1)
    assert tracker.used == 101
    assert tracker.remaining == 9_899


def test_warns_at_80_percent(capsys):
    tracker = QuotaTracker(daily_limit=100, warn_pct=0.80, refuse_pct=0.95)
    tracker.charge("op", 80)
    captured = capsys.readouterr()
    assert "warning" in captured.err.lower() or "80" in captured.err


def test_refuses_at_95_percent():
    tracker = QuotaTracker(daily_limit=100, warn_pct=0.80, refuse_pct=0.95)
    tracker.charge("op", 94)
    # 94/100 = 94% < 95%, should not raise yet
    tracker.charge("op", 1)  # 95/100 = 95%
    with pytest.raises(QuotaExceededError):
        tracker.check_can_continue()


def test_can_continue_when_below_threshold():
    tracker = QuotaTracker(daily_limit=100, refuse_pct=0.95)
    tracker.charge("op", 50)
    tracker.check_can_continue()  # should not raise
