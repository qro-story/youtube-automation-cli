# yt_editor — Stage 6: 편집/조립

Stage 3 의 `audio.mp3` + `subtitles.srt` 와 Stage 5 의 `manifest.json` + `scenes/*.png` 를 입력으로, **Remotion (React 기반 영상 합성)** 으로 합쳐서 `final.mp4` 1개를 만든다. AI 가 프레임 단위로 영상을 만드는 게 아니라 **이미 만들어진 정지 PNG 에 코드로 움직임을 부여하는** 자동화 채널 표준 패턴.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | Stage 5 디렉토리 (`manifest.json` + `scenes/*.png`), Stage 3 디렉토리 (`audio.mp3` + `subtitles.srt` + `meta.json`) |
| **출력 디렉토리** | `output/stage6/<safe_brief_id>/` |
| **출력 파일** | `final.mp4`, `subtitles.srt` (Stage 3 그대로 복사), `meta.json`, `inputs/{manifest,stage3_meta,props}_snapshot.json` |
| **stdout** | JSON-line 프로토콜 이벤트 (`started`, `progress`, `output_saved`, `completed`) — Tauri 앱 / 파이프 소비용 |
| **stderr** | 입력 검증, 씬 timing, Remotion 전체 출력 (터미널 사용자용) |
| **외부 의존** | **Node 20+**, **npm**, **ffmpeg** (PATH). Remotion 은 첫 실행 시 자동 `npm install` (5-10분) + Chrome headless 자동 다운로드 |

## 모듈 구조

**Python (`src/yt_editor/`)**

```
yt_editor/
├── cli.py        # entry point: yt-editor. argparse + 오케스트레이션 + public/ 스테이징
├── config.py     # VERSION, fps/quality/aspect 기본값, Remotion 경로
├── inputs.py     # Stage 5/3 로드 + 일관성 검증 (Stage6InputError)
├── timing.py     # ffprobe(audio) × scene_durations → 씬별 frame
├── srt.py        # SRT → SubtitleSegment[] (frame 단위)
├── props.py      # 입력 + timing → Remotion props dict (다중 phase Ken Burns 기본값, quality→해상도)
├── render.py     # `npx remotion render --public-dir=...` subprocess + 환경 검사
└── output.py     # final.mp4 / SRT 복사 / meta / snapshots
```

**Node (`remotion/`)**

```
remotion/
├── package.json + tsconfig.json + remotion.config.ts
└── src/
    ├── index.ts            # registerRoot
    ├── Root.tsx            # <Composition id="MainVideo"> + calculateMetadata
    ├── MainVideo.tsx       # 씬 시퀀스 + 자막 시퀀스 + audio 트랙 (staticFile 로 로드)
    ├── types.ts
    └── components/
        ├── KenBurnsImage.tsx       # 다중 phase scale/translate (staticFile)
        ├── BlurFillBackground.tsx  # 16:9 좌우 blur 채움 (staticFile)
        ├── HighlightOverlay.tsx    # 강조 오버레이 placeholder (후속)
        ├── AnimatedSubtitle.tsx    # fade/slide-in 한국어 자막
        └── SceneSequence.tsx       # 씬 1개 = 배경 + Ken Burns + crossfade
```

## 실행 방법

```bash
# 기본 (9:16, 30fps, final 화질, burn-in)
yt-editor output/stage5/<safe_brief_id>/

# 16:9 가로
yt-editor output/stage5/<safe_brief_id>/ --aspect 16:9

# 빠른 미리보기 (720p, low CRF)
yt-editor output/stage5/<safe_brief_id>/ --quality draft

# 자막 burn-in 끄기 (SRT 동봉만)
yt-editor output/stage5/<safe_brief_id>/ --no-burn-in

# Stage 3 디렉토리 명시
yt-editor output/stage5/<id>/ --stage3-dir output/stage3/<id>/

# 출력 위치 / Remotion 위치 override
yt-editor output/stage5/<id>/ --output-dir ./tmp/v1 --remotion-dir ./remotion
```

