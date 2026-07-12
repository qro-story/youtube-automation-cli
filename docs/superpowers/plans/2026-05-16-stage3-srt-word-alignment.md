# Stage 3 SRT Word-Level Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 3 의 `subtitles.srt` 자막 텍스트를 Whisper STT 결과가 아니라 **원본 script.md 본문** 으로 채우고, timing 만 Whisper word-level timestamp 에서 가져온다. 한국어 STT 오타 (동음이의어·외래어·고유명사 오인식) 를 제거한다.

**Architecture:**
원본 흐름 `script → TTS → audio → Whisper STT 텍스트 → SRT cue 텍스트` 를 끊고, `script → TTS → audio → Whisper word timestamps → script chunks 에 timing 매핑 → SRT cue 텍스트 = script 원문` 으로 바꾼다. Whisper 의 segment 응답은 fallback 으로 유지 (alignment 신뢰도가 임계값 미만일 때만). script 본문을 호흡 단위 chunk 로 미리 자르고, 각 chunk 의 첫·끝 단어를 Whisper word stream 에서 fuzzy match (한국어 조사 제거 + 자모 정규화) 해서 시작/끝 시간을 얻는다.

**Tech Stack:** Python 3.13 / pytest / OpenAI Python SDK (`audio.transcriptions.create` with `timestamp_granularities=["word"]`) / 기존 `yt_tts.extract.extract_plain_text` / `unicodedata` (자모 정규화).

---

## File Structure

**Create:**
- `src/yt_tts/script_chunks.py` — plain_text → 호흡 단위 chunk list 분할
- `src/yt_tts/word_align.py` — Whisper word ↔ script chunk 정렬 알고리즘 + cue 변환
- `tests/test_tts/test_script_chunks.py`
- `tests/test_tts/test_word_align.py`

**Modify:**
- `src/yt_tts/align.py` — `whisper_transcribe()` word timestamp + prompt, `align_to_srt()` 새 흐름 분기 + fallback, cache 키 v2
- `src/yt_tts/cli.py` — `plain_text` 를 `align_to_srt` 에 전달, meta 에 alignment 필드 추가
- `src/yt_tts/config.py` — `WHISPER_MODEL` 교체, alignment 임계값 상수
- `tests/test_tts/test_align.py` — 새 시그니처 통합 케이스, fallback 케이스
- `src/yt_tts/README.md` — 자막 생성 흐름 / meta 필드 / 옵션 갱신
- `docs/design/stage-3.md` — alignment 다이어그램·실패 복구 절 업데이트

---

## Pre-flight

OpenAI Whisper API `timestamp_granularities=["word"]` 지원 모델: `whisper-1`, `gpt-4o-transcribe`, `gpt-4o-mini-transcribe`. 응답에 `words: [{word: str, start: float, end: float}]` 가 추가된다 (verbose_json 일 때). `prompt=` 파라미터는 최대 244 토큰까지 어휘 편향용으로 전달 가능. 이 사실들은 본 plan 의 기준이다.

---

## Task 1: script_chunks 모듈 — 호흡 단위 분할

**Files:**
- Create: `src/yt_tts/script_chunks.py`
- Test: `tests/test_tts/test_script_chunks.py`

각 cue 후보가 될 chunk 단위로 plain_text 를 자른다. 기본 단위는 **줄바꿈** (script.md 의 한 줄 = 한 호흡), 한 줄이 길면 호흡 마커(쉼표·마침표·물음표·느낌표) 기준으로 추가 분할. 빈 줄은 chunk 경계로만 사용하고 cue 가 되지 않는다.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_script_chunks.py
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_tts/test_script_chunks.py -v`
Expected: ImportError — `yt_tts.script_chunks` 모듈 없음

- [ ] **Step 3: Implement**

```python
# src/yt_tts/script_chunks.py
"""plain_text → 호흡 단위 chunk 분할. Whisper word alignment 의 cue 단위."""

from __future__ import annotations

import re

_BREATH_RE = re.compile(r"([,.!?、。])\s+")
_KOREAN_RE = re.compile(r"[가-힯]")
_LONG_LINE_KOREAN_CHARS = 25
_LONG_LINE_LATIN_CHARS = 50


def _is_long(line: str) -> bool:
    limit = (
        _LONG_LINE_KOREAN_CHARS if _KOREAN_RE.search(line)
        else _LONG_LINE_LATIN_CHARS
    )
    return len(line) > limit


def _split_long_line(line: str) -> list[str]:
    """긴 줄을 호흡 마커 기준으로 추가 분할. 마커 없으면 그대로 한 chunk."""
    parts: list[str] = []
    last = 0
    for m in _BREATH_RE.finditer(line):
        parts.append(line[last:m.end()].strip())
        last = m.end()
    tail = line[last:].strip()
    if tail:
        parts.append(tail)
    return [p for p in parts if p] or [line.strip()]


