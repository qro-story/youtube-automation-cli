# CLI Reference — youtube-automation

검색어 한 줄 → YouTube 업로드 직전 영상까지 만드는 8 단계 파이프라인. 각 stage 는 독립된 CLI 진입점을 가지며, 이전 stage 의 산출물을 입력으로 받는다.

**공통 인자:** 모든 stage 의 `--run-id INT` 는 Tauri 통합용 app.db run id reserved 인자입니다. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 positional 입력으로 실행합니다.

## 한눈에 보기

| # | Stage | CLI | 입력 | 출력 |
|---|---|---|---|---|
| 0 | 크롤러 | `yt-scraper` | 검색어 (string) | `output/<query>__<ts>.json` (top 30 후보) |
| 1 | 벤치마킹 | `yt-benchmarker` | Stage 0 JSON | `output/stage1/<id>/brief.json` |
| 2 | 대본 | `yt-scriptwriter` | Stage 1 brief.json | `output/stage2/<id>/script.md` |
| 3 | 음성+자막 | `yt-tts` | Stage 2 script.md | `output/stage3/<id>/audio.mp3` + `subtitles.srt` |
| 4 | 스토리보드 | `yt-storyboarder` | Stage 2 script.md | `output/stage4/<id>/storyboard.json` |
| 5 | 이미지 | `yt-imager` | Stage 4 storyboard.json | `output/stage5/<id>/scenes/*.png` |
| 6 | 편집·조립 | `yt-editor` | Stage 3 + Stage 5 산출물 | `output/stage6/<id>/final.mp4` |
| 7 | 썸네일 | `yt-thumbnailer` | Stage 1 brief + Stage 2 script | `output/stage7/<id>/thumbnails/*.png` + 텍스트 후보 |

```
검색어
  └─ 0 yt-scraper ─→ candidates.json
       └─ 1 yt-benchmarker ─→ brief.json
            └─ 2 yt-scriptwriter ─→ script.md
                 ├─ 3 yt-tts ─────→ audio.mp3 + subtitles.srt
                 ├─ 4 yt-storyboarder ─→ storyboard.json
                 │       └─ 5 yt-imager ─→ scenes/*.png
                 │            └─ 6 yt-editor (3+5) ─→ final.mp4
                 └─ 7 yt-thumbnailer (brief+script) ─→ thumbnails/*.png
```

병렬 가능: Stage 3, 4, 7 (모두 Stage 2 만 의존). Stage 5 는 Stage 4 다음. Stage 6 는 Stage 3 + 5 둘 다 끝나야.

---

## Stage 0 · `yt-scraper`

검색어 → 바이럴 후보 영상 30개 JSON. YouTube Data API v3 + outlier scoring.

```bash
yt-scraper <query> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `query` (positional) | (필수) | 검색 키워드 |
| `--days N` | 30 | 최근 N 일 영상만 |
| `--type {long,short,all}` | `all` | long-form / short / 둘 다 |
| `--region CODE` | `KR,US` | 콤마 구분 region |
| `--top N` | 30 | 상위 N 개 결과 |
| `--min-views N` | (자동) | 최소 조회수 임계 override |
| `--min-likes N` | (자동) | 최소 좋아요 임계 override |
| `--output DIR` | `output` | 결과 저장 디렉토리 |
| `--no-cache` | off | 디스크 캐시 read/write skip |

**환경변수:** `YOUTUBE_API_KEY`. **비용:** YouTube API quota ~450-500 unit/회.

**출력 JSON:** `params`, `quota_used`, `diagnostics`, `candidates[]` 를 포함한다. `diagnostics` 는 `searched`, `enriched`, `passed`, `saved` 카운트로, 앱의 Stage 0 결과 요약에서 필터링 과정을 보여준다. 각 후보에는 YouTube `url` 이 포함되며 앱은 `video_id` 만 backend command 로 넘겨 외부 브라우저를 연다.

```bash
yt-scraper "감동적인 이야기"
yt-scraper "AI 뉴스" --days 7 --type short --top 10
```

---

## Stage 1 · `yt-benchmarker`

Stage 0 후보 영상의 자막·메타·옵션 댓글 → Two-pass Claude 분석 → brief.json. 다음 영상의 제목·후킹·구조·핵심 메시지를 산출.

```bash
yt-benchmarker <stage0_json> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `stage0_json` (positional) | (필수) | Stage 0 출력 JSON 경로 |
| `--with-comments` | off | 댓글 수집 (YouTube quota 추가 소비) |
| `--top N` | (전체) | 상위 N 후보만 분석 (시간·비용 절감) |
| `--max-comments-per-video N` | 15 | `--with-comments` 시 영상당 최대 댓글 |
| `--output-dir DIR` | `output/stage1` | 결과 저장 위치 |
| `--skip-pass1` | off | 기존 patterns.json 재사용 (Pass 2 brief 만 재생성) |
| `--no-cache` | off | 캐시 우회 |
| `--cache-db PATH` | `data/stage1_cache.db` | 캐시 DB |
| `--target-length-s N` | (LLM 자동) | brief 의 target_length_seconds 강제. 미지정 시 후보 평균 사용 |

