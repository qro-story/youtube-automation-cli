# Stage 7 설계: 썸네일 어셋 패키지 (`yt-thumbnailer`)

**작성일**: 2026-05-09
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 7단계 — Stage 1 `brief.json` + Stage 2 `script.md` 를 입력으로 받아, **배경 이미지 3장(variant) + 썸네일에 올릴 한국어 텍스트 후보 (main 5개 + sub 3개)** 를 같이 묶어서 어셋 패키지로 만든다. 텍스트 합성(Photoshop/Figma 등) 은 사람이 외부 도구에서 수행 — 본 패키지는 어셈블리 직전까지의 어셋만 책임진다.

**선행 문서**:
- [Stage 0 설계](2026-05-07-step0-viral-crawler-design.md)
- [Stage 1 설계](2026-05-07-stage1-benchmarker-design.md)
- [Stage 2 설계](2026-05-07-stage2-scriptwriter-design.md)
- [Stage 3 설계](2026-05-07-stage3-tts-design.md)
- [Stage 4 설계](2026-05-08-stage4-storyboarder-design.md)
- [Stage 5 설계](2026-05-08-stage5-imager-design.md)
- [전체 파이프라인 아키텍처](../ARCHITECTURE.md)

---

## 1. 목적

YouTube 썸네일은 본질적으로 **시각적 배경 + 큰 한국어 텍스트** 의 합성물이다. AI 이미지 모델은 한국어 타이포그래피·텍스트 정확도가 약해, 모델이 한 번에 이미지+텍스트까지 처리하면 결과 품질이 운에 좌우된다. 본 stage 는 **분담 구조** 를 채택한다:

- **AI 책임**: 배경 이미지 (3장 variant, 컨셉 다른) + 썸네일에 어울리는 한국어 텍스트 후보 (제목 변형 + 라벨 변형)
- **사람 책임**: 그중 골라 Photoshop/Figma 에서 텍스트 타이포그래피 합성

산출물은 **사람이 어셈블리하기 직전 단계의 패키지**: 배경 PNG 3장 + `text_candidates.json` + `manifest.json` + `inputs/` snapshot.

**1차 POC 의 좁힘**:
- 출력은 *배경 이미지* 만, 텍스트 합성은 사람 손
- variant 3장 fixed 기본 (CLI flag `--variants` 로 override)
- gpt-image-2 한 엔진 (`yt_imager.engines.GptImage2Engine` import 재사용)
- medium quality 기본
- sequential 호출 (Claude CLI 1회 + gpt-image-2 3회 = ~70-130s)

