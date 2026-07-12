from yt_tts.script_chunks import split_into_chunks


def test_split_on_newlines() -> None:
    text = "첫 번째 줄입니다.\n두 번째 줄입니다.\n세 번째 줄입니다."
    chunks = split_into_chunks(text)
    assert chunks == [
        "첫 번째 줄입니다.",
        "두 번째 줄입니다.",
        "세 번째 줄입니다.",
    ]


def test_blank_lines_dropped() -> None:
    text = "첫 번째 줄.\n\n두 번째 줄."
    assert split_into_chunks(text) == ["첫 번째 줄.", "두 번째 줄."]


def test_long_line_split_on_breath() -> None:
    # 한국어 25자 이상이면 호흡 마커로 추가 분할
    text = "그가 말했습니다, 한국은 약속을 지킨 유일한 나라였습니다."
    chunks = split_into_chunks(text)
    assert chunks == [
        "그가 말했습니다,",
        "한국은 약속을 지킨 유일한 나라였습니다.",
    ]


def test_short_line_not_split() -> None:
    text = "짧은 줄."
    assert split_into_chunks(text) == ["짧은 줄."]


def test_strips_inline_whitespace() -> None:
    text = "  첫 줄  \n  둘째 줄  "
    assert split_into_chunks(text) == ["첫 줄", "둘째 줄"]
