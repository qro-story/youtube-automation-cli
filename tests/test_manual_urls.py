import pytest

from yt_scraper.pipeline.manual import (
    collect_manual_video_ids,
    extract_youtube_video_id,
)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("0xAH1onGyi8", "0xAH1onGyi8"),
        ("https://www.youtube.com/watch?v=0xAH1onGyi8", "0xAH1onGyi8"),
        ("https://youtu.be/0xAH1onGyi8?si=abc", "0xAH1onGyi8"),
        ("https://www.youtube.com/shorts/0xAH1onGyi8", "0xAH1onGyi8"),
        ("https://www.youtube.com/embed/0xAH1onGyi8", "0xAH1onGyi8"),
        ("https://www.youtube.com/live/0xAH1onGyi8", "0xAH1onGyi8"),
    ],
)
def test_extract_youtube_video_id(value, expected):
    assert extract_youtube_video_id(value) == expected


def test_collect_manual_video_ids_dedupes_while_preserving_source():
    ids, source_by_id = collect_manual_video_ids(
        [
            "https://www.youtube.com/watch?v=0xAH1onGyi8",
            "https://youtu.be/0xAH1onGyi8",
            "https://youtu.be/e60cvOZr_vY",
        ]
    )

    assert ids == ["0xAH1onGyi8", "e60cvOZr_vY"]
    assert source_by_id["0xAH1onGyi8"] == (
        "https://www.youtube.com/watch?v=0xAH1onGyi8"
    )


@pytest.mark.parametrize(
    "value",
    [
        "https://example.com/watch?v=0xAH1onGyi8",
        "https://www.youtube.com/watch?v=short",
        "",
    ],
)
def test_extract_youtube_video_id_rejects_invalid_values(value):
    with pytest.raises(ValueError):
        extract_youtube_video_id(value)