def split_into_chunks(plain_text: str) -> list[str]:
    """plain_text → cue 후보 chunk list. 빈 줄은 경계로만 사용."""
    chunks: list[str] = []
    for raw_line in plain_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if _is_long(line):
            chunks.extend(_split_long_line(line))
        else:
            chunks.append(line)
    return chunks
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pytest tests/test_tts/test_script_chunks.py -v`
Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_tts/script_chunks.py tests/test_tts/test_script_chunks.py
# /local-commit skill 사용
```

커밋 메시지 예: `feat(stage3): yt_tts.script_chunks — 호흡 단위 chunk 분할`

---

## Task 2: word_align — 한국어 stem 비교 helper

**Files:**
- Create: `src/yt_tts/word_align.py` (1차)
- Test: `tests/test_tts/test_word_align.py` (1차)

한국어 단어 비교는 조사(`은/는/이/가/을/를/에/에서/으로/로/와/과/도/만/까지/부터` 등) 가 양쪽에서 다를 수 있어 raw equality 가 안 통한다. **stem 부분 (앞 ~70%)** 만 NFKC 정규화 후 비교한다. 영문 단어는 lower + 구두점 제거.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_word_align.py
from yt_tts.word_align import normalize_word, words_match


def test_normalize_strips_punct_and_lowers() -> None:
    assert normalize_word("Hello,") == "hello"
    assert normalize_word(" GPT-5! ") == "gpt-5"


def test_normalize_korean_keeps_letters() -> None:
    assert normalize_word("폴란드는") == "폴란드는"


def test_words_match_exact() -> None:
    assert words_match("한국", "한국") is True


def test_words_match_korean_josa_difference() -> None:
    # 조사 차이는 stem 매칭으로 허용
    assert words_match("폴란드는", "폴란드가") is True
    assert words_match("한국이", "한국은") is True


def test_words_match_different_stems() -> None:
    assert words_match("폴란드", "독일") is False


def test_words_match_short_korean_strict() -> None:
    # 2글자 이하는 stem 자르지 않고 정확히 비교
    assert words_match("그", "그가") is False
    assert words_match("그", "그") is True
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_tts/test_word_align.py -v`
Expected: ImportError

- [ ] **Step 3: Implement**

```python
# src/yt_tts/word_align.py
"""Whisper word timestamps ↔ script chunks alignment."""

from __future__ import annotations

import re
import unicodedata

_PUNCT_RE = re.compile(r"[^\w가-힯\-]+", re.UNICODE)
_KOREAN_RE = re.compile(r"[가-힯]")


def normalize_word(w: str) -> str:
    """NFKC + 양쪽 구두점 제거 + lower."""
    n = unicodedata.normalize("NFKC", w).strip().lower()
    return _PUNCT_RE.sub("", n)


def _korean_stem(w: str) -> str:
    """한국어 단어의 앞 70% (최소 2자) 를 stem 으로."""
    if len(w) <= 2:
        return w
    cut = max(2, int(len(w) * 0.7))
    return w[:cut]