**out of scope**:
- 한국어 타이포그래피 자동 합성 (Pillow/PIL 후처리)
- A/B 자동 테스트, CTR 비교
- 1280×720 resize 후처리 (사람이 외부 도구에서 처리)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 분담 구조 | **AI=배경+텍스트 후보, 사람=합성** | 한국어 타이포그래피가 모델별로 약함. variant 사이의 텍스트 일관성을 보장하기 어려움. 사람이 합성하면 텍스트 정확도 100% + 폰트·자간 자유 |
| 입력 | **brief.json + script.md** 둘 다 | brief 는 후킹 메타정보 (proposed_title, hook, key_talking_points), script 는 실제 영상 톤 (H1, Scene 1 hook, style_tone). 두 소스 모두 텍스트 후보 풍부함과 prompt 정밀도에 기여 |
| 이미지 모델 | **OpenAI gpt-image-2** (Stage 5 와 동일) | Stage 5 의 `GptImage2Engine` 재사용 → 의존성 0 추가, 코드 중복 0. 9:16 / 16:9 / 1:1 native. 비용 ~$0.10/장 medium |
| 출력 사이즈 | **1536×1024 native** (16:9) | gpt-image-2 native 16:9. Pillow 후처리 의존 0. 사용자가 Photoshop 에서 1280×720 으로 어차피 조정 |
| variant 수 | **3장 fixed (`--variants` 로 override)** | 텍스트 후보와 함께 다양성 보장. 3장이 비용·다양성 균형. `--variants 5` 확장 가능 |
| variant 다양화 | **Claude CLI 가 컨셉 다른 prompt 3개 생성** | 1 LLM 호출 → 영어 image_prompt 3개 (예: A=인물 클로즈업, B=차트·수치, C=미니멀·은유). 각 prompt 로 gpt-image-2 1회씩 = 3 호출. 다양성 보장 + 추가 비용 0 (Claude CLI 무료) |
| 텍스트 후보 | **main_text 5 + sub_label 3 (카테고리 분리)** | main = 큰 메인 후킹, sub = 작은 라벨 (숫자·키워드 "경고 3가지"). Photoshop 에서 조합 자유. 카테고리 분리로 prompt 정밀도 + JSON 구조화 |
| LLM 호출 | **Claude CLI 1회** | 텍스트 후보 + image_prompt 3개를 한 응답으로 받음. 마커 추출 + JSON parse. Stage 4 패턴과 동일 |
| 엔진 추상화 | **`yt_imager.engines.GptImage2Engine` import 재사용** | yt_thumbnailer → yt_imager 단방향 의존. POC 단계 단순. 향후 ABC 진화하면 yt_thumbnailer 도 같이 갱신 |
| 캐싱 | **`yt_scraper.cache.Cache` + 별도 image bytes 디렉토리** | Stage 4/5 와 동일 패턴. DB blob 회피 → `data/stage7_cache/images/<sha256>.png` |
| 캐시 namespace 1 | `text_candidates_claude` 키 = `sha256(script_text + brief_json + prompt_template_version + variants)` | 같은 brief+script + 같은 prompt 템플릿 + 같은 variant 수 → 같은 텍스트 후보. variant 수가 image_prompt 수를 좌우하므로 캐시 키에 포함. 7일 TTL (Stage 4 와 동일) |
| 캐시 namespace 2 | `image_gpt_image_2` 키 = `sha256(model + quality + aspect_ratio + image_prompt)` | Stage 5 와 동일 키 함수. 단 별도 DB 라 hit 분리 (의도적 — stage 별 독립 진화) |
| 캐시 TTL | **이미지 30일 / 텍스트 7일** | Stage 4·5 와 일관 |
| 부분 재생성 | **`--regenerate-images`** (텍스트 캐시 hit + 이미지만 강제 재호출) + **`--no-cache`** (전체) | 사람 검수 NG 케이스별 분기 |
| 사람 검수 | 단순 파일 검수 (PNG 열어 보고 OK/NG, NG 면 위 플래그) | Stage 1·2·3·4·5 와 일관 |
| 패키지 위치 | **`src/yt_thumbnailer/`** (CLI: `yt-thumbnailer`) | 다른 stage 의 `-er` suffix 컨벤션 일관 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-thumbnailer <brief_json_path> <script_md_path> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<brief_json_path>` | (필수) | Stage 1 `brief.json` 경로 |
| `<script_md_path>` | (필수) | Stage 2 `script.md` 경로 |
| `--output-dir DIR` | `output/stage7` | 결과 저장 위치 |
| `--variants N` | `3` | 생성할 이미지 variant 수 (Claude 가 그 수만큼 image_prompt 생성) |
| `--quality {low,medium,high,auto}` | `medium` | gpt-image-2 quality |
| `--engine NAME` | `gpt-image-2` | 향후 dispatch (현재는 gpt-image-2 만 구현) |
| `--no-cache` | (off) | text 후보·이미지 캐시 read·write 모두 skip |
| `--regenerate-images` | (off) | text 후보 캐시는 유지, 이미지만 강제 재호출 (캐시 write 는 정상) |
| `--cache-db PATH` | `data/stage7_cache.db` | 캐시 DB 경로 |

### 3.2 출력 (디렉토리 구조)

```
output/stage7/<safe_brief_id>/
├── thumbnails/
│   ├── thumbnail_v01_native.png        # 1536×1024, concept A
│   ├── thumbnail_v02_native.png        # 1536×1024, concept B
│   └── thumbnail_v03_native.png        # 1536×1024, concept C
├── text_candidates.json
├── manifest.json
└── inputs/
    ├── brief_snapshot.json
    └── script_snapshot.md
