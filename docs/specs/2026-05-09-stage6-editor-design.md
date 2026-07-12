# Stage 6 설계: 편집/조립 (`yt-editor`)

**작성일**: 2026-05-09
**상태**: Draft (사용자 검토 대기)
**범위**: YouTube 영상 제작 자동화 파이프라인의 6단계 — Stage 3 의 `audio.mp3` + `subtitles.srt` 와 Stage 5 의 `manifest.json` + `scenes/*.png` 를 입력으로 받아, Remotion 컴포지션으로 합성해 최종 `final.mp4` 1개를 생성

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

Stage 5 가 생성한 정지 PNG 들과 Stage 3 가 생성한 음성·자막을 **Remotion (React 기반 영상 합성 엔진)** 으로 합성해 시청 가능한 mp4 1개를 만든다. AI 가 프레임 단위로 영상을 생성하는 방식이 아니라 **이미 만들어진 정지 이미지에 코드로 움직임(애니메이션)을 부여하는** 자동화 채널 표준 패턴.

**1차 MVP 의 좁힘:**

- **합성기만** — Stage 6 는 자산 *생성* 이 아닌 *합성* 에 집중. AI 비디오 생성(Kling/Veo 등)은 본 spec 범위 외 (향후 Stage 5b 별도 sub-project 검토).
- **Ken Burns + crossfade + 자막 burn-in 애니** — 데쿠 채널 톤(인터뷰 + 사고 과정 중심 미드폼)에 맞는 "바이럴 톤" 최소 셋. 채널 브랜딩 풀세트(타이틀 카드/챕터 마커/CTA)는 본 spec 범위 외.
- **Remotion 한 엔진** — `ffmpeg-python` 폴백 없음. Stage 6 는 Remotion 전용. 다른 stage 의 ABC 패턴은 적용 안 함 (영상 합성 엔진을 동적으로 갈아끼울 일이 없음).
- **씬당 PNG 1장** — Stage 5 출력 그대로. 시각 다양성은 **"차원 1" — 한 PNG 에 여러 모션 phase 부여**로 확보 (Ken Burns 단계 분할, 부분 zoom/pan, 강조 오버레이, 마스크 reveal 등 조합). "차원 2"(씬당 PNG N장 입력)는 Stage 4/5 manifest 스키마 동시 확장이 필요해 본 spec 범위 외, 후속 사이클 검토.
- **BGM/효과음 없음** — voice + 자막만. 후속 사이클에서 `--bgm` 옵션 추가.

후속 단계(이 spec 범위 외):

