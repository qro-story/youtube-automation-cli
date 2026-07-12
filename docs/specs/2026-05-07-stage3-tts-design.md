# Stage 3 설계: 음성 + 자막 (`yt-tts`)

**작성일**: 2026-05-07
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 3단계 — Stage 2의 script.md를 받아 audio.mp3 + subtitles.srt 생성

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [Stage 1 설계](2026-05-07-stage1-benchmarker-design.md)
- [Stage 2 설계](2026-05-07-stage2-scriptwriter-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

Stage 2가 생성한 씬 단위 마크다운 대본 (`script.md`)을 입력으로 받아, Stage 6 (편집)이 받을 수 있는 **합성 음성 (`audio.mp3`)과 자막 (`subtitles.srt`)** 을 생성한다.

후속 단계 (이 spec 범위 외):
- Stage 4: script.md → 씬 + 이미지 프롬프트 JSON (스토리보드, 병렬)
- Stage 5: 프롬프트 → 이미지/비디오 클립 생성
- Stage 6: 조립 (audio + 자막 + 클립 + 썸네일 → final.mp4) — 자동화 외 (Remotion/FFmpeg 대체)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| TTS 엔진 | **OpenAI TTS** (POC) | 한국어 자연스러움 + 가성비 ($0.015/1K chars) + voice 6종. 결과 부족 시 ElevenLabs 로 업그레이드 |
| 자막 timing | **OpenAI Whisper API forced alignment** | OpenAI TTS 가 timestamps 미제공. Whisper 가 한국어 STT 정상급 + word-level timestamps. 추가 비용 < $0.01/영상 |
| 합성 단위 | **한 번에 전체** | 한국어 8분 ~1200자 → 4096 char 제한 안 걸림. voice/톤 일관성 자동 |
| 확장 인터페이스 | **TTSEngine ABC + OpenAITTSEngine 첫 구현** | 향후 ElevenLabs/Google/Azure 추가 시 클래스만 늘림. cli `--engine` flag 분기 |
| 캐싱 분리 | **TTS 캐시 / alignment 캐시 별도** | voice 만 바꾸면 TTS 만 재실행, alignment 옵션만 바꾸면 alignment 만, script 바꾸면 둘 다 |
| 캐시 저장소 | `yt_scraper.cache.Cache` 재사용 + audio bytes 는 별도 파일 | DB blob 비효율 (~3MB/8분). DB 는 파일 경로 참조만 |
| 사람 검수 | **단순 파일 검수** (들어보고 OK/NG, NG 면 재호출) | Stage 1, 2 와 일관성. audio 는 *수정* X, *재생성* O |
| 패키지 위치 | `src/yt_tts/` | 단계별 책임 명확. 같은 src/ 아래 |
| 프롬프트 관리 | **prompts/ 디렉토리 없음** | TTS 는 LLM 이 아니라 prompt 불필요 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-tts <script_md_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<script_md_path>` | (필수) | Stage 2 script.md 경로 |
| `--output-dir <DIR>` | `output/stage3/` | 결과 저장 위치 |
| `--engine <E>` | `openai` | TTS 엔진. POC는 `openai` 만. 향후 `elevenlabs`, `google`, `azure` 추가 |
| `--voice <V>` | `nova` | OpenAI: `alloy` / `echo` / `fable` / `onyx` / `nova` / `shimmer` |
| `--model <M>` | `tts-1` | `tts-1` (저렴) 또는 `tts-1-hd` (품질) |
| `--speed <F>` | `1.0` | 0.25 ~ 4.0 |
| `--language <L>` | `ko` | Whisper alignment 언어 힌트 |
| `--no-tts-cache` | (off) | TTS 캐시만 무시 |
| `--no-align-cache` | (off) | alignment 캐시만 무시 |
| `--no-cache` | (off) | 둘 다 무시 |
| `--cache-db <PATH>` | `data/stage3_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage3/<brief_id>/
├── audio.mp3              # OpenAI TTS 출력 그대로 (mp3)
├── subtitles.srt          # Whisper alignment 결과
├── meta.json              # 엔진/voice/duration/hash 등
└── inputs/
    └── script_snapshot.md   # 디버깅 보존용 입력 복사본
```

`<brief_id>` 는 script.md 첫 줄 traceability 주석에서 추출 (없으면 `script_md_path.stem`).

### 3.3 `subtitles.srt` 형식

표준 SRT (RFC 호환):
```srt
1
00:00:00,000 --> 00:00:03,500
지금부터 5분 안에 알려드리는 정황 5가지를 들으면,

2
00:00:03,500 --> 00:00:07,200
GPT-5 출시일이 더 이상 미스터리가 아닙니다.

3
00:00:08,100 --> 00:00:12,800
OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유 —
오늘 그 5가지 정황을 정리합니다.
```

**Segment 묶기 규약**:
- Whisper API 의 `verbose_json` 응답에서 segment 단위 timestamps 추출
- 한 segment 가 한 자막 (1 cue)
- 한 자막 길이 가이드: 한국어 약 10~15 글자 (영어/숫자 포함 시 ~25-35 chars)
- 한국어 15글자 또는 35 chars 초과 시 자연 호흡(쉼표/마침표) 기준으로 `\n` 줄바꿈 1회 허용 (자막 두 줄)
- segment 사이 무음 구간은 다음 segment 시작 시각으로 흡수 (gap cue 추가 X)

### 3.4 `meta.json` schema

```json
{
  "brief_id": "ai-news-20260507-103000",
  "generated_at": "2026-05-07T13:00:00Z",
  "yt_tts_version": "0.1.0",

  "engine": "openai",
  "voice": "nova",
  "model": "tts-1",
  "speed": 1.0,

  "language": "ko",

  "target_length_s": 480,
  "actual_duration_s": 472.3,
  "length_delta_pct": -1.6,

  "script_hash": "sha256:abc...",
  "audio_hash": "sha256:def...",

  "tts_cache_hit": false,
  "alignment_cache_hit": false,

  "char_count": 1247,
  "subtitle_count": 38
}
```

### 3.5 stdout 요약

```
🎙️ Stage 3 시작 — input: output/stage2/ai-news-20260507-103000/script.md
   엔진:  openai · voice=nova · model=tts-1 · speed=1.0
   목표:  480s

🎤 TTS 합성 중... ✓ (1247자, 14s, cache_hit=False)
🎯 자막 alignment (Whisper)... ✓ (38 segments, 9s, cache_hit=False)

📋 결과 요약:
   길이:  472.3s (target 480s, -1.6%)
   글자:  1247자
   자막:  38 cues

💾 Saved: output/stage3/ai-news-20260507-103000/
   ├── audio.mp3          ← 들어보고 OK 면 Stage 6 로
   ├── subtitles.srt
   ├── meta.json
   └── inputs/script_snapshot.md
```

길이 ±15% 초과 시 stdout 마지막에 warning:
```
⚠️ length_delta_pct = -22.4% (±15% 초과). speed 또는 script.md 길이 조정 검토.
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] script.md 입력
       ↓