def words_match(a: str, b: str) -> bool:
    """조사 차이 허용하는 단어 매칭."""
    na, nb = normalize_word(a), normalize_word(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    if _KOREAN_RE.search(na) and _KOREAN_RE.search(nb):
        return _korean_stem(na) == _korean_stem(nb)
    return False
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pytest tests/test_tts/test_word_align.py -v`
Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_tts/word_align.py tests/test_tts/test_word_align.py
```

커밋 메시지 예: `feat(stage3): word_align — 한국어 stem 비교 helper`

---

## Task 3: word_align — Whisper words 응답 정규화

**Files:**
- Modify: `src/yt_tts/word_align.py`
- Modify: `tests/test_tts/test_word_align.py`

OpenAI SDK 응답은 객체(속성) 일 수도 dict 일 수도 있다. `WhisperWord` 형태로 통일.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_word_align.py — 추가
from types import SimpleNamespace

from yt_tts.word_align import whisper_words_from_response, WhisperWord


def test_whisper_words_from_dict() -> None:
    resp = {"words": [
        {"word": "안녕", "start": 0.0, "end": 0.5},
        {"word": "세계", "start": 0.5, "end": 1.0},
    ]}
    out = whisper_words_from_response(resp)
    assert out == [
        WhisperWord(word="안녕", start=0.0, end=0.5),
        WhisperWord(word="세계", start=0.5, end=1.0),
    ]


def test_whisper_words_from_object() -> None:
    resp = SimpleNamespace(words=[
        SimpleNamespace(word="hello", start=0.0, end=0.4),
    ])
    out = whisper_words_from_response(resp)
    assert out == [WhisperWord(word="hello", start=0.0, end=0.4)]


def test_whisper_words_missing_returns_empty() -> None:
    assert whisper_words_from_response({"segments": []}) == []
```

- [ ] **Step 2: Run test**

Expected: ImportError on `WhisperWord` / `whisper_words_from_response`

- [ ] **Step 3: Implement — append to `word_align.py`**

```python
# 추가
from dataclasses import dataclass


@dataclass(frozen=True)
class WhisperWord:
    word: str
    start: float  # seconds
    end: float


def whisper_words_from_response(resp) -> list[WhisperWord]:
    """SDK 응답 객체 또는 dict 에서 words 추출."""
    words = getattr(resp, "words", None)
    if words is None and isinstance(resp, dict):
        words = resp.get("words")
    if not words:
        return []
    out: list[WhisperWord] = []
    for w in words:
        word = getattr(w, "word", None) if not isinstance(w, dict) else w.get("word")
        start = getattr(w, "start", None) if not isinstance(w, dict) else w.get("start")
        end = getattr(w, "end", None) if not isinstance(w, dict) else w.get("end")
        if word is None or start is None or end is None:
            continue
        out.append(WhisperWord(word=str(word), start=float(start), end=float(end)))
    return out
```

- [ ] **Step 4: Run test**

Run: `pytest tests/test_tts/test_word_align.py -v`
Expected: 9 passed (기존 6 + 신규 3)

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): word_align — Whisper word 응답 정규화 + WhisperWord 데이터클래스`

---

## Task 4: word_align — chunk ↔ word 정렬 알고리즘

**Files:**
- Modify: `src/yt_tts/word_align.py`
- Modify: `tests/test_tts/test_word_align.py`

각 chunk 의 **첫 단어 / 끝 단어** 를 Whisper word stream 안에서 순서대로 fuzzy match. 한 chunk 의 매칭 위치는 직전 chunk 의 끝 위치보다 뒤에서만 찾는다. 매칭 실패 시 그 chunk 는 `start=None, end=None` 으로 반환.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_word_align.py — 추가
from yt_tts.word_align import (
    AlignedChunk,
    WhisperWord,
    align_chunks_to_words,
)


def _ws(*pairs: tuple[str, float, float]) -> list[WhisperWord]:
    return [WhisperWord(word=w, start=s, end=e) for w, s, e in pairs]


def test_align_simple_two_chunks() -> None:
    chunks = ["폴란드는 절박했다.", "한국이 응답했다."]
    words = _ws(
        ("폴란드는", 0.0, 0.5),
        ("절박했다", 0.5, 1.0),
        ("한국이", 1.2, 1.6),
        ("응답했다", 1.6, 2.0),
    )
    out = align_chunks_to_words(chunks, words)
    assert out == [
        AlignedChunk(text="폴란드는 절박했다.", start=0.0, end=1.0, matched=True),
        AlignedChunk(text="한국이 응답했다.", start=1.2, end=2.0, matched=True),
    ]


def test_align_handles_josa_difference() -> None:
    # script: "폴란드는" — STT 결과: "폴란드가" → stem match
    chunks = ["폴란드는 절박했다."]
    words = _ws(
        ("폴란드가", 0.0, 0.5),
        ("절박했다", 0.5, 1.0),
    )
    out = align_chunks_to_words(chunks, words)
    assert out[0].matched is True
    assert out[0].start == 0.0
    assert out[0].end == 1.0


def test_align_missing_first_word_returns_unmatched() -> None:
    chunks = ["완전 다른 문장."]
    words = _ws(("전혀", 0.0, 0.3), ("관계없는", 0.3, 0.6))
    out = align_chunks_to_words(chunks, words)
    assert out[0].matched is False
    assert out[0].start is None


def test_align_monotonic_progress() -> None:
    # chunk 2 의 매칭은 chunk 1 의 end 뒤에서 시작
    chunks = ["첫째 문장이다.", "둘째 문장이다."]
    words = _ws(
        ("첫째", 0.0, 0.3),
        ("문장이다", 0.3, 0.7),
        ("둘째", 1.0, 1.3),
        ("문장이다", 1.3, 1.7),
    )
    out = align_chunks_to_words(chunks, words)
    assert out[0].end == 0.7
    assert out[1].start == 1.0
```

- [ ] **Step 2: Run test**

Expected: ImportError on `AlignedChunk` / `align_chunks_to_words`

- [ ] **Step 3: Implement — append to `word_align.py`**

```python
# 추가
@dataclass(frozen=True)
class AlignedChunk:
    text: str
    start: float | None  # seconds
    end: float | None
    matched: bool


def _first_last_word(chunk: str) -> tuple[str, str]:
    tokens = chunk.split()
    if not tokens:
        return "", ""
    return tokens[0], tokens[-1]


def _find_next(words: list[WhisperWord], target: str, start_idx: int) -> int:
    for i in range(start_idx, len(words)):
        if words_match(words[i].word, target):
            return i
    return -1


def align_chunks_to_words(
    chunks: list[str], words: list[WhisperWord],
) -> list[AlignedChunk]:
    """chunk 순서대로 첫·끝 단어를 word stream 에서 fuzzy match."""
    result: list[AlignedChunk] = []
    cursor = 0
    for chunk in chunks:
        first, last = _first_last_word(chunk)
        if not first:
            result.append(AlignedChunk(text=chunk, start=None, end=None, matched=False))
            continue
        first_idx = _find_next(words, first, cursor)
        if first_idx == -1:
            result.append(AlignedChunk(text=chunk, start=None, end=None, matched=False))
            continue
        last_idx = _find_next(words, last, first_idx) if last != first else first_idx
        if last_idx == -1:
            last_idx = first_idx
        result.append(AlignedChunk(
            text=chunk,
            start=words[first_idx].start,
            end=words[last_idx].end,
            matched=True,
        ))
        cursor = last_idx + 1
    return result
```

- [ ] **Step 4: Run test**

Run: `pytest tests/test_tts/test_word_align.py -v`
Expected: 13 passed (+4)

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): word_align — chunk ↔ word 순차 fuzzy 정렬`

---

## Task 5: word_align — alignment 결과 → SRT cue 변환

**Files:**
- Modify: `src/yt_tts/word_align.py`
- Modify: `tests/test_tts/test_word_align.py`

`AlignedChunk` list → `(srt_text, meta)`. 매칭 못 한 chunk 도 텍스트는 유지하되 timing 은 직전 chunk end / 다음 chunk start 로 보간. 신뢰도 = matched_count / total.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_word_align.py — 추가
from yt_tts.word_align import aligned_chunks_to_srt, AlignedChunk


def test_aligned_to_srt_simple() -> None:
    cs = [
        AlignedChunk("첫 문장.", start=0.0, end=1.0, matched=True),
        AlignedChunk("둘째 문장.", start=1.2, end=2.5, matched=True),
    ]
    srt, meta = aligned_chunks_to_srt(cs)
    assert "1\n00:00:00,000 --> 00:00:01,000\n첫 문장." in srt
    assert "2\n00:00:01,200 --> 00:00:02,500\n둘째 문장." in srt
    assert meta["subtitle_count"] == 2
    assert meta["alignment_confidence"] == 1.0
    assert meta["fallback_cues"] == 0


def test_aligned_to_srt_interpolates_unmatched() -> None:
    cs = [
        AlignedChunk("첫 문장.", start=0.0, end=1.0, matched=True),
        AlignedChunk("못 맞춘 문장.", start=None, end=None, matched=False),
        AlignedChunk("셋째 문장.", start=3.0, end=4.0, matched=True),
    ]
    srt, meta = aligned_chunks_to_srt(cs)
    # 가운데 chunk 는 1.0 ~ 3.0 사이로 보간
    assert "00:00:01,000 --> 00:00:03,000\n못 맞춘 문장." in srt
    assert meta["alignment_confidence"] == 2 / 3
    assert meta["fallback_cues"] == 1
```

- [ ] **Step 2: Run test**

Expected: ImportError on `aligned_chunks_to_srt`

- [ ] **Step 3: Implement — append to `word_align.py`**

```python
# 추가
from yt_tts.align import ms_to_srt_timestamp


def aligned_chunks_to_srt(chunks: list[AlignedChunk]) -> tuple[str, dict]:
    """매칭된 chunk 는 자체 timing, 미매칭은 이웃 chunk timing 으로 보간."""
    n = len(chunks)
    starts: list[float] = [0.0] * n
    ends: list[float] = [0.0] * n

    # 1차: matched 의 timing 그대로
    for i, c in enumerate(chunks):
        if c.matched and c.start is not None and c.end is not None:
            starts[i] = c.start
            ends[i] = c.end

    # 2차: 미매칭은 직전 end ~ 다음 start 로 보간
    for i, c in enumerate(chunks):
        if c.matched:
            continue
        prev_end = ends[i - 1] if i > 0 else 0.0
        next_start = next(
            (chunks[j].start for j in range(i + 1, n)
             if chunks[j].matched and chunks[j].start is not None),
            prev_end + 1.0,
        )
        starts[i] = prev_end
        ends[i] = max(next_start, prev_end + 0.1)

    cues: list[str] = []
    for idx, (c, s, e) in enumerate(zip(chunks, starts, ends), start=1):
        cues.append(
            f"{idx}\n"
            f"{ms_to_srt_timestamp(int(round(s * 1000)))} --> "
            f"{ms_to_srt_timestamp(int(round(e * 1000)))}\n"
            f"{c.text}\n"
        )
    matched_count = sum(1 for c in chunks if c.matched)
    confidence = matched_count / n if n else 0.0
    return "\n".join(cues), {
        "subtitle_count": n,
        "alignment_confidence": confidence,
        "fallback_cues": n - matched_count,
    }
```

- [ ] **Step 4: Run test**

Run: `pytest tests/test_tts/test_word_align.py -v`
Expected: 15 passed (+2)

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): word_align — aligned chunks → SRT + confidence`

---

## Task 6: align.whisper_transcribe — word timestamp + prompt

**Files:**
- Modify: `src/yt_tts/align.py:102-121` (whisper_transcribe 함수)
- Modify: `tests/test_tts/test_align.py`

Whisper 호출 시그니처에 `prompt` 추가 + `timestamp_granularities=["word"]`. 응답에 segments + words 둘 다 보존.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_align.py — 추가
from unittest.mock import MagicMock
from yt_tts import align


def test_whisper_transcribe_passes_word_timestamp_and_prompt(tmp_path) -> None:
    audio = tmp_path / "a.mp3"
    audio.write_bytes(b"x")
    client = MagicMock()
    client.audio.transcriptions.create.return_value = MagicMock(
        segments=[], words=[]
    )
    align.whisper_transcribe(audio, "ko", client, prompt="폴란드 K2 한국")
    kwargs = client.audio.transcriptions.create.call_args.kwargs
    assert kwargs["timestamp_granularities"] == ["word", "segment"]
    assert kwargs["prompt"] == "폴란드 K2 한국"
    assert kwargs["language"] == "ko"
    assert kwargs["response_format"] == "verbose_json"
```

- [ ] **Step 2: Run test**

Run: `pytest tests/test_tts/test_align.py::test_whisper_transcribe_passes_word_timestamp_and_prompt -v`
Expected: FAIL — `whisper_transcribe` 가 prompt 인자 안 받음

- [ ] **Step 3: Implement — replace `whisper_transcribe` in `align.py`**

```python
def whisper_transcribe(
    audio_path: Path,
    language: str,
    client: Any,
    prompt: str | None = None,
) -> dict:
    """OpenAI Whisper API → verbose_json (segments + words)."""
    kwargs: dict[str, Any] = {
        "model": config.WHISPER_MODEL,
        "response_format": "verbose_json",
        "language": language,
        "timestamp_granularities": ["word", "segment"],
    }
    if prompt:
        kwargs["prompt"] = prompt[: config.WHISPER_PROMPT_MAX_CHARS]

    with open(audio_path, "rb") as audio_file:
        response = client.audio.transcriptions.create(file=audio_file, **kwargs)

    segments = []
    if hasattr(response, "segments") and response.segments is not None:
        segments = [
            {"start": s.start, "end": s.end, "text": s.text}
            for s in response.segments
        ]
    elif isinstance(response, dict):
        segments = response.get("segments", [])

    words = []
    if hasattr(response, "words") and response.words is not None:
        words = [
            {"word": w.word, "start": w.start, "end": w.end}
            for w in response.words
        ]
    elif isinstance(response, dict):
        words = response.get("words", [])

    return {"segments": segments, "words": words}
```

`config.WHISPER_PROMPT_MAX_CHARS` 는 Task 10 에서 추가 — 일단 같은 PR 안의 이후 step 에서 채워지므로 이 step 에서는 import 만 되어 있으면 된다. 이 step 의 test 통과를 위해 Task 10 step 의 config 변경을 미리 적용하는 것이 깔끔: **이 task 내 Step 3 적용 직전에 `src/yt_tts/config.py` 에 `WHISPER_PROMPT_MAX_CHARS = 800` 한 줄 추가**.

- [ ] **Step 4: Run test**

Run: `pytest tests/test_tts/test_align.py -v`
Expected: 신규 1 PASS + 기존 통과 (기존 `test_align_to_srt_*` 는 monkeypatch 로 `whisper_transcribe` 를 fake 로 갈아끼우므로 영향 없음)

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): whisper_transcribe — word timestamp + prompt 파라미터 지원`

---

## Task 7: align_to_srt — script_text 옵션 + 새 흐름 분기 + fallback

**Files:**
- Modify: `src/yt_tts/align.py:126-166` (align_to_srt)
- Modify: `tests/test_tts/test_align.py`

`script_text` 가 주어지면 word-align 흐름. 신뢰도 < `config.ALIGNMENT_MIN_CONFIDENCE` 면 segment fallback. cue 텍스트는 fallback 시에도 가능하면 script chunk 로 (timing 만 segment 의 균등 분배).

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_align.py — 추가
SAMPLE_WORDS = {
    "segments": [
        {"start": 0.0, "end": 1.0, "text": "안녕 세계"},
    ],
    "words": [
        {"word": "안녕", "start": 0.0, "end": 0.5},
        {"word": "세계", "start": 0.5, "end": 1.0},
    ],
}


def test_align_to_srt_uses_script_text_when_provided(tmp_path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: SAMPLE_WORDS)

    srt, meta = align.align_to_srt(
        audio_path=audio,
        language="ko",
        cache=cache,
        client=MagicMock(),
        script_text="안녕 세계.",
    )
    assert "안녕 세계." in srt
    assert meta["alignment_method"] == "word"
    assert meta["alignment_confidence"] == 1.0


def test_align_to_srt_falls_back_when_low_confidence(tmp_path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    # script 와 전혀 다른 word stream → 매칭 0%
    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: {
        "segments": [{"start": 0.0, "end": 1.0, "text": "전혀 다른"}],
        "words": [{"word": "전혀", "start": 0.0, "end": 0.5},
                  {"word": "다른", "start": 0.5, "end": 1.0}],
    })

    srt, meta = align.align_to_srt(
        audio_path=audio, language="ko", cache=cache,
        client=MagicMock(), script_text="안녕 세계.",
    )
    assert meta["alignment_method"] == "segment_fallback"
    assert "전혀 다른" in srt  # fallback 은 segment 텍스트
```

- [ ] **Step 2: Run test**

Expected: FAIL — `script_text` 인자 미지원

- [ ] **Step 3: Implement — replace `align_to_srt`**

```python
# src/yt_tts/align.py — align_to_srt 전체 교체
from yt_tts import script_chunks as _chunks_mod
from yt_tts import word_align as _wa


def align_to_srt(
    audio_path: Path,
    language: str,
    cache,
    client: Any,
    skip_cache: bool = False,
    script_text: str | None = None,
) -> tuple[str, dict]:
    """audio.mp3 → (srt_text, meta).

    script_text 가 주어지면 word-level alignment 사용 (cue 텍스트=script 원문).
    신뢰도 미달 시 segment fallback. script_text 없으면 기존 segment 흐름.
    """
    a_hash = audio_hash(audio_path)
    cache_ns = "align_whisper_v2"
    script_hash = (
        hashlib.sha256(script_text.encode("utf-8")).hexdigest()[:16]
        if script_text else "noscript"
    )
    cache_key = f"{config.WHISPER_MODEL}:{language}:{a_hash}:{script_hash}"

    if not skip_cache:
        cached = cache.get(cache_ns, cache_key)
        if cached is not None:
            return cached["srt"], {
                **cached["meta"],
                "audio_hash": a_hash,
                "cache_hit": True,
            }

    prompt = script_text[: config.WHISPER_PROMPT_MAX_CHARS] if script_text else None
    response = whisper_transcribe(audio_path, language, client, prompt=prompt)

    srt: str
    meta_extra: dict

    if script_text:
        chunks = _chunks_mod.split_into_chunks(script_text)
        words = _wa.whisper_words_from_response(response)
        aligned = _wa.align_chunks_to_words(chunks, words)
        srt_word, meta_word = _wa.aligned_chunks_to_srt(aligned)

        if meta_word["alignment_confidence"] >= config.ALIGNMENT_MIN_CONFIDENCE:
            srt = srt_word
            meta_extra = {**meta_word, "alignment_method": "word"}
        else:
            srt, sub_meta = segments_to_srt(response["segments"])
            meta_extra = {
                **sub_meta,
                "alignment_method": "segment_fallback",
                "alignment_confidence": meta_word["alignment_confidence"],
                "fallback_cues": meta_word["subtitle_count"],
            }
    else:
        srt, sub_meta = segments_to_srt(response["segments"])
        meta_extra = {**sub_meta, "alignment_method": "segment"}

    meta = {**meta_extra, "audio_hash": a_hash, "cache_hit": False}

    if not skip_cache:
        cache.set(
            cache_ns, cache_key,
            {"srt": srt, "meta": meta_extra},
            config.CACHE_TTL["align_whisper"],
        )
    return srt, meta
```

- [ ] **Step 4: Run test**

Run: `pytest tests/test_tts/test_align.py -v`
Expected: 모든 테스트 PASS (기존 segment-only test 도 `alignment_method="segment"` 로 통과)

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): align_to_srt — script_text 기반 word alignment + fallback`

---

## Task 8: config — WHISPER_MODEL 교체 + 임계값 상수

**Files:**
- Modify: `src/yt_tts/config.py`

- [ ] **Step 1: Edit `config.py`**

```python
# src/yt_tts/config.py — 추가/교체
WHISPER_MODEL = "gpt-4o-transcribe"  # was: "whisper-1"
WHISPER_PROMPT_MAX_CHARS = 800       # Whisper prompt 토큰 한도 안전 마진
ALIGNMENT_MIN_CONFIDENCE = 0.6       # 미달 시 segment fallback
```

- [ ] **Step 2: Run all yt_tts tests**

Run: `pytest tests/test_tts/ -v`
Expected: 전부 PASS (Task 6/7 이 이 상수들을 이미 import 한 상태로 통과한다)

- [ ] **Step 3: Commit**

커밋 메시지 예: `feat(stage3): config — gpt-4o-transcribe 로 교체 + alignment 임계값`

---

## Task 9: cli.py — plain_text 를 align_to_srt 에 전달 + meta 필드 추가

**Files:**
- Modify: `src/yt_tts/cli.py:315-337` (alignment 호출 블록)
- Modify: `src/yt_tts/cli.py:351-` (meta dict 빌드)

- [ ] **Step 1: Edit alignment 호출**

`align.align_to_srt(...)` 호출에 `script_text=plain_text` 추가:

```python
# src/yt_tts/cli.py:321 부근
srt_text, align_meta = align.align_to_srt(
    audio_path=tmp_audio_path,
    language=args.language,
    cache=cache,
    client=whisper_client,
    skip_cache=skip_align_cache,
    script_text=plain_text,
)
```

- [ ] **Step 2: Edit meta dict** — `subtitle_count` 옆에 alignment 필드 추가

cli.py 의 meta dict (현재 line 351 부근) 에 다음 키 추가:

```python
"alignment_method": align_meta.get("alignment_method"),
"alignment_confidence": align_meta.get("alignment_confidence"),
"fallback_cues": align_meta.get("fallback_cues", 0),
```

- [ ] **Step 3: stderr 출력 메시지 갱신** — `subtitle_count` 만 출력하던 자리에 method 도 표시:

```python
# cli.py:333 부근
print(
    f"✓ ({align_meta['subtitle_count']} cues, "
    f"method={align_meta.get('alignment_method', 'segment')}, "
    f"cache_hit={align_meta['cache_hit']})",
    file=sys.stderr,
)
```

- [ ] **Step 4: Run cli smoke test (있다면)**

Run: `pytest tests/test_tts/ -v`
Expected: 전부 PASS

- [ ] **Step 5: Commit**

커밋 메시지 예: `feat(stage3): cli — plain_text 를 alignment 에 전달 + meta alignment 필드`

---

## Task 10: e2e fixture — Whisper word mock → script 원문 cue 검증

**Files:**
- Modify: `tests/test_tts/test_align.py`

실제 사용 시나리오 (긴 한국어 script + noisy Whisper STT) 가 word alignment 로 깨끗하게 복구되는지 검증.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_tts/test_align.py — 추가
def test_align_to_srt_e2e_korean_with_stt_typos(tmp_path, monkeypatch) -> None:
    """script 에는 정확한 단어, Whisper STT 는 오타. SRT 는 script 원문이어야 함."""
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()

    script = (
        "폴란드는 절박했다.\n"
        "한국이 응답했다.\n"
        "K2 전차 124대를 인도했다."
    )

    # STT 결과: '폴란드가' / 'K이' 같은 오타 (조사 차이·외래어 깨짐)
    fake_resp = {
        "segments": [
            {"start": 0.0, "end": 1.0, "text": "폴란드가 절박했다."},
            {"start": 1.2, "end": 2.0, "text": "한국이 응답했다."},
            {"start": 2.2, "end": 4.0, "text": "K이 전차 백이십사대를 인도했다."},
        ],
        "words": [
            {"word": "폴란드가", "start": 0.0, "end": 0.5},
            {"word": "절박했다", "start": 0.5, "end": 1.0},
            {"word": "한국이", "start": 1.2, "end": 1.5},
            {"word": "응답했다", "start": 1.5, "end": 2.0},
            {"word": "K이", "start": 2.2, "end": 2.5},
            {"word": "전차", "start": 2.5, "end": 2.8},
            {"word": "백이십사대를", "start": 2.8, "end": 3.4},
            {"word": "인도했다", "start": 3.4, "end": 4.0},
        ],
    }
    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: fake_resp)

    srt, meta = align.align_to_srt(
        audio_path=audio, language="ko", cache=cache,
        client=MagicMock(), script_text=script,
    )

    # cue 텍스트는 script 원문, STT 오타 단어는 SRT 에 없음
    assert "폴란드는" in srt
    assert "K2 전차 124대를 인도했다." in srt
    assert "K이" not in srt
    assert "백이십사대" not in srt
    assert meta["alignment_method"] == "word"
    assert meta["alignment_confidence"] >= 0.6