CLI 주요 옵션:

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `stage5_dir` | (필수) | Stage 5 출력 디렉토리 |
| `--stage3-dir DIR` | `output/stage3/<safe_brief_id>` | Stage 3 출력 디렉토리 |
| `--output-dir DIR` | `output/stage6` | 결과 저장 위치 |
| `--aspect {9:16,16:9}` | `9:16` | 출력 종횡비 (16:9 자동 blur-fill) |
| `--fps N` | `30` | 프레임레이트 |
| `--quality {draft,final}` | `final` | draft=720p+빠름, final=1080p+권장 |
| `--no-burn-in` | (off) | 자막 burn-in 끔 |
| `--remotion-dir DIR` | `remotion/` | Remotion 프로젝트 루트 |
| `--run-id INT` | — | app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 Stage 5 출력 디렉토리 positional 입력을 사용. |

## stdout JSON-line 프로토콜

`yt-editor` 는 `yt_common.protocol` 을 통해 모든 이벤트를 stdout 에 JSON-line 으로 내보낸다. 터미널 사용자 전용 출력(진행 상황, Remotion raw output)은 **stderr** 로 이동했다.

| 이벤트 | 발생 시점 |
|---|---|
| `started` | CLI 진입 직후 |
| `progress` | 입력 로드 완료, Remotion 렌더 시작, Remotion % 진행마다 (중복 제거), 최종 완료 |
| `output_saved` | `final.mp4` 저장 후 (`output_id=0`, `output_type="video"`) |
| `completed` | 성공(status="completed") · 실패(status="failed") · 취소(status="cancelled") |

`render.py` 는 Remotion 의 stdout+stderr 를 한 채널로 병합해 라인 단위로 읽고, `(\d+)\s*%` 패턴을 찾으면 `emit_progress(stage="editor", scene=<pct>, total=100)` 를 호출한다. 같은 % 는 중복 emit 하지 않는다. Remotion 의 원본 출력은 그대로 stderr 로 pass-through 되어 터미널 사용자도 볼 수 있다.

## 현재 상태 / 제약

- **씬당 PNG 1장 fixed** — 시각 다양성은 차원 1(다중 phase Ken Burns + 강조 오버레이)로 확보. 씬당 PNG N장 입력은 후속 (Stage 4/5 manifest 동시 확장 필요).
- **다중 phase Ken Burns 기본값 1세트** — props builder 가 모든 씬에 동일한 2-phase 모션을 박아넣음. 후속에 LLM/휴리스틱으로 phase 다양화.
- **자막** — burn-in (한국어 폰트, fade/slide-in) + Stage 3 SRT 그대로 동봉.
- **씬 timing** — audio 실측 × `scene_durations` 비율 분배 (Stage 3 의 SRT 자체 timing 은 자막에만 사용).
- **재시도 / 캐시 없음** — 영상 렌더 실패 시 즉시 exit 2. 같은 brief_id 결과는 덮어쓴다.
- **BGM 없음** — voice + 자막만. 후속 사이클에 `--bgm` 옵션.
- **Node 20+ + npm + ffmpeg 필수** — 첫 실행 시 npm install 5-10분.
- **Asset staging** — Chromium 의 `file://` 보안 정책 우회를 위해 cli.py 가 PNG/audio 를 `<work_dir>/public/` 으로 hardlink 하고, `--public-dir` 로 Remotion 에 넘긴 뒤 컴포넌트는 `staticFile()` 로 로드. (Symlink 는 Remotion 의 serve-handler 가 보안상 404 처리하므로 hardlink 사용.)

## 다음 단계와의 관계

- Stage 7 (썸네일) → Stage 8 (업로드) 가 `final.mp4` + `subtitles.srt` + (썸네일 PNG) 를 한 폴더에서 가져갈 수 있게 디렉토리 구조 설계.
- Stage 5b (image-to-video) 가 추가되면 props builder 의 `motionPhases` 대신 `<OffthreadVideo>` mp4 클립을 한 트랙으로 끼워 넣는 식으로 확장 — 본 spec 의 `SceneProps` 타입에 옵셔널 `videoClipPath` 추가만 하면 됨.