[2] script 유효성 + 본문 추출 (extract.py)
       헤더/주석 제외 → plain_text + scene meta
       ↓
[3] TTS 캐시 확인 (script_hash + voice + model + speed)
       --no-tts-cache → skip
       hit  → audio.mp3 재사용
       miss → 다음 단계
       ↓
[4] TTSEngine.synthesize 호출 (engines/openai.py)
       OpenAI TTS API → mp3 bytes
       → data/stage3_cache/audio/<sha256>.mp3 저장
       → 캐시 write
       ↓
[5] alignment 캐시 확인 (audio_hash + language)
       --no-align-cache → skip
       hit  → SRT 재사용
       miss → 다음 단계
       ↓
[6] Whisper alignment (align.py)
       OpenAI Whisper API verbose_json → segment 단위 SRT
       → 캐시 write
       ↓
[7] 결과 저장 + meta.json + 길이 검증 + stdout
```

### 4.2 디렉토리 구조

```
src/yt_tts/
├── __init__.py
├── cli.py                   # argparse + 오케스트레이션
├── config.py                # TTL, 기본값, version 상수
├── extract.py               # script.md → plain text + 메타 추출
├── engines/
│   ├── __init__.py
│   ├── base.py              # TTSEngine ABC
│   └── openai.py            # OpenAITTSEngine 구현
├── align.py                 # Whisper alignment + SRT segment 묶기
└── output.py                # 디렉토리 생성 + 파일 저장 + meta.json