- Stage 7: 썸네일 (별도 brainstorm → spec 사이클)
- Stage 8: 업로드 (OAuth — 자동화 제외)
- Stage 5b: image-to-video (Kling/Higgsfield/Veo 등으로 hook 인트로·강조 씬만 영상 클립화)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 합성 엔진 | **Remotion (React/TSX)** | 코드 정의 영상 → 한 번 템플릿 만들면 props 만 갈아끼우는 식으로 영상 N편 자동 생산. PNG·mp4 클립·코드 애니메이션 모두 한 캔버스에서 합성 가능 (`<Img>` / `<OffthreadVideo>` / `interpolate()`). FFmpeg `filter_complex` 보다 디자인 이터레이션 압도적 우위. 개인 사용자 무료 라이선스 |
| 인터페이스 | **Python `yt-editor` CLI → Node `remotion render` subprocess** | 다른 stage 와 entry point 일관 (Python `yt-*`). Python 이 manifest/srt/audio 를 읽어 props.json 생성 → `npx remotion render` 호출 → mp4 출력. CI/CD 에서 두 런타임 다 셋업 필요 |
| 출력 포맷 | **9:16 (1080×1920) 기본, `--aspect 16:9` 옵션 (1920×1080)** | Stage 5 PNG 가 9:16 (1024×1536) 이라 9:16 이 가장 깔끔. Shorts/Reels 멀티플랫폼 일관. 16:9 모드는 롱폼 옵션 |
| 16:9 모드 PNG 배치 | **Blur-fill** | 중앙은 PNG 원본 세로로 풀 채움, 좌우 빈 자리는 같은 PNG 의 확대+blur 본으로 채움. 요즘 자동화 영상 표준 패턴. letter-box 보다 자연스럽고 `<AbsoluteFill>` + filter `blur()` 한 줄로 구현 |
| 모션 셋 | **씬 내 다중 phase Ken Burns + 부분 zoom/pan + 강조 오버레이 + crossfade + 자막 슬라이드인** | 한 PNG 에 시간대별로 다른 모션 phase 부여 (예: 0-3s 전체샷 → 3-6s 우상단 zoom → 6-10s 좌하단 pan). 도형/하이라이트 박스 등 강조 오버레이를 Remotion 컴포넌트로 코드 정의. 씬 전환 crossfade, 자막은 SRT timing 으로 fade/slide-in. 모두 PNG 위에 얹는 방식이라 Stage 5 결과물의 시각적 베이스 100% 보존. 자동화 채널 표준 "차원 1" 패턴 |
| 자막 처리 | **Burn-in + SRT 동봉** | Remotion 자막 컴포넌트로 영상 픽셀에 직접 그림 → 채널 톤·폰트·애니메이션 통제. 동시에 Stage 3 의 `subtitles.srt` 를 Stage 6 출력 폴더에도 복사 → Stage 8 업로드 시 YouTube 자막 트랙으로 첨부 가능 (SEO/접근성) |
| 씬 timing 결정 | **audio 실측 길이 × `scene_durations` 비율 분배** | Stage 3 meta.json 의 `scene_durations` 는 예측치. `target_length_s` 와 실제 audio 길이가 다를 수 있어, audio 실제 duration × `scene_durations[i] / sum(scene_durations)` 로 보정. 자막은 SRT 의 정확한 timing 을 따로 사용하므로 영상 ↔ 음성 ↔ 자막 동기는 깨지지 않음 |
| 자막 timing | **SRT 그대로 사용** | Stage 3 가 Whisper forced alignment 로 만든 SRT 의 segment 시간을 그대로 자막 컴포넌트의 `from`/`durationInFrames` 로 변환 |
| 캐시 | **없음 (이번 사이클 한정)** | 영상 렌더는 deterministic 하지만 한 입력 → 한 mp4 라 Stage 5 의 씬별 캐시처럼 partial 효율이 작음. 강제 재실행은 그냥 다시 호출. `--scenes` 같은 부분 렌더는 후속 |
| BGM | **본 spec 범위 외** | 음원 라이선스/볼륨 밸런싱 별도 이슈. 후속 사이클에 `--bgm path.mp3 --bgm-volume 0.15` 옵션 추가 |
| 비디오 클립 입력 | **본 spec 범위 외** | 1차 MVP 는 PNG 만. Remotion 컴포지션 자체는 `<OffthreadVideo>` 로 mp4 입력도 받을 수 있게 *타입* 은 열어두지만, MVP 는 PNG 케이스만 구현 |
| 패키지 위치 | **`src/yt_editor/` (CLI: `yt-editor`)** + **`remotion/`** (Node 프로젝트) | Python 은 다른 stage 와 일관 (`-er` suffix). Remotion 은 모노레포 루트에 별도 디렉토리로 분리 — Python 패키지 안에 섞으면 Node 의존성/빌드 산출물이 Python 패키지에 침범 |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-editor <stage5_dir> [OPTIONS]
```

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `<stage5_dir>` | (필수) | Stage 5 출력 디렉토리 (예: `output/stage5/<safe_brief_id>/`). 그 안의 `manifest.json` + `scenes/*.png` 를 읽음 |
| `--stage3-dir DIR` | `output/stage3/<safe_brief_id>` | Stage 3 출력 디렉토리. `audio.mp3`, `subtitles.srt`, `meta.json` 을 읽음. 기본값은 `manifest.json` 의 `brief_id` 로 자동 계산 |
| `--output-dir DIR` | `output/stage6` | 결과 저장 위치 |
| `--aspect {9:16,16:9}` | `9:16` | 출력 종횡비. 16:9 시 blur-fill 자동 적용 |
| `--fps N` | `30` | 출력 프레임레이트 |
| `--quality {draft,final}` | `final` | `draft` = 720p + low CRF (빠른 미리보기), `final` = 1080p + 권장 CRF |
| `--no-burn-in` | (off) | 자막 burn-in 끄기. 영상에 자막 그리지 않음. SRT 동봉만 |
| `--remotion-dir DIR` | `remotion/` | Remotion 프로젝트 루트 (npm install 위치) |

### 3.2 입력 파일 계약

**Stage 5 (필수)**
```
<stage5_dir>/
├── manifest.json           # brief_id, scenes[].filename, scene_count
└── scenes/
    └── scene_NN.png        # 씬당 1장 (PNG, 9:16)
```

**Stage 3 (필수)**
```
<stage3_dir>/
├── audio.mp3               # 전체 음성
├── subtitles.srt           # Whisper alignment SRT
└── meta.json               # scene_count, scene_durations[], target_length_s
```

**일관성 검증**:
- `stage5/manifest.json::scene_count` == `stage3/meta.json::scene_count` (불일치 시 `Stage6InputError` exit 2)
- `stage5/manifest.json::brief_id` == `stage3/meta.json::brief_id` (불일치 시 경고, exit 0)
- `len(stage5/scenes/*.png)` == `manifest.json::scene_count`

### 3.3 출력 (디렉토리 구조)

```
output/stage6/<safe_brief_id>/
├── final.mp4               # 최종 영상 (9:16 또는 16:9, h264, 1080p 기본)
├── subtitles.srt           # Stage 3 SRT 그대로 복사
├── meta.json               # 렌더 메타 (입력 hash, fps, aspect, duration_s, render_elapsed_s 등)
└── inputs/
    ├── manifest_snapshot.json   # Stage 5 manifest 스냅샷
    ├── stage3_meta_snapshot.json
    └── props_snapshot.json      # Remotion 으로 넘긴 props 그대로
```

### 3.4 stdout / stderr / exit code

- **stdout**: 입력 파일 검증 라인, 씬 timing 계산 표, `npx remotion render` 진행, 저장 경로
- **stderr**: 입력 불일치 경고, Remotion 렌더 에러 메시지
- **exit 0**: 정상
- **exit 2**: 입력 검증 실패, 의존성 누락(npm/node), Remotion 렌더 실패

## 4. 모듈 구조

```
src/yt_editor/
├── __init__.py
├── cli.py            # entry point: yt-editor. argparse + 오케스트레이션
├── config.py         # VERSION, 기본 fps/quality/aspect, 출력 경로
├── inputs.py         # manifest.json/meta.json 로드 + 일관성 검증 (Stage6InputError)
├── timing.py         # audio 길이 + scene_durations → 씬별 (start_frame, duration_frames)
├── srt.py            # SRT 파싱 → segment 리스트 (자막 컴포넌트 props 용)
├── props.py          # Stage6Inputs → Remotion props.json 빌더
├── render.py         # subprocess wrapper for `npx remotion render`
└── output.py         # final.mp4 / subtitles.srt 복사 / meta.json / snapshots 저장

remotion/                       # Node 프로젝트 (모노레포 루트 별도 디렉토리)
├── package.json
├── tsconfig.json
├── remotion.config.ts
└── src/
    ├── index.ts                # registerRoot
    ├── Root.tsx                # Composition 등록 (id="MainVideo")
    ├── MainVideo.tsx           # 영상 컴포지션 (props 받음)
    ├── components/
    │   ├── SceneSequence.tsx   # 씬 1개 = PNG + 다중 phase 모션 + 강조 오버레이 + 자막
    │   ├── KenBurnsImage.tsx   # phase 배열 받아 interpolate() 로 zoom/pan 단계 합성
    │   ├── BlurFillBackground.tsx  # 16:9 모드 blur-fill 좌우
    │   ├── HighlightOverlay.tsx    # 강조 박스/화살표/하이라이트 (props 로 위치·timing 받음)
    │   └── AnimatedSubtitle.tsx    # SRT segment 단위 fade/slide-in
    └── types.ts                # MainVideoProps 타입 (scenes[].motionPhases[] 포함)
```

## 5. 데이터 흐름

```
[Python yt-editor]
  1. inputs.load_stage5(stage5_dir) → manifest, scene PNG 경로 리스트
  2. inputs.load_stage3(stage3_dir) → audio_path, srt_text, meta
  3. inputs.validate_consistency(manifest, meta) → 불일치 시 Stage6InputError
  4. timing.compute_scene_frames(audio_duration_s, scene_durations, fps)
       → [{idx, start_frame, duration_frames, image_path}]
  5. srt.parse(srt_text) → [{from_frame, duration_frames, text}]
  6. props.build(...) → props.json 디렉토리에 작성
  7. render.run_remotion(remotion_dir, props_path, output_path, aspect, quality)
       → subprocess: npx remotion render src/index.ts MainVideo final.mp4 \
                       --props=props.json --width=W --height=H --fps=30
  8. output.save_meta_and_snapshots(...)

[Remotion 측]
  - registerRoot(Root)
  - <Composition id="MainVideo" component={MainVideo} ... />
  - MainVideo({ scenes, audioPath, subtitles, aspect }):
      <AbsoluteFill>
        {aspect === "16:9" && <BlurFillBackground sceneAtFrame=... />}
        {scenes.map(scene =>
          <Sequence from={scene.startFrame} durationInFrames={scene.durationFrames}>
            <KenBurnsImage src={scene.imagePath} />
          </Sequence>
        )}
        {subtitles.map(seg =>
          <Sequence from={seg.fromFrame} durationInFrames={seg.durationFrames}>
            <AnimatedSubtitle text={seg.text} />
          </Sequence>
        )}
        <Audio src={audioPath} />
      </AbsoluteFill>
```

## 6. 씬 timing 계산 — 비율 분배

```
audio_duration_s = ffprobe(audio.mp3)        # 실측 (Python 측)
total_predicted = sum(meta.scene_durations)  # Stage 2 예측치 합
ratio_i = meta.scene_durations[i] / total_predicted
scene_seconds[i] = audio_duration_s * ratio_i

# 누적해서 frame 단위로 변환 (rounding 누적 오차 방지)
start_frame[0] = 0
end_frame[i] = round((cum_seconds_up_to_and_including_i) * fps)
duration_frames[i] = end_frame[i] - end_frame[i-1]   # (i==0 일 때 - start_frame[0])
```

→ 마지막 씬은 audio 끝과 정확히 맞음 (rounding 누적이 끝에서 흡수되도록 cumulative 방식). 씬 사이 1-2 frame 오차는 시청자가 인지 못 함.

## 7. 캐시·재시도

- **캐시 없음** (이번 MVP). Stage 6 출력 폴더에 같은 brief_id 결과가 이미 있으면 **그냥 덮어쓴다**. `--output-dir` override 로 회피 가능.
- **재시도 없음** (이번 MVP). Remotion 렌더 실패 시 즉시 exit 2 + 에러 출력. Chrome headless 가 일시적으로 실패해도 사용자가 다시 호출하면 됨. 다른 stage 와 달리 retry-1회 패턴 적용 안 함 (영상 렌더는 길고, 1회 실패 시 원인 진단이 더 중요).

## 8. 의존성 / 환경 검사

- **CLI 진입 시 검사**: `node --version`, `npx --version`, `ffprobe -version` 셋 다 PATH 에 있어야 함. 누락 시 명확한 메시지로 exit 2.
- **첫 실행 시**: `remotion/node_modules` 없으면 자동 `npm install` (사용자 알림 + 5-10분 대기 가능).
- **Chrome headless**: Remotion 이 자동 다운로드 (`remotion render` 첫 호출 시).
- `.env` 자동 로드 — 다른 stage 와 일관 (`load_dotenv()` CLI 진입점에서). 단, Stage 6 자체는 외부 API 호출 없음.

## 9. 에러 처리

| 에러 클래스 | 트리거 | exit | 사용자 메시지 |
|---|---|---|---|
| `Stage6InputError` | 입력 디렉토리 누락, 파일 누락, 일관성 검증 실패 | 2 | 어떤 파일이 빠졌는지·불일치인지 명시 |
| `RemotionEnvironmentError` | node/npx/ffprobe 누락 | 2 | 설치 안내 한 줄 + 검출된 버전 |
| `RemotionRenderError` | `npx remotion render` 비제로 종료 | 2 | stdout+stderr 마지막 50줄 표시 |

## 10. 테스트 전략

다른 stage 와 일관:

- **단위 테스트** (`tests/test_editor/`)
  - `inputs.py`: 정상 / scene_count 불일치 / 파일 누락 케이스
  - `timing.py`: 비율 분배 + 누적 rounding (씬 합 = audio 길이 ±1 frame)
  - `srt.py`: SRT 파싱 / 빈 SRT / 멀티라인 segment / 한국어 텍스트
  - `props.py`: 입력 → 예상 props.json shape (snapshot)
  - `render.py`: subprocess mock — 실 Remotion 호출 안 함

- **통합 테스트**
  - mini fixture: 2씬 PNG (1024×1536) + 5초 mp3 + 4 segment SRT → 실제 `npx remotion render` → mp4 길이 ±0.5s, 해상도 정확, 자막 burn-in 검증
  - CI 에서는 `npm install` + chrome 다운로드 시간 때문에 별도 job 또는 nightly

- **실 통합 검증**
  - Stage 5 의 주식-투자 6 씬 fixture + Stage 3 audio/SRT → 9:16 final.mp4 1개. 사람 검수: 모션·자막·동기 OK 확인.

## 11. 후속 작업 (본 spec 범위 외)

- BGM/효과음 트랙 (`--bgm` 옵션)
- 채널 브랜딩 풀세트 (타이틀 카드, 챕터 마커, CTA)
- 부분 렌더 (`--scenes` — Stage 5 와 비슷한 패턴)
- **차원 2 — 씬당 PNG N장 입력** (씬 안에서 시간차 컷, 동시 layer, variant 전환). Stage 4(prompt 다중화) + Stage 5(manifest schema 확장) 동시 변경 필요. 비용 N배.
- Stage 4 씬 세분화 권고 (현재 6 씬 → 12-20 씬으로 잘게 쪼개 시각 전환 빈도 ↑)
- Stage 5b 비디오 클립 입력 (`<OffthreadVideo>` 로 mp4 클립 합성)
- asyncio 또는 Lambda 분산 렌더로 속도 단축
- thumbnail (Stage 7) 을 hook 인트로에 활용

---

## 변경 영향

- 새 의존성: **Node.js + npm** (모노레포에 새 런타임 추가). CI 셋업 갱신 필요.
- 새 디렉토리: `src/yt_editor/`, `remotion/`.
- `pyproject.toml`: 새 entry point `yt-editor`.
- `.gitignore`: `remotion/node_modules/`, `remotion/out/`, `output/stage6/`.
- `docs/ARCHITECTURE.md`: Stage 6 상태 ✅ 완료로 갱신 (구현 후).
- `src/yt_imager/README.md` 의 "다음 stage" 메모는 정확 — 본 spec 변경 없이 호환.
