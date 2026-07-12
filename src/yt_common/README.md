# yt_common — 공통 유틸리티

Stage 0~7 의 모든 `yt_*` 패키지가 import 하는 공유 라이브러리. 단독으로 실행되는 CLI 가 아님.

## 모듈

- `dotenv_loader.py` — `load_project_env()`. cwd 부모를 거슬러 .env 를 찾고 로드. Tauri GUI 가 다른 cwd 로 launch 해도 같은 .env 발견.
- `protocol.py` — stdout JSON-line 이벤트 emitter. `emit_started`, `emit_progress`, `emit_cost`, `emit_output_saved`, `emit_retry`, `emit_completed`. Tauri 가 line-by-line 파싱.
- `channel_context.py` — Tauri backend 가 `output/channel_contexts/*.json` 으로 저장한 ChannelContext snapshot 을 로드하고, Stage 1/2/7 prompt 에 넣을 compact guidance block 으로 렌더.

## 사용

```python
from yt_common.dotenv_loader import load_project_env
from yt_common.channel_context import load_channel_context, render_channel_context_block
from yt_common.protocol import emit_started, emit_completed, emit_progress

def render_stage_prompt(channel_context_path):
    channel_context = load_channel_context(channel_context_path)
    return render_channel_context_block(channel_context, stage="scriptwriter")

def main(run_id, stage_run_id):
    load_project_env()
    emit_started(stage="scraper", run_id=run_id, stage_run_id=stage_run_id)
    try:
        # ...
        emit_completed(stage_run_id=stage_run_id, status="completed",
                       total_cost_cents=total)
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled",
                       partial=True)
```

## 계약

- 모든 stage CLI 의 `stdout` 은 valid JSON line 만. 사람-친화 로그는 `stderr`.
- 비-JSON line 은 protocol violation — Tauri 가 warning 로그 후 skip.
- `output_saved.file_path` 는 CLI 가 저장한 artifact 경로다. Tauri 는 해당 `stage_run_id` 의 stage 를 DB 에서 조회한 뒤 `output/` 하위 allowlist 안의 text artifact 만 snapshot 으로 읽고, 경계 밖 path 는 event JSON 만 저장한다.
- `channel_context.py` 는 DB 를 직접 읽지 않는다. v1 에서 app.db source-of-truth resolver 는 Tauri backend 에 있고, Python stage 는 `--channel-context PATH` 로 받은 JSON snapshot 만 소비한다. `--channel` slug 는 CLI 호환용으로 받되 snapshot 이 없으면 기존 동작처럼 channel guidance 없이 실행한다.
- 새 이벤트 타입을 추가할 때 `SCHEMA_VERSION` 을 올리고 Tauri Rust 의 `cost.rs` 등 consumer 도 동시에 갱신.