tests/test_tts/
├── __init__.py
├── test_extract.py          # 본문 추출 + 메타
├── test_engines/
│   ├── __init__.py
│   └── test_openai.py       # OpenAI client mock
├── test_align.py            # Whisper client mock + SRT 포맷
├── test_output.py           # tmp_path 저장
├── test_cli.py              # argparse + engine dispatch
├── test_e2e.py              # 전체 파이프라인 (모든 API mock)
└── fixtures/
    ├── script_sample.md       # Stage 2 script.md sample
    ├── openai_tts_bytes.mp3   # OpenAI TTS 응답 fixture (작은 mp3)
    └── whisper_response.json  # Whisper verbose_json 응답 fixture
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 파이프라인 오케스트레이션 | 표준 입출력, 파일 쓰기 |
| `config.py` | TTL, 기본값, version 상수 | 없음 |
| `extract.py` | script.md → (plain_text, meta) | 없음 (순수) |
| `engines/base.py` | TTSEngine 인터페이스 정의 | 없음 |
| `engines/openai.py` | OpenAI TTS API 호출 → mp3 bytes | 네트워크, OPENAI_API_KEY 의존 |
| `align.py` | Whisper API 호출 → SRT + segment 메타 | 네트워크, OPENAI_API_KEY 의존, 캐시 IO |
| `output.py` | 디렉토리 생성, 파일 저장 | 디스크 IO |

**원칙**: 의존성 주입을 받아 순수 함수처럼 동작. 네트워크/디스크는 격리.

**재사용**:
- `yt_scraper.cache.Cache` — SQLite TTL 캐시 (Stage 0)

**새 외부 의존**:
- `openai` Python SDK (TTS + Whisper 둘 다 쓰임)
- `mutagen` Python (audio duration 추출 — mp3/aac/opus 메타 파싱, 가벼움 + 순수 Python)

## 5. 핵심 로직 사양

### 5.1 `extract.py`

```python
def extract_plain_text(markdown: str) -> tuple[str, dict]:
    """script.md → (plain_text, meta).

    meta keys: target_length_s, target_type, scene_count,
               scene_durations (list[int]), char_count, brief_id
    """
```

**규약**:
- `<!-- ... -->` 마크다운 주석 제외
- `# H1` / `## H2` 헤더 제외 (TTS 가 읽지 않음)
- 본문은 빈 줄로 단락 분리 → 합칠 때 ". " 또는 "\n\n" 으로 (TTS 가 자연스러운 호흡 감지하도록)
- traceability 주석에서 `brief_id` 추출

### 5.2 `engines/base.py`

```python
from abc import ABC, abstractmethod

class TTSEngine(ABC):
    """TTS 엔진 추상 인터페이스."""

    name: str  # "openai", "elevenlabs", ...

    @abstractmethod
    def synthesize(
        self,
        text: str,
        voice: str,
        model: str,
        speed: float,
    ) -> bytes:
        """Text → mp3 bytes."""

    @abstractmethod
    def list_voices(self) -> list[str]:
        """이 엔진이 지원하는 voice 목록."""

    @abstractmethod
    def list_models(self) -> list[str]:
        """이 엔진이 지원하는 model 목록."""
```

### 5.3 `engines/openai.py`

