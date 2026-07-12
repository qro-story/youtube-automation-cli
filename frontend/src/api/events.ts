import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { ActivitySnapshot, StageEvent } from "./types";

/** stage CLI 한 줄을 받았을 때. payload 는 stdout_reader 가 stdin 한 줄을 그대로 전달 + stage_run_id 합쳐줌. */
export function onStageEvent(
  handler: (ev: StageEvent) => void,
): Promise<UnlistenFn> {
  return listen<StageEvent>("stage-event", (e) => handler(e.payload));
}

/** 7s 폴링이 보내주는 최근 stage_runs 스냅샷. external CLI 실행 반영용. */
export function onActivitySnapshot(
  handler: (snapshot: ActivitySnapshot[]) => void,
): Promise<UnlistenFn> {
  return listen<ActivitySnapshot[]>("activity-snapshot", (e) =>
    handler(e.payload),
  );
}
