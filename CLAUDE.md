# youtube-automation — 프로젝트 가이드 (CLAUDE.md)

이 저장소는 YouTube 영상 자동화 파이프라인을 **stage 단위로 분리된 모듈**로 구성한다. 각 stage 는 `src/` 하위에 자체 폴더로 존재하며, 한 stage 의 책임 범위 안에서만 코드를 가진다.

## 디렉토리 레이아웃

```
src/
├── yt_scraper/       # Stage 0 — 키워드 기반 바이럴 후보 영상 크롤링
├── yt_benchmarker/   # Stage 1 — 후보 영상 분석 → brief 생성
├── yt_scriptwriter/  # Stage 2 — brief → 씬 단위 한국어 대본 생성
│   └── ...           # Stage 3 이후는 추가될 때마다 폴더가 늘어남
```

상위 docs/spec 은 `docs/` 하위에 두고, stage 코드 자체에 대한 설명은 각 stage 폴더 README 에 둔다.

---

## 규칙 1 — 각 stage 폴더는 README.md 를 가진다

`src/<stage_package>/` 디렉토리마다 **반드시 `README.md` 가 존재해야 한다.** 이 README 는 해당 stage 의 "사용 설명서이자 구조 설명서" 역할을 한다.

각 README 에는 최소한 다음 항목이 포함되어야 한다:

1. **Stage 번호와 한 줄 정의** — 이 stage 가 파이프라인 안에서 무엇을 입력받아 무엇을 내보내는지.
2. **입출력 계약** — 입력 파일/포맷, 출력 파일/포맷, 의존 환경변수.
3. **모듈 구조** — 폴더 안의 주요 파일들이 무슨 역할인지 (cli, config, prompts, render 등).
4. **실행 방법** — CLI 진입점, 대표 명령어 예시.
5. **현재 상태/제약** — 알려진 한계, 다음 stage 와의 인터페이스, 미구현 항목.

신규 stage 폴더를 만들 때 README.md 가 비어 있거나 누락되어 있다면, 그 stage 는 "완료"라고 부르지 않는다.

---

## 규칙 2 — 개발 중 특이사항이 생기면 해당 stage README 도 함께 업데이트한다

stage 의 동작·인터페이스·구조에 영향을 주는 변경이 일어나면, **그 변경을 만든 동일한 작업 단위(같은 PR / 같은 커밋 묶음) 안에서** 해당 stage 폴더의 README.md 도 같이 갱신한다.

업데이트 대상이 되는 "특이사항" 예시:

- 입출력 스키마/포맷 변경 (필드 추가·삭제·이름 변경)
- CLI 플래그 추가·제거·기본값 변경
- 새 환경변수 도입 또는 기존 환경변수 의미 변경
- 모듈 구조 변경 (파일 분리/통합, 새 서브패키지 추가)
- 외부 API/모델 의존성 교체 (예: 다른 LLM, 다른 TTS 엔진)
- 알려진 한계·우회 처리(workaround)·임시 fallback 추가
- 다음 stage 와의 인터페이스 변경

반대로, README 갱신이 필요 없는 경우: 내부 리팩터링·테스트 보강·주석 정리 등 외부에서 관찰되는 동작이 바뀌지 않는 변경.

> 코드와 README 가 어긋난 상태로 stage 작업을 마무리하지 않는다. 코드만 고치고 README 를 미루는 건 **그 stage 를 부분만 끝낸 것**으로 본다.

---

## 규칙 3 — squash merge 본문은 git log 의 영구 기록임을 전제로 짧게 쓴다

PR 을 squash merge 할 때 GitHub 의 default (모든 commit 메시지를 합치거나 PR body 를 통째로 박는 것) 를 그대로 쓰지 않는다. squash 후의 commit message 는 main 의 `git log` 에 영원히 남는다. 자세한 컨텍스트는 PR URL 에 그대로 남으니, commit body 에서 같은 내용을 다시 중복하지 않는다.

squash merge 메시지를 새로 만들거나 갱신할 때 다음을 충족한다.

### Title
- **70자 이하**, Conventional Commits 포맷 (`<type>(<scope>): <subject>`).
- 영어 prefix + 한국어 subject 허용 (예: `feat: macOS Tauri v2 backend foundation (UI deferred)`).
- 끝에 PR 번호 같은 잡음 X. Refs 는 body 에서 처리한다.

### Body 구조 (필수 5 블록, 이 순서)
1. **한 문단 요약** — 이 PR 이 무엇을 묶었는지 1~3 문장 한국어.
2. **주요 구성** — bullet list, 모듈/영역 단위 (`yt_common — ...`, `src-tauri/ — ...`). 파일 단위까지 내려가지 말 것.
3. **검증** — pytest / cargo / coverage 등 *숫자가 있는* 결과만. "통과했음" 같은 모호한 문장 X.
4. **Carry-over** (있을 때만) — 다음 plan 으로 넘기는 documented issue. 우선순위(P1/P2/P3) 와 한 줄 요약만.
5. **Refs** — `Refs: #N`, `Plan: <path>`, `Design: <path>` 만.

### 금지 항목
- 모든 commit 메시지를 bullet 로 나열 — PR commits tab 에 다 있음.
- `Plan Completion N/N` 같은 task 카운트 — plan 파일에 있음.
- `Pre-Landing Review N issues` 전체 목록 — PR review tab 에 있음.
- Fixed before merge 의 commit hash — `git log` 로 추적 가능, 본문엔 카테고리만.
- 이모지 (사용자가 명시 요청한 경우 제외).
- `🤖 Generated with [Claude Code]` trailer — squash 본문에서는 의미 없음 (GitHub 가 author 자동 추적).

### 적용
- **GitHub UI**: "Squash and merge" → editor 에서 title/body 를 위 규칙대로 다듬은 뒤 확정.
- **CLI**: `gh pr merge <N> --squash --subject "..." --body-file -` 로 stdin 입력.

> 코드만 머지하고 squash 본문을 default 그대로 두는 건 git log 정리를 미룬 셈이다. 머지 직전 항상 본문을 위 규칙으로 다듬는다.

---

## 운영 메모

- 패키지 매니저/실행 환경: 프로젝트 루트의 `.venv/` 를 사용한다 (`.gitignore` 등록 완료).
- pipeline roadmap, stage별 진행 상태, fallback 관찰 등은 `docs/` 와 메모리에 별도로 관리된다 — README 와 중복으로 옮겨 적지 말고, README 는 "이 stage 의 현재 동작" 만 기술한다.