```python
class OpenAITTSEngine(TTSEngine):
    name = "openai"

    VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"]
    MODELS = ["tts-1", "tts-1-hd"]

    def __init__(self, api_key: str | None = None):
        from openai import OpenAI
        self._client = OpenAI(api_key=api_key)  # None → env OPENAI_API_KEY

    def synthesize(self, text, voice, model, speed) -> bytes:
        if voice not in self.VOICES: raise ValueError(...)
        if model not in self.MODELS: raise ValueError(...)
        if not (0.25 <= speed <= 4.0): raise ValueError(...)

        response = self._client.audio.speech.create(
            model=model, voice=voice, input=text, speed=speed,
        )
        return response.content  # bytes
```

**Rate limit 대응**: OpenAI SDK 내장 retry 활용 + 추가 wrapper (3회 exponential backoff).

### 5.4 `align.py`

```python
def align_to_srt(
    audio_path: Path,
    language: str,
    cache: Cache,
    skip_cache: bool = False,
) -> tuple[str, dict]:
    """audio.mp3 → (srt_text, meta).

    meta keys: subtitle_count, audio_hash, cache_hit
    """
```

**Whisper API 호출**:
```python
with open(audio_path, "rb") as audio_file:
    response = client.audio.transcriptions.create(
        model="whisper-1",
        file=audio_file,
        response_format="verbose_json",
        language=language,  # "ko"
    )
# response.segments = [{start, end, text}, ...]
```

**Segment → SRT 변환**:
- 각 segment 가 1 cue
- text 길이가 ~35 chars 초과 시 자연 호흡 (쉼표/마침표) 기준 줄바꿈 1회
- timestamps 는 ms 단위 SRT 포맷 (`00:00:00,000`)
- segment 사이 무음 구간은 다음 segment 시작 시각으로 흡수 (gap 표시 X)

**캐시 키**: `align:whisper:<lang>:<audio_hash>` — audio bytes 의 SHA256.

### 5.5 길이 검증

`actual_duration_s` 계산:
- audio 파일 메타에서 추출 — `mutagen` 또는 `ffprobe` (의존 추가 vs subprocess)
- 또는 Whisper 응답의 마지막 segment.end (하지만 trailing silence 누락)
- 결정: `mutagen` 사용 (가벼운 의존, mp3/aac/opus 모두 지원)

`length_delta_pct = round((actual - target) / target * 100, 1)`

`abs(length_delta_pct) > 15` 이면 stdout warning. 결과는 정상 저장 (exit 0).

### 5.6 Engine dispatch (cli)

```python
def _build_engine(engine_name: str) -> TTSEngine:
    if engine_name == "openai":
        return OpenAITTSEngine()
    raise NotImplementedError(f"engine={engine_name} 아직 미구현")
```

향후 `elevenlabs`, `google`, `azure` 추가 시 dispatch 만 늘림.

## 6. 캐싱

`yt_scraper.cache.Cache` 재사용 + 별도 DB 파일 + 별도 audio 디렉토리.

```python
# yt_tts/config.py
CACHE_DB_PATH = Path("data/stage3_cache.db")
AUDIO_CACHE_DIR = Path("data/stage3_cache/audio")  # mp3 파일 저장

CACHE_TTL = {
    "tts_openai":     timedelta(days=30),
    "align_whisper":  timedelta(days=30),
}
```

**캐시 키 규약** (둘 다 SQLite Cache 의 `(namespace, key)` 활용):

| Namespace | Key | Value |
|---|---|---|
| `tts_openai` | `<voice>:<model>:<speed>:<script_hash>` | `{"audio_relpath": "audio/<sha256>.mp3", "char_count": ...}` |
| `align_whisper` | `<lang>:<audio_hash>` | `{"srt": "...", "subtitle_count": ...}` |

**audio bytes 저장**:
- 파일 위치: `data/stage3_cache/audio/<sha256_of_audio>.mp3`
- DB 에는 상대 경로만 저장
- 향후 prune 도구 (TTL 기반) 추가 가능

**효과**:
- 같은 script + 같은 voice/model/speed → TTS hit (즉시 audio 재사용)
- voice 만 변경 → TTS miss, alignment 캐시 미사용 (다른 audio_hash)
- alignment 옵션만 변경 (예: language) → TTS hit, alignment miss

## 7. 에러 처리