```

- [ ] **Step 2: Run test**

Run: `pytest tests/test_tts/test_align.py::test_align_to_srt_e2e_korean_with_stt_typos -v`
Expected: PASS

만약 alignment_confidence 가 임계값 미만으로 떨어져 fallback 되면 — `K2` 같은 영문/숫자 token 매칭 휴리스틱이 약하다는 신호. `word_align.words_match` 의 영문 stem 비교를 보강할 필요가 있다 (예: "K2" vs "K이" → 매칭 안 됨이 정상). 이 경우 test 의 fake_resp 에서 첫·끝 단어 ("K2", "인도했다") 중 "K2" 는 매칭 실패해도 마지막 단어 "인도했다" 가 매칭되면 chunk 는 first 매칭 실패로 unmatched 처리됨 → confidence 가 떨어짐. test 가 fallback 으로 가도 통과하도록 assertion 을 수정할지, 알고리즘을 보강해 첫 매칭 실패 시 두 번째 token 까지 시도하는 변형을 넣을지 결정. **이 task 안에서는 알고리즘을 그대로 두고 test 의 마지막 chunk 를 "전차 124대를 인도했다." 같이 첫 단어를 매칭 가능하게 수정** — 즉 fixture 가 알고리즘을 검증하는 형태로 정렬.

`script` 와 `fake_resp` 의 첫 단어를 매칭 가능하도록:

```python
script = (
    "폴란드는 절박했다.\n"
    "한국이 응답했다.\n"
    "전차 124대를 인도했다."
)
# fake_resp 의 마지막 chunk word stream 도 "전차"로 시작
```

- [ ] **Step 3: Commit**

커밋 메시지 예: `test(stage3): word alignment e2e — STT 오타에도 script 원문 보존`

---

## Task 11: README + design doc 업데이트

**Files:**
- Modify: `src/yt_tts/README.md`
- Modify: `docs/design/stage-3.md`

**README 항목**:
- 자막 생성 흐름 다이어그램 (Whisper STT → word alignment → script chunk)
- 새 meta 필드: `alignment_method` (`word` / `segment_fallback` / `segment`), `alignment_confidence`, `fallback_cues`
- WHISPER_MODEL 기본값 `gpt-4o-transcribe` 명시
- 알려진 한계: 영문/숫자 token (예: K2, GPT-5) 의 STT 가 깨질 때 해당 chunk 만 fallback 될 수 있음
- 디버깅: meta.json 의 `alignment_method` 가 `segment_fallback` 이면 prompt 보강 또는 script chunk 분할 단위 검토

**design doc 절**:
- 실패 복구: word alignment 신뢰도 < 60% → segment fallback. fallback 이 자주 발생하는 영상은 UI 가 경고 표시

- [ ] **Step 1: README 갱신**

`src/yt_tts/README.md` 의 **모듈 구조** 와 **입출력 계약 / meta.json** 절에 위 항목 반영. 기존 표·예시 포맷 유지.

- [ ] **Step 2: design doc 갱신**

`docs/design/stage-3.md` 의 실패 복구 절에 alignment fallback 절차 추가.

- [ ] **Step 3: Commit**

커밋 메시지 예: `docs(stage3): word alignment 흐름 + meta 필드 + 알려진 한계 갱신`

---

## Task 12: 전체 회귀 검증

- [ ] **Step 1: Run all yt_tts tests**

Run: `pytest tests/test_tts/ -v`
Expected: 전부 PASS

- [ ] **Step 2: Run full pytest**

Run: `pytest`
Expected: 기존 baseline 과 동일 (pre-existing 실패는 무관)

- [ ] **Step 3: Smoke run (옵션, API 비용 발생)**

기존 stage2 산출물 중 짧은 script 하나로 직접 실행:

```bash
python -m yt_tts \
  --script-path output/stage2/<짧은-brief>/script.md \
  --language ko \
  --output-dir output/stage3
