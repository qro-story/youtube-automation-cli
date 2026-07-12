import json
import time
from datetime import timedelta

import pytest

from yt_scraper.cache import Cache


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


def test_set_and_get(cache):
    cache.set("ns", "k1", {"foo": "bar"}, ttl=timedelta(seconds=10))
    assert cache.get("ns", "k1") == {"foo": "bar"}


def test_get_returns_none_when_missing(cache):
    assert cache.get("ns", "nonexistent") is None


def test_namespace_isolation(cache):
    cache.set("ns_a", "k", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns_b", "k", {"v": 2}, ttl=timedelta(seconds=10))
    assert cache.get("ns_a", "k") == {"v": 1}
    assert cache.get("ns_b", "k") == {"v": 2}


def test_get_returns_none_when_expired(cache):
    cache.set("ns", "k", {"v": 1}, ttl=timedelta(milliseconds=50))
    time.sleep(0.1)
    assert cache.get("ns", "k") is None


def test_set_overwrites_existing(cache):
    cache.set("ns", "k", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns", "k", {"v": 2}, ttl=timedelta(seconds=10))
    assert cache.get("ns", "k") == {"v": 2}


def test_purge_expired(cache):
    cache.set("ns", "fresh", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns", "stale", {"v": 2}, ttl=timedelta(milliseconds=50))
    time.sleep(0.1)
    deleted = cache.purge_expired()
    assert deleted == 1
    assert cache.get("ns", "fresh") == {"v": 1}
    assert cache.get("ns", "stale") is None