**환경변수:** `claude` CLI (구독, API key 불필요). **소요:** Pass1 ~50s + Pass2 ~120s = ~3분.

```bash
# 기본 (전체 후보 분석)
yt-benchmarker output/감동적인_이야기__20260509_091349.json

# top 5 만 + 영상 길이 240s 강제
yt-benchmarker output/...json --top 5 --target-length-s 240

# Pass1 재사용해서 brief 만 다시
yt-benchmarker output/...json --skip-pass1 --top 3
```

---

## Stage 2 · `yt-scriptwriter`

brief.json → 씬 단위 마크다운 대본 (`script.md`). Claude 1회 oneshot 호출.

```bash
yt-scriptwriter <brief_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `brief_path` (positional) | (필수) | Stage 1 brief.json 경로 |
| `--output-dir DIR` | `output/stage2` | 결과 저장 위치 |
| `--strategy {oneshot,per_scene,hybrid}` | `oneshot` | 생성 전략 (POC 는 oneshot 만) |
| `--no-cache` | off | Claude 재호출 강제 |
| `--cache-db PATH` | `data/stage2_cache.db` | 캐시 DB |

**검증 동작 (PR #12):** brief.structure 합 vs target_length_seconds 가 ±5% 어긋나면 stderr 에 ⚠️ 경고 (거부 X).

**길이 가이드 (PR #10):** 한국어 발화 속도 5-6자/s 기준 (tts-1 nova 실측). 240s → 1200~1440자, 60s → 300~360자.

```bash
yt-scriptwriter output/stage1/감동적인_이야기__20260509_091349/brief.json
```

---

## Stage 3 · `yt-tts`

script.md → audio.mp3 + subtitles.srt. OpenAI TTS + Whisper alignment.

```bash
yt-tts <script_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `script_path` (positional) | (필수) | Stage 2 script.md 경로 |
| `--output-dir DIR` | `output/stage3` | 결과 저장 위치 |
| `--engine {openai,elevenlabs,google,azure}` | `openai` | TTS 엔진 (POC 는 openai 만 구현) |
| `--voice NAME` | `nova` | voice (nova / alloy / echo / fable / onyx / shimmer) |
| `--model NAME` | `tts-1` | TTS 모델 (`tts-1` 저렴 · `tts-1-hd` 고음질) |
| `--speed N` | `1.0` | 발화 속도 (0.25~4.0) |
| `--language CODE` | `ko` | Whisper alignment 언어 힌트 |
| `--no-tts-cache` | off | TTS 캐시만 무시 |
| `--no-align-cache` | off | alignment 캐시만 무시 |
| `--no-cache` | off | 둘 다 무시 |
| `--cache-db PATH` | `data/stage3_cache.db` | 캐시 DB |

**환경변수:** `OPENAI_API_KEY`. **비용:** `tts-1` $15 / 1M chars + Whisper $0.006/min. 240s 영상 ≈ $0.05.

```bash
yt-tts output/stage2/감동적인-이야기--20260509-091349/script.md
yt-tts ... --voice alloy --speed 0.95
```

---

## Stage 4 · `yt-storyboarder`

script.md → 씬별 영어 image_prompt 가 담긴 storyboard.json. Claude 1회 호출 + 캐시 7d.

```bash
yt-storyboarder <script_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `script_path` (positional) | (필수) | Stage 2 script.md 경로 |
| `--output-dir DIR` | `output/stage4` | 결과 저장 위치 |
| `--no-cache` | off | Claude 재호출 강제 |
| `--cache-db PATH` | `data/stage4_cache.db` | 캐시 DB |

**환경변수:** `claude` CLI. **소요:** ~30s.

```bash
yt-storyboarder output/stage2/감동적인-이야기--20260509-091349/script.md
```

---

## Stage 5 · `yt-imager`

storyboard.json → 씬별 PNG. OpenAI gpt-image-2 (medium 9:16 1024×1536 default).

```bash
yt-imager <storyboard_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `storyboard_path` (positional) | (필수) | Stage 4 storyboard.json 경로 |
| `--output-dir DIR` | `output/stage5` | 결과 저장 위치 |
| `--scenes SPEC` | (전체) | 지정 씬만 (재)생성. 형식: `"3"` / `"3,4"` / `"3-5"` / `"1,3-5"` |
| `--quality {low,medium,high,auto}` | `medium` | 이미지 quality |
| `--engine {gpt-image-2}` | `gpt-image-2` | 향후 dispatch (현재 1개) |
| `--no-cache` | off | 캐시 read/write skip |
| `--cache-db PATH` | `data/stage5_cache.db` | 캐시 DB |

