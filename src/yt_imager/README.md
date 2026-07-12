# yt_imager — Stage 5: storyboard.json → 씬별 PNG

Stage 4 의 `storyboard.json` 을 입력으로 받아, 씬별 영어 `image_prompt` 를 OpenAI gpt-image-2 모델에 호출해 **씬당 PNG 1장 + manifest.json** 을 만든다. Stage 6 (편집/조립, Remotion) 가 이 PNG 들을 배경 이미지로 사용한다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `storyboard.json` 경로 (Stage 4 출력) |
| **출력 디렉토리** | `output/stage5/<safe_brief_id>/` |
| **출력 파일** | `scenes/scene_NN.png` (1-padded 2자리), `manifest.json`, `inputs/storyboard_snapshot.json` |
| **stdout** | JSON-line 프로토콜 이벤트 (`started`, `progress`, `cost`, `output_saved`, `completed`) |
| **stderr** | 사람이 읽는 진행 상태 / 오류 메시지 |
| **외부 의존** | `OPENAI_API_KEY` 환경변수 (gpt-image-2 호출). `openai>=1.0.0` SDK. CLI 진입점에서 `load_dotenv()` 호출 → `.env` 자동 로드 |
| **캐시** | `data/stage5_cache.db` (인덱스) + `data/stage5_cache/images/<sha256>.png` (PNG bytes), 30일 TTL |

`manifest.json` 형식:
- top-level: `schema_version`, `brief_id`, `yt_imager_version`, `generated_at`, `engine`, `model`, `quality`, `aspect_ratio`, `scene_count`, `scenes`, `totals`
- 각 scene: `scene_idx`, `label`, `filename`, `prompt_hash` (`"sha256:..."`), `cache_hit`, `retry_count`, `elapsed_s`, `bytes`
- 부분 호출 (`--scenes`) 시 `scenes` 는 *이번 호출에 (재)생성된 씬 + 기존 manifest 의 다른 씬* 합집합
- `totals` 는 *이번 호출* 의 합계만 (캐시 hit / retry / elapsed / 비용 추정)

## 모듈 구조

```
yt_imager/
├── cli.py          # entry point: yt-imager. argparse + --scenes 파싱 + 오케스트레이션
├── config.py       # VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가
├── load.py         # storyboard.json → StoryboardDoc/SceneSpec (StoryboardLoadError)
├── engines/
│   ├── base.py                    # ImageEngine ABC + ImageGenerationError
│   └── openai_gpt_image_2.py      # GptImage2Engine 구현
├── generate.py     # 씬별 dispatch + 캐시 + 통합 retry 1회
└── output.py       # scene_NN.png 저장 + manifest merge + snapshot
```

## 실행 방법

```bash
# 기본: 전 씬 생성
yt-imager output/stage4/<run_dir>/storyboard.json

# 부분 재생성 (3, 4 번 씬만 강제 재호출)
yt-imager output/stage4/<run_dir>/storyboard.json --scenes 3,4 --no-cache

# range / mixed
yt-imager output/stage4/<run_dir>/storyboard.json --scenes "1,3-5"

# 고화질 / 저화질
yt-imager output/stage4/<run_dir>/storyboard.json --quality high
yt-imager output/stage4/<run_dir>/storyboard.json --quality low

# 출력 위치 / 캐시 DB override
yt-imager output/stage4/<run_dir>/storyboard.json \
  --output-dir ./tmp/img --cache-db ./tmp/c.db
```

CLI 주요 옵션:
- `storyboard_path` (positional, 필수) — Stage 4 `storyboard.json`
- `--output-dir DIR` (기본 `output/stage5`)
- `--scenes SPEC` (예: `"3"`, `"3,4"`, `"3-5"`, `"1,3-5"`) — 지정 씬만 (재)생성
- `--quality {low,medium,high,auto}` (기본 `medium`)
- `--engine NAME` (기본 `gpt-image-2`)
- `--no-cache` — 캐시 read·write 모두 skip
- `--cache-db PATH` (기본 `data/stage5_cache.db`)
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 storyboard.json positional 입력을 사용.

## stdout JSON-line 프로토콜

모든 stdout 출력은 `yt_common.protocol` 이벤트 JSON-line 형식이다. Tauri 앱(Stage Orchestrator)이 line-by-line 으로 파싱한다.

| 이벤트 | 발생 시점 |
|---|---|
| `started` | `main()` 진입 직후 |
| `progress` | 시작 banner + 씬별 생성 직전 (`scene=i, total=N`) + 완료 요약 |
| `cost` | 씬별 API 호출 후 (캐시 미스일 때만). `input_tokens=null, output_tokens=null` (이미지 생성은 토큰 없음), `cents` = quality 별 단가 (low=4, medium=10, high=35, auto=10) |
| `output_saved` | 씬별 PNG 저장 후. `output_type="image"`, `output_id=i-1` (0-based) |
| `completed` | 성공/실패/취소 시. `status` ∈ `"completed"`, `"failed"`, `"cancelled"` |

## 현재 상태 / 제약

- **코드 완성, 자동 테스트 62 PASS, 실 API 통합 검증 완료** — 3 씬 mini fixture 단위 + 실 gpt-image-2 호출 통과. 검증 케이스: 주식-투자 brief 6 씬, medium quality, 9:16(1024×1536), 캐시 1 hit + 신규 5 호출, retry 0, 약 4.6분, 추정 $0.50.
- **알려진 API 제약** — `response_format` 파라미터 미지원 (제거 완료). 유효 size: `1024x1024`, `1024x1536` (9:16), `1536x1024` (16:9).
- **이미지만** — 비디오 클립은 향후 별도 패키지 또는 ABC 확장.
- **씬당 PNG 1장 fixed** — variant 없음. NG 시 `--scenes <idx> --no-cache` 로 부분 재생성.
- **gpt-image-2 한 엔진** 첫 구현 — `ImageEngine` ABC 도입으로 향후 DALL-E 3 / Flux / Grok 추가는 클래스만 늘림.
- **medium quality 기본** — CLI flag 로 override.
- **sequential 6 호출** — 약 60-120s. asyncio 병렬은 향후.
- **통합 retry 1회** — `ImageGenerationError` (rate limit / 5xx / timeout / 4xx) 모두 한 번 재시도. 두 번째도 실패 시 exit 2.
- **brief_id → 디렉토리명** — `[^\w._-]` → `_` 치환.
- **manifest 부분 호출 merge** — `--scenes` 시 기존 manifest 의 다른 씬 행 보존.
- **다음 stage** — Stage 6 (편집/조립, `yt-editor`, Remotion) 가 본 `manifest.json` + `scenes/scene_NN.png` + Stage 3 `audio.mp3`/`subtitles.srt` 를 받아 `final.mp4` 합성. **manifest schema 변경 시 `src/yt_editor/inputs.py::load_stage5` 와 `tests/test_editor/fixtures/manifest_sample.json` 같이 점검**.
