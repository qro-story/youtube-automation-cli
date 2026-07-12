# yt_thumbnailer — Stage 7: brief + script → 썸네일 어셋 패키지

Stage 1 `brief.json` + Stage 2 `script.md` 를 받아 (a) 한국어 텍스트 후보 (main 5 + sub 3), (b) gpt-image-2 medium 9:16 native 1536×1024 배경 PNG 3장 (variant), (c) `manifest.json` + `inputs/` snapshot 을 만든다. 텍스트 합성은 사람이 외부 도구(Photoshop/Figma 등) 에서 수행 — 본 패키지는 어셈블리 직전까지의 어셋만 책임진다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI: `<brief.json>` + `<script.md>` |
| **선택 입력** | `--channel-context output/channel_contexts/*.json` — app.db resolver 가 만든 ChannelContext snapshot. `--channel SLUG` 는 CLI 호환용 slug |
| **출력 디렉토리** | `output/stage7/<safe_brief_id>/` |
| **출력 파일** | `thumbnails/thumbnail_vNN_native.png` (1536×1024, variant 수만큼), `text_candidates.json`, `manifest.json`, `inputs/{brief_snapshot.json,script_snapshot.md}` |
| **외부 의존** | `OPENAI_API_KEY` (.env 자동 로드), `claude` CLI (PATH), `openai>=1.0.0` SDK |
| **캐시** | `data/stage7_cache.db` 인덱스 + `data/stage7_cache/images/<sha256>.png` (이미지 30일 / 텍스트 7일 TTL) |

`text_candidates.json`: `{"main_text": [5개], "sub_label": [3개], ...}`

`manifest.json`: top-level `schema_version, brief_id, engine, quality, aspect_ratio, size, variant_count, generated_at, text_candidates, thumbnails, totals`. 각 thumbnail 항목: `variant_idx, concept_label, filename(성공 시), image_prompt, prompt_hash, cache_hit, retry_count, elapsed_s, bytes(성공 시), error(실패 시)`.

Tauri 의 `read_thumbnail_pack` command 는 `manifest.json` 을 읽은 뒤 같은 디렉토리의 `text_candidates.json` 이 일반 파일이면 `text_candidates` 필드로 병합해서 UI 에 전달한다. `text_candidates.json` 이 symlink 이거나 일반 파일이 아니면 병합하지 않고 manifest 내용만 반환한다.

## 모듈 구조

```
yt_thumbnailer/
├── cli.py              # entry: yt-thumbnailer. argparse + 오케스트레이션
├── config.py           # VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가
├── load.py             # brief.json + script.md 로드 + 검증 (BriefDoc, ScriptDoc)
├── prompts/
│   ├── system.md       # Claude CLI 시스템 프롬프트
│   └── user.tmpl       # 변수 치환 템플릿
├── generate_text.py    # Claude CLI 호출 + 마커 추출 + JSON 검증 + retry
├── generate_images.py  # GptImage2Engine 호출 + 캐시 + retry + 부분 실패
└── output.py           # thumbnails/*.png + text_candidates.json + manifest + snapshot
```

## 실행 방법

```bash
# 기본 (3 variant, medium quality)
yt-thumbnailer output/stage1/<id>/brief.json output/stage2/<id>/script.md

# variant 5장
yt-thumbnailer ... --variants 5

# 텍스트 OK, 이미지만 재호출
yt-thumbnailer ... --regenerate-images

# 전체 강제 재호출
yt-thumbnailer ... --no-cache

# high quality
yt-thumbnailer ... --quality high

# app-launched channel context snapshot 을 text 후보 prompt 에 반영
yt-thumbnailer output/stage1/<id>/brief.json output/stage2/<id>/script.md \
  --channel maeumchapter \
  --channel-context output/channel_contexts/run_10_thumbnailer.json
```

CLI 옵션:
- `brief_path` (positional, 필수)
- `script_path` (positional, 필수)
- `--output-dir DIR` (기본 `output/stage7`)
- `--channel SLUG` — CLI 호환용 channel slug. v1 Python CLI 는 DB 를 직접 읽지 않으므로, 실제 prompt guidance 는 `--channel-context` 가 있을 때만 적용된다.
- `--channel-context PATH` — Tauri backend 가 app.db 에서 channel/profile/latest learning state 를 resolve 해 저장한 JSON snapshot. Stage 7 은 title role, thumbnail role, avoid repetition, channel voice, winning patterns/experiments 를 text 후보 prompt 에만 반영하고 text cache key 에 포함한다.
- `--variants N` (기본 3, 1~8)
- `--quality {low,medium,high,auto}` (기본 medium)
- `--engine NAME` (기본 gpt-image-2)
- `--no-cache` — 모든 캐시 read·write skip
- `--regenerate-images` — text 캐시는 유지, 이미지만 강제 재호출
- `--cache-db PATH` (기본 `data/stage7_cache.db`)
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 brief_path 와 script_path positional 입력을 사용.

## stdout JSON-line 프로토콜

`yt-thumbnailer` 는 **stdout 을 순수 JSON-line 스트림**으로 출력한다. 사람이 읽는 로그는 모두 stderr.

| event | 발생 시점 | 주요 필드 |
|---|---|---|
| `started` | main() 진입 직후 | `stage="thumbnailer"`, `run_id`, `stage_run_id` |
| `progress` | 시작 banner, text 생성, 이미지 생성 시작, 썸네일 i/N 루프마다, 완료 요약 | `message`, `scene`(썸네일 루프), `total` |
| `cost` | 썸네일 1장 생성 후 — **캐시 미스일 때만** | `provider="openai"`, `model`, `cents`, `input_tokens=null`, `output_tokens=null` |
| `output_saved` | 썸네일 PNG 디스크 저장 직후 | `output_id` (0-based), `output_type="thumbnail"`, `file_path` |
| `completed` | main() 종료 전 항상 | `status` (completed/cancelled/failed), `stage_run_id` |

`YT_STAGE_RUN_ID` 환경변수로 `stage_run_id` 를 주입한다 (기본 0).

`thumbnail` 이 현재 canonical `output_type` 이다. Tauri recent-asset 조회는 이전 DB row 호환을 위해 legacy `thumbnail_pack` 도 읽는다.

## 현재 상태 / 제약

- **이미지만 + 텍스트 후보** — 한국어 타이포그래피 자동 합성은 out of scope
- **ChannelContext v1** — app-launched 실행에서는 Tauri 가 `output/channel_contexts/run_<run_id>_thumbnailer.json` 을 쓰고 `--channel-context` 로 넘긴다. Stage 7 은 썸네일/패키징 guidance 만 사용하며 director report 나 script rewrite 를 만들지 않는다.
- **gpt-image-2 native 1536×1024** — 1280×720 resize 후처리 없음. 사람이 외부 도구에서 조정
- **3장 variant 기본** (`--variants` 로 1~8 override)
- **Claude CLI 1회 + gpt-image-2 N회** — sequential, 약 70-130초
- **통합 retry 1회** — Claude CLI / gpt-image-2 둘 다. 부분 실패 시 manifest 에 `error` entry 기록 + exit 0 (성공한 것 보존)
- **brief_id → 디렉토리명** — `[^\w._-]` → `_` 치환
- **다음 stage** — Stage 6 (조립, Remotion) 가 아닌 별도 흐름. 사람이 Photoshop/Figma 에서 어셈블 → YouTube 업로드 시 별첨