**환경변수:** `OPENAI_API_KEY`. **비용:** $0.04 (low) · $0.10 (medium) · $0.35 (high) per image. 6 씬 medium ≈ $0.50.

```bash
yt-imager output/stage4/감동적인-이야기--20260509-091349/storyboard.json --quality low
yt-imager ... --scenes "1,3-5"  # 1, 3, 4, 5 만 재생성
```

---

## Stage 6 · `yt-editor`

Stage 3 (audio + SRT) + Stage 5 (PNG manifest) → Remotion → final.mp4. Ken Burns + crossfade + 자막 burn-in.

```bash
yt-editor <stage5_dir> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `stage5_dir` (positional) | (필수) | Stage 5 출력 디렉토리 (manifest + scenes/) |
| `--stage3-dir DIR` | `output/stage3/<safe_brief_id>` | Stage 3 디렉토리 (auto 매칭) |
| `--output-dir DIR` | `output/stage6` | 결과 저장 위치 |
| `--aspect {9:16,16:9}` | `9:16` | 영상 비율 |
| `--fps N` | `30` | 프레임율 |
| `--quality {draft,final}` | `final` | draft = 720p / final = 1080p |
| `--no-burn-in` | off | 자막을 영상에 합치지 않고 SRT 만 동봉 |
| `--remotion-dir DIR` | `remotion/` | Remotion 프로젝트 루트 |

**의존:** Node.js + `remotion` (npm). **소요:** 240s 영상 9:16 draft ≈ 2-3분 렌더.

**자막 동작 (PR #13):** 9:16 자동 감지 후 fontSize 52 + maxWidth 92% + 한국어 어절 wrap + 긴 cue 자동 분할 (한 줄 ≤ 11자 × 최대 2줄).

```bash
yt-editor output/stage5/감동적인-이야기--20260509-091349/ --quality draft --aspect 9:16
yt-editor ... --quality final --aspect 16:9
```

---

## Stage 7 · `yt-thumbnailer`

brief.json + script.md → 썸네일 어셋 패키지: 한국어 텍스트 후보 (main 5 + sub 3) + gpt-image-2 16:9 native 1536×1024 PNG (variant). 텍스트 합성은 사람이 외부 도구에서.

```bash
yt-thumbnailer <brief_path> <script_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `brief_path` (positional) | (필수) | Stage 1 brief.json |
| `script_path` (positional) | (필수) | Stage 2 script.md |
| `--output-dir DIR` | `output/stage7` | 결과 저장 위치 |
| `--variants N` | 3 | 이미지 variant 수 (1~8) |
| `--quality {low,medium,high,auto}` | `medium` | gpt-image-2 quality |
| `--engine {gpt-image-2}` | `gpt-image-2` | 향후 dispatch |
| `--no-cache` | off | 모든 캐시 skip |
| `--regenerate-images` | off | 텍스트 캐시 유지, 이미지만 강제 재호출 |
| `--cache-db PATH` | `data/stage7_cache.db` | 캐시 DB |

**환경변수:** `OPENAI_API_KEY` + `claude` CLI. **비용:** Claude 무료 + gpt-image-2 $0.04 (low) ~ $0.35 (high) per variant. 3 variant low ≈ $0.12.

```bash
# 기본 3 variant medium
yt-thumbnailer output/stage1/<id>/brief.json output/stage2/<id>/script.md

# 5 variant + 저렴 모드
yt-thumbnailer ... --variants 5 --quality low

# 텍스트 OK / 이미지만 다시
yt-thumbnailer ... --regenerate-images
```

---

## 한 사이클 E2E 실행 예시

검색어 "감동적인 이야기" → 4분 short 영상 한 편 (gpt-image-2 low + tts-1).