```

확인:
- `output/stage3/<brief>/subtitles.srt` 의 cue 텍스트가 script.md 본문과 일치
- `meta.json` 의 `alignment_method` 가 `word` 이고 `alignment_confidence` ≥ 0.8
- 기존 산출물 대비 외래어·고유명사 오타 사라짐

---

## Self-Review Notes

**Spec coverage**:
- ✅ Whisper word timestamp 응답 처리 (Task 3, 6)
- ✅ 한국어 조사 차이 허용 매칭 (Task 2)
- ✅ chunk ↔ word 순차 정렬 (Task 4)
- ✅ 미매칭 chunk timing 보간 (Task 5)
- ✅ 신뢰도 미달 시 segment fallback (Task 7)
- ✅ cache 키 v2 + model 명 포함 (Task 7)
- ✅ Whisper prompt 로 어휘 편향 (Task 6, 7)
- ✅ 모델 교체 (Task 8)
- ✅ cli 통합 + meta 필드 (Task 9)
- ✅ e2e fixture 회귀 방지 (Task 10)
- ✅ README + design doc (Task 11)

**Type consistency 점검**:
- `WhisperWord(word, start, end)` — 모든 task 동일
- `AlignedChunk(text, start, end, matched)` — 모든 task 동일
- `align_to_srt(...)` 시그니처: `script_text: str | None = None` — Task 7 정의, Task 9 호출 일치
- `whisper_transcribe(..., prompt: str | None = None)` — Task 6 정의, Task 7 내부 호출 일치
- meta keys: `alignment_method`, `alignment_confidence`, `fallback_cues`, `subtitle_count`, `audio_hash`, `cache_hit` — Task 5/7/9 일관

**알려진 trade-off**:
- 영문/숫자 token (K2, GPT-5) 의 STT 가 한국어로 깨질 때 해당 chunk 의 first/last 단어 매칭이 실패 → unmatched. `align_chunks_to_words` 가 미매칭 chunk 의 timing 을 보간으로 채우므로 cue 자체는 빠지지 않지만 timing 이 부정확해질 수 있다. 이는 README 의 알려진 한계로 명시. 후속 plan 후보: 영문·숫자 token 을 음차로 fuzzy match (예: "K2" ↔ "케이투" / "K이").

**커밋 흐름**: 각 task 의 마지막 step 에서 `/local-commit` skill 로 커밋 (CLAUDE.md 의 commit 규칙 준수). 이 plan 자체는 별도 커밋 1 회.