```

### 3.3 `text_candidates.json` 형식

```json
{
  "schema_version": "1.0",
  "brief_id": "주식-투자--20260508-083540",
  "main_text": [
    "7월에 폭락한다",
    "코스피 6,000, 위험합니다",
    "팔아야 할 시점입니다",
    "외국인이 먼저 팝니다",
    "지금 비중 줄이세요"
  ],
  "sub_label": [
    "경고 3가지",
    "7월 D-30",
    "긴급 점검"
  ]
}
```

### 3.4 `manifest.json` 형식

```json
{
  "schema_version": "1.0",
  "brief_id": "주식-투자--20260508-083540",
  "yt_thumbnailer_version": "0.1.0",
  "engine": "gpt-image-2",
  "model": "gpt-image-2",
  "quality": "medium",
  "aspect_ratio": "16:9",
  "size": "1536x1024",
  "variant_count": 3,
  "generated_at": "2026-05-09T...Z",
  "text_candidates": {
    "from_cache": false,
    "elapsed_s": 8.2,
    "prompt_template_version": "v1"
  },
  "thumbnails": [
    {
      "variant_idx": 1,
      "filename": "thumbnail_v01_native.png",
      "concept_label": "person-closeup",
      "image_prompt": "A close-up portrait of ...",
      "prompt_hash": "sha256:...",
      "cache_hit": false,
      "retry_count": 0,
      "elapsed_s": 55.0,
      "bytes": 2176968
    }
  ],
  "totals": {
    "cache_hits_text": 0,
    "cache_hits_image": 0,
    "retries": 0,
    "elapsed_s": 175.4,
    "estimated_cost_usd": 0.30
  }
}
```

## 4. 데이터 플로우

```
[Stage 1 brief.json]                [Stage 2 script.md]
        │                                   │
        └────────────┬──────────────────────┘
                     ▼
            [load.py 로드 + 검증]
                     │
                     ▼
        [text_candidates 캐시 lookup]
        key = sha256(script + brief + prompt_tpl_ver)
                     │
              ┌──────┴───────┐
              hit            miss
              │               │
              │       [Claude CLI 1회 호출]
              │       → main_text 5
              │       → sub_label 3
              │       → image_prompt 3개 (영어, concept 라벨)
              │       → 마커 추출 + JSON parse
              │       → 형식 검증 → retry 1회
              │       → 캐시 저장
              │               │
              └──────┬────────┘
                     ▼
        [variant N개 sequential 처리]
                     │
                     ▼
        [image 캐시 lookup]
        key = sha256(model + quality + aspect + prompt)
                     │
              ┌──────┴───────┐
              hit            miss
              │               │
        [디스크 PNG    [GptImage2Engine.generate()
         재사용]         → 캐시 저장
              │           → retry 1회]
              │               │
              └──────┬────────┘
                     ▼
        [output.py 저장]
        thumbnails/*.png
        text_candidates.json
        manifest.json
        inputs/{brief,script}_snapshot
```

## 5. 모듈 구조

```
src/yt_thumbnailer/
├── __init__.py                 # __version__
├── config.py                   # VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 기본값, 비용 단가, brief_id sanitize 패턴, prompt_template_version
├── load.py                     # BriefDoc + ScriptDoc dataclass + load_brief / load_script (BriefLoadError, ScriptLoadError)
├── prompts/
│   ├── system.md               # Claude CLI 시스템 프롬프트 (역할, JSON 형식 제약, 마커 규칙)
│   └── user.tmpl               # 변수 치환 템플릿 ({{brief}}, {{script}}, {{variants}})
├── generate_text.py            # Claude CLI 호출 → main_text + sub_label + image_prompts JSON 파싱 + 형식 검증 + retry 1회 (TextGenerationError)
├── generate_images.py          # 3 prompts 받아 GptImage2Engine 으로 sequential 호출 (캐시 + retry 1회) (ImageGenerationError 재export)
├── output.py                   # save_thumbnail (PNG) + save_text_candidates (JSON) + save_manifest + snapshot inputs
└── cli.py                      # entry: yt-thumbnailer. argparse + 오케스트레이션 + exit code 분기
```

**책임 분리**: `load.py` 는 검증만, `generate_text.py` 는 LLM 호출만, `generate_images.py` 는 이미지만, `output.py` 는 파일 시스템만. 각 모듈이 한 가지만 함.

**의존**:
- `yt_imager.engines.openai_gpt_image_2.GptImage2Engine`
- `yt_imager.engines.base.ImageGenerationError`
- `yt_scraper.cache.Cache`
- `claude` CLI (subprocess)

## 6. 사람 검수 흐름 (NG 케이스별)

| 상황 | 명령 | 동작 |
|---|---|---|
| 결과 OK | end | (사람이 Photoshop 으로) |
| 텍스트 OK, 이미지 NG | `yt-thumbnailer ... --regenerate-images` | text 후보 캐시 hit, image 캐시는 무시하고 강제 재호출 (image 결과는 새 캐시에 write) |
| 텍스트도 NG | `yt-thumbnailer ... --no-cache` | text·image 모두 read·write skip 강제 재호출 |
| variant 부족 (3 → 5) | `yt-thumbnailer ... --variants 5` | text 캐시 키에 variants 가 포함되어 있어 자동 miss → 새 5개 prompt 생성 → image 5장 신규 |

**참고**: `--regenerate-images` 와 `--no-cache` 는 의미가 다르다. 같이 쓸 일이 없다 (`--no-cache` 가 더 강한 옵션이라 같이 쓰면 `--regenerate-images` 의도가 묻힌다). 사용자가 둘 다 켜면 `--no-cache` 가 우선 적용된다고 CLI 가 명시.

## 7. 에러 처리

| 단계 | 실패 시 |
|---|---|
| brief.json 없음 / 파싱 실패 / 필수 필드 누락 | exit 1, 명확한 메시지 (`BriefLoadError`) |
| script.md 없음 / 헤더 주석 누락 | exit 1 (`ScriptLoadError`) |
| `OPENAI_API_KEY` 누락 | exit 1 (Stage 5 와 동일 메시지) |
| `claude` CLI PATH 부재 | exit 1 (Stage 1/4 와 동일 메시지) |
| Claude CLI 호출 (마커 누락 / JSON parse 실패 / 형식 검증 실패) | 통합 retry 1회 → 두 번째도 실패면 exit 2 |
| gpt-image-2 호출 (`ImageGenerationError`: rate limit / 5xx / timeout / 4xx) | 통합 retry 1회 (1초 backoff) → 두 번째도 실패면 exit 2 |
| 부분 실패 (3장 중 N장 성공) | manifest 에 fail entry 기록 + exit 0. 성공한 것 보존, 사용자가 `--regenerate-images` 로 재시도 가능 |

## 8. 테스트 전략

| 영역 | 도구 / 모킹 | 목표 PASS |
|---|---|---|
| `test_config.py` | sanity (상수, 캐시 경로, prompt_template_version) | 5–8 |
| `test_load.py` | pytest fixture (mini brief.json + mini script.md) | 8–10 |
| `test_generate_text.py` | claude CLI subprocess mock + 마커 추출 + JSON parse + retry | 8–10 |
| `test_generate_images.py` | `GptImage2Engine` stub + 캐시 hit/miss + retry + 부분 실패 | 10–12 |
| `test_output.py` | `tmp_path` + thumbnail PNG / text_candidates JSON / manifest 저장 | 6–8 |
| `test_cli.py` | argparse + parse_variants + main exit code 분기 | 8–10 |
| `test_e2e.py` | claude + OpenAI client 만 mock, 전체 파이프라인 | 5–7 |
| **총** |  | **~50–65 PASS** |

**Fixture 재사용**: `tests/test_imager/fixtures/png_sample.png` (1×1 PNG) 가 이미 있음 — Stage 5 fixture 그대로 import.

## 9. 비용 추정

| 시나리오 | gpt-image-2 비용 | Claude CLI |
|---|---|---|
| 기본 (3장 medium) | **$0.30/사이클** | 무료 (구독) |
| `--variants 5` (medium) | $0.50 | 무료 |
| `--quality high` (3장) | $1.05 | 무료 |
| 전 캐시 hit | $0 | $0 |

## 10. 패키지 / 진입점 / 환경변수

- **패키지**: `src/yt_thumbnailer/`
- **CLI 진입점**: `yt-thumbnailer` (pyproject.toml `project.scripts` 추가)
- **환경변수**: `OPENAI_API_KEY` (gpt-image-2 호출, .env 자동 로드)
- **외부 도구**: `claude` CLI (subprocess) — Stage 1/2/4 와 동일

## 11. 다음 단계 (out of scope)

- **Stage 6 (조립)**: Remotion / FFmpeg 가 audio + scenes/*.png 합성 시 썸네일은 별도 (YouTube 업로드 시 따로 첨부).
- **Stage 8 (업로드)**: YouTube Data API videos.insert 호출 시 thumbnail.set 으로 업로드. 본 패키지 산출물 그대로 사용 가능.
- **자동 텍스트 합성 (확장)**: Pillow 로 한국어 타이포그래피 자동화 검토. 폰트 라이센스, 자간/줄간격, 그림자/외곽선 등 처리 → 별도 sub-project 검토.
- **A/B 자동 테스트**: 같은 brief 로 thumbnail variant 여러 개 → 업로드 후 CTR 비교. 본 패키지가 variant 출력은 이미 지원, 업로드·메트릭 수집은 Stage 8 이후.
