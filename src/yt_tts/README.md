# yt_tts — Stage 3: script.md → 음성 + 자막

Stage 2 의 `script.md` 를 입력으로 받아, OpenAI TTS API 로 **음성 파일(`audio.mp3`)** 을 합성하고, Whisper forced alignment 로 **자막 파일(`subtitles.srt`)** 를 생성한다. 두 파일을 합쳐 Stage 6(영상 편집) 의 직접 입력물이 된다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `script.md` 경로 (Stage 2 출력) |
| **필수 입력** | 트레이서빌리티 헤더 (`brief: <id>` 추출용), `target_length_s` 메타 주석, 씬 메타 주석 (`duration_s`) |
| **출력 디렉토리** | `output/stage3/<safe_brief_id>/` |
| **출력 파일** | `audio.mp3`, `subtitles.srt`, `meta.json`, `inputs/script_snapshot.md`, `scenes/scene_NN.mp3` (씬별 mp3) |
| **stdout** | JSON-line 프로토콜 (started / progress / cost / output_saved / completed) |
| **stderr** | 진행 표시 · 길이/자막 수 요약 · 저장 경로 트리 |
| **stderr** | ±15% 초과 시 경고 (exit 0, 결과 정상 저장) |
| **외부 의존** | OpenAI API (`OPENAI_API_KEY` 환경변수 필수). TTS + Whisper 둘 다 사용 |
| **캐시 DB** | `data/stage3_cache.db` — `tts_openai` / `align_whisper` 네임스페이스, 각 TTL 30일 |
| **캐시 파일** | `data/stage3_cache/audio/<sha256>.mp3` — audio bytes 파일 저장소 |

`subtitles.srt` 형식 규약:
- SRT 표준 타임코드 (`HH:MM:SS,mmm`)
- 한국어 15자 / 영문 35자 초과 시 자연 호흡(`,.!?、。`) 또는 가운데 공백 기준으로 `\n` 줄바꿈 1회

## 자막 생성 흐름

`script.md` → TTS → `audio.mp3` → Whisper (word-level timestamp + 어휘 편향 prompt) → script chunk 별 timing 매핑 → `subtitles.srt` (cue 텍스트 = script 원문).

Whisper word alignment 신뢰도 < `config.ALIGNMENT_MIN_CONFIDENCE` (기본값 0.6) 인 경우, segment fallback 으로 전환하여 segment 단위 SRT 생성. cue 텍스트는 가능하면 script chunk 로 유지되며, timing 은 segment 의 균등 분배로 보간.

캐시 히트 동작:
- voice/model/speed/script 변경 → TTS miss & alignment miss
- alignment 옵션(language) 만 변경 → TTS hit & alignment miss
- audio bytes 동일 → alignment hit
- **씬 단위 캐시**: 씬별로 독립 캐시키 사용. 씬 1개만 변경되면 해당 씬만 재합성. `meta.json` 의 `tts_scene_cache_hits` 배열로 씬별 hit 여부 확인 가능.

stdout JSON-line 프로토콜 (every run emits):
- `started` — stage 시작 (stage_run_id, run_id)
- `progress` — 단계별 진행 상황 (씬 index / 총 씬 수 포함)
- `cost` — TTS API 호출마다 (캐시 미스 시에만) 비용 emit
- `output_saved` — 씬별 mp3 저장마다 1회
- `completed` — 최종 status (completed / failed / cancelled)

`meta.json` 에 포함되는 alignment 필드:
- `alignment_method` — `"word"` (word-level alignment 성공) / `"segment_fallback"` (신뢰도 미달) / `"segment"` (script 없이 segment 기반)
- `alignment_confidence` — word alignment 성공한 chunk 수 / 전체 chunk 수 (0.0~1.0)
- `fallback_cues` — word alignment 미매칭으로 보간된 cue 개수

출력 디렉토리 구조:
```
output/stage3/<safe_brief_id>/
├── audio.mp3                  ← 전체 연결 오디오 (Stage 6 입력)
├── subtitles.srt              ← Whisper alignment SRT
├── meta.json                  ← 실행 메타데이터
├── inputs/
│   └── script_snapshot.md    ← 입력 스크립트 스냅샷
└── scenes/
    ├── scene_01.mp3           ← 씬별 독립 mp3
    ├── scene_02.mp3
    └── ...
```

## 모듈 구조

```
yt_tts/
├── cli.py            # entry point: yt-tts. argparse + 오케스트레이션
├── config.py         # VERSION, TTL, 경로, 기본 voice/model/speed, 길이 임계값
├── extract.py        # script.md → plain text + 메타 추출 (헤더/주석 제외)
├── script_chunks.py  # plain_text → 호흡 단위 chunk 분할 (Whisper word alignment 의 cue 단위)
├── word_align.py     # Whisper word timestamps ↔ script chunks 정렬 + 한국어 stem 비교
├── align.py          # Whisper API + verbose_json → SRT (word-level alignment / segment fallback) + 캐싱
├── output.py         # audio/srt/meta/script_snapshot 디스크 저장
└── engines/
    ├── base.py       # TTSEngine ABC (synthesize/list_voices/list_models)
    └── openai.py     # OpenAITTSEngine — voice 6종/model 2종/speed 0.25~4.0 검증
```