| 상황 | 대응 | exit |
|---|---|---|
| script.md 파일 없음 | stderr + 종료 | 1 |
| script.md 본문이 비어있음 (헤더/주석만) | stderr + 종료 | 1 |
| `OPENAI_API_KEY` 환경변수 없음 | 안내 메시지 + 종료 | 1 |
| OpenAI TTS rate limit (429) | exponential backoff 1·2·4초, 최대 3회 | (계속) |
| OpenAI TTS 4xx 비정상 응답 | stderr 일부와 함께 종료 | 2 |
| OpenAI TTS timeout | 1회 재시도, 그래도 실패 시 종료 | 2 |
| Whisper API 실패 | 1회 재시도, 그래도 실패 시 종료 | 2 |
| 알 수 없는 voice/model | argparse choices 단계에서 거부 (exit 2 by argparse) | 2 |
| 길이 검증 ±15% 초과 | stderr warning, 결과는 저장 | 0 |
| 미지원 engine (elevenlabs 등) | NotImplementedError → 종료 | 2 |
| `output_dir` 쓰기 권한 없음 | 명확한 메시지 + 종료 | 1 |

## 8. 테스트 전략

### 8.1 단위 테스트

- `extract.py`: 마크다운 파싱 (정상 / H1 누락 / 주석만 / 다국어), 메타 추출
- `engines/openai.py`: OpenAI client mock, voice/model/speed 검증, API 응답 처리
- `align.py`: Whisper client mock, segment → SRT 변환, 자막 줄바꿈 규약, 캐시 hit/miss
- `output.py`: 디렉토리 생성, JSON 직렬화
- `cli.py`: argparse, engine dispatch, 미지원 engine 거부

### 8.2 통합 테스트 (`test_e2e.py`)

- script.md fixture → 전체 파이프라인 → audio.mp3 + .srt + meta.json 생성 (OpenAI/Whisper 모킹)
- 케이스:
  - 정상 흐름
  - `--no-tts-cache` 동작
  - `--no-align-cache` 동작
  - 캐시 hit (TTS + alignment 모두)
  - voice 만 변경 (TTS miss, alignment 새로)
  - 미지원 engine → exit 2
  - OPENAI_API_KEY 누락 → exit 1
  - 길이 검증 warning (±15% 초과) → stderr warning + exit 0

### 8.3 수동 통합 테스트

실제 Stage 2 script.md + 실제 OPENAI_API_KEY로 1회 실행 (사용자 수동, plan 마지막 단계).

## 9. 비용 영향

- **OpenAI TTS**: tts-1 = $15 / 1M chars, tts-1-hd = $30 / 1M chars
  - 한국어 8분 영상 ~1200자 → tts-1 약 $0.018 / 영상
- **OpenAI Whisper**: $0.006 / minute
  - 8분 영상 → 약 $0.048 / 영상
- **합산**: 약 $0.07 / 영상 (tts-1 + Whisper)

대량 운영 시 캐시 적중률이 비용 결정. 동일 script 재합성 시 0원.

## 10. 향후 확장 (이 spec 범위 외)

- **추가 엔진**: ElevenLabs (voice cloning, emotional range), Google Cloud TTS (Neural2 voices), Azure Speech (다양한 voice + 한국어 sub-voices), Naver Clova (한국어 특화)
- **씬 단위 분할 합성**: 길이 ±15% 초과 시 씬별 재합성으로 보정. 또는 큰 영상 (>15분) 처리
- **SSML 마크업**: script.md 의 style_tone 을 voice 파라미터 / SSML 태그로 매핑 (엔진 별 지원 다름)
- **음성 후처리**: 노이즈 게이트, EQ, 압축 등 (ffmpeg 필터 체인)
- **다국어 지원**: 영어/일본어 등 언어별 voice/Whisper language 분기
- **Custom voice fine-tuning**: ElevenLabs/Azure 의 voice cloning 으로 사용자 본인 목소리 합성

## 11. 다음 단계

이 spec 승인 후, `writing-plans` skill을 통해 구체적인 구현 plan을 작성한다.