```bash
# 1) 후보 30개
yt-scraper "감동적인 이야기"
# → output/감동적인_이야기__<ts>.json

# 2) brief (top 5, 4분 강제)
yt-benchmarker output/감동적인_이야기__<ts>.json --top 5 --target-length-s 240
# → output/stage1/감동적인_이야기__<ts>/brief.json

# 3) 대본
yt-scriptwriter output/stage1/감동적인_이야기__<ts>/brief.json
# → output/stage2/감동적인-이야기--<ts>/script.md

# 4) 병렬: TTS + 스토리보드 + 썸네일
yt-tts output/stage2/감동적인-이야기--<ts>/script.md &
yt-storyboarder output/stage2/감동적인-이야기--<ts>/script.md &
yt-thumbnailer \
  output/stage1/감동적인_이야기__<ts>/brief.json \
  output/stage2/감동적인-이야기--<ts>/script.md \
  --quality low &
wait

# 5) 이미지 (Stage 4 다음)
yt-imager output/stage4/감동적인-이야기--<ts>/storyboard.json --quality low
# → output/stage5/감동적인-이야기--<ts>/scenes/scene_NN.png

# 6) 최종 영상 (Stage 3 + 5)
yt-editor output/stage5/감동적인-이야기--<ts>/ --quality draft --aspect 9:16
# → output/stage6/감동적인-이야기--<ts>/final.mp4
```

**예상 비용 (4분 short, low quality):**

| Stage | 비용 |
|---|---|
| 0 yt-scraper | YouTube quota ~450 units (무과금 한도 내) |
| 1 yt-benchmarker | Claude 구독 |
| 2 yt-scriptwriter | Claude 구독 |
| 3 yt-tts (240s, ~1200자) | $0.018 (TTS) + $0.024 (Whisper) ≈ $0.04 |
| 4 yt-storyboarder | Claude 구독 |
| 5 yt-imager (4 씬 low) | $0.16 |
| 6 yt-editor | 무과금 (Remotion 로컬) |
| 7 yt-thumbnailer (3 variant low) | $0.12 |
| **합계** | **≈ $0.32** |

**예상 시간:** 직렬 ~15분 / 병렬 (3·4·7 동시) ~10분.

---

## 환경변수 정리

| 변수 | 사용 stage | 용도 |
|---|---|---|
| `YOUTUBE_API_KEY` | 0 (필수), 1 (옵션 댓글) | YouTube Data API v3 |
| `OPENAI_API_KEY` | 3, 5, 7 | TTS · Whisper · gpt-image-2 |
| `claude` CLI (PATH) | 1, 2, 4, 7 | Claude Code 구독 활용 |

`.env` 파일 (gitignored) 에 두면 모든 stage 가 cwd 기반 검색으로 자동 로드 (PR #7, #9).

---

## 캐시 정리

각 stage 가 별도 SQLite 캐시 파일을 가짐 (`data/stage*_cache.db`). 비용 절감 + 재현성 보장.

| Stage | DB | TTL | 비고 |
|---|---|---|---|
| 0 | `data/cache.db` | 24h (search) / 7d (transcripts) | YouTube API 응답 |
| 1 | `data/stage1_cache.db` | 7d | Pass1 patterns |
| 2 | `data/stage2_cache.db` | 7d | script_oneshot (prompt 변경 시 자동 invalidate) |
| 3 | `data/stage3_cache.db` | 7d (TTS) / 30d (alignment) | tts_openai + whisper |
| 4 | `data/stage4_cache.db` | 7d | storyboard |
| 5 | `data/stage5_cache.db` + `data/stage5_cache/images/` | 30d | manifest + PNG bytes |
| 7 | `data/stage7_cache.db` + `data/stage7_cache/images/` | 7d (text) / 30d (image) | text_candidates + thumbnail PNG |

전체 캐시 비우려면: `rm -rf data/`. 특정 stage 만: `rm data/stage<N>_cache.db`.

---

## 자주 쓰는 시나리오

**brief 만 다시 (Pass1 패턴 유지)**:
```bash
yt-benchmarker stage0.json --top 3 --skip-pass1 --target-length-s 240
```

**Stage 5 의 특정 씬만 재생성**:
```bash
yt-imager storyboard.json --scenes "2,4" --quality low
```

**Stage 7 텍스트는 OK / 이미지만 다시**:
```bash
yt-thumbnailer brief.json script.md --regenerate-images --quality low
```

**Stage 6 자막 끄고 영상만**:
```bash
yt-editor stage5_dir/ --no-burn-in
```

**전체 캐시 무시 강제 재실행**:
```bash
yt-imager storyboard.json --no-cache --quality low
```

---

## 미구현 / 자동화 제외

- **Stage 8 (업로드)**: YouTube Data API videos.insert. OAuth 사용자 토큰 필요해서 자동화 범위에서 제외. 사람이 YouTube Studio 에서 final.mp4 + thumbnail 업로드.
- **`per_scene` / `hybrid` 전략 (Stage 2)**: oneshot 만 구현됨.
- **`elevenlabs` / `google` / `azure` 엔진 (Stage 3)**: openai 만 구현됨.
- **end-to-end orchestration**: Stage 0~7 한 번에 도는 wrapper CLI 부재. 위의 한 사이클 예시처럼 사용자가 stage 별 호출.