## 실행 방법

```bash
# 기본 (voice=nova, model=tts-1, language=ko)
yt-tts output/stage2/<safe_brief_id>/script.md

# voice 변경
yt-tts output/stage2/<safe_brief_id>/script.md --voice onyx

# TTS 캐시만 무시
yt-tts output/stage2/<safe_brief_id>/script.md --no-tts-cache

# alignment 캐시만 무시
yt-tts output/stage2/<safe_brief_id>/script.md --no-align-cache

# 캐시 전체 무시
yt-tts output/stage2/<safe_brief_id>/script.md --no-cache

# 출력 위치 override
yt-tts output/stage2/<safe_brief_id>/script.md --output-dir ./tmp/stage3
```

CLI 주요 옵션 (전체 11개):

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `script_path` | (필수) | Stage 2 `script.md` 경로 |
| `--output-dir DIR` | `output/stage3` | 결과 저장 루트 |
| `--engine {openai,...}` | `openai` | TTS 엔진 (POC 는 openai 만 구현) |
| `--voice NAME` | `nova` | OpenAI voice (alloy/echo/fable/onyx/nova/shimmer) |
| `--model NAME` | `tts-1` | TTS 모델 (`tts-1` / `tts-1-hd`) |
| `--speed FLOAT` | `1.0` | 발화 속도 (0.25~4.0) |
| `--language CODE` | `ko` | Whisper alignment 언어 힌트 |
| `--no-tts-cache` | — | TTS 캐시 무시 |
| `--no-align-cache` | — | alignment 캐시 무시 |
| `--no-cache` | — | 두 캐시 모두 무시 |
| `--cache-db PATH` | `data/stage3_cache.db` | 캐시 DB 경로 override |
| `--run-id INT` | — | app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 script.md positional 입력을 사용. |

## 현재 상태 / 제약

- **Stage 3 구현 완료** — 53개 유닛/통합 테스트 PASS (config/extract/engines/align/output/cli/e2e). 실 OpenAI API 통합 검증은 수동으로 별도 진행.
- **씬 단위 TTS 합성** — `extract_scenes()` 로 씬별 분할 후 개별 합성. `scenes/scene_NN.mp3` 로 씬별 저장. 한 씬 변경 시 해당 씬만 재합성 (나머지 캐시 hit).
- **`openai` 엔진 한정** — `elevenlabs`, `google`, `azure` 는 argparse choices 에 등록만 되어 있고 호출 시 `NotImplementedError` (exit 2).
- **길이 검증** — `mutagen` 으로 mp3 duration 측정, `target_length_s` 대비 ±`LENGTH_DELTA_WARN_PCT`(15.0%) 초과 시 stderr 경고. exit 코드는 0, 파일은 정상 저장. 초과 시 `--speed` 조정 또는 `script.md` 길이 재조정 권장.
- **brief_id → 디렉토리명** — `output.save_result` 가 `[^\w._-]` 를 `_` 로 치환. 동일 brief_id 로 재실행 시 덮어쓰기됨.
- **Whisper API 사용** — 로컬 Whisper 모델 미사용. `whisper-1` 모델로 word-level timestamp + segment 응답(`verbose_json`) 수신 후 word alignment 또는 segment fallback 으로 SRT 변환. `gpt-4o-transcribe` 계열은 `verbose_json` + `timestamp_granularities` 를 지원하지 않으므로 이 흐름에서는 사용 불가. Whisper 호출 시 `prompt` 파라미터로 script 의 주요 단어 전달하여 어휘 편향 강화.
- **OpenAI 재시도** — API 일시 오류(rate limit 등) 시 최대 `OPENAI_RETRIES`(2회) 재시도.
- **다음 stage** — Stage 6(영상 편집)이 `audio.mp3` + `subtitles.srt` 를 직접 입력으로 받음. 자막 타임코드 포맷(`HH:MM:SS,mmm`)을 변경하면 다운스트림이 같이 깨지므로 변경 시 README 갱신 필수.
- **알려진 한계 — 영문/숫자 token** — "K2", "GPT-5" 같은 영문/숫자 token 이 Whisper STT 에서 한국어로 깨질 때 (예: "K2" → "케이투" 또는 "K이") 해당 chunk 의 첫 단어 매칭이 실패하면 그 chunk 는 timing 을 이웃 chunk 로 보간받음. cue 텍스트는 script 원문으로 유지되지만 timing 정확도가 떨어질 수 있다. `meta.json` 의 `alignment_method` 가 `"segment_fallback"` 이거나 `alignment_confidence` 가 0.6 미만이면 이 현상을 의심할 수 있다. 대응: script chunk 를 더 짧게 분할하거나 Whisper prompt 에 전체 단어 목록을 추가하여 어휘 편향을 강화.
