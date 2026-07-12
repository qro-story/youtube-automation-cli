import { createSignal, getOwner, onCleanup } from "solid-js";

import { api } from "@/api/commands";
import { onActivitySnapshot, onStageEvent } from "@/api/events";
import type {
  ActivitySnapshot,
  Run,
  SpawnStageRunInput,
  StageEvent,
  StageRun,
} from "@/api/types";

export interface ActivityEntry {
  ts: number;
  stage: string;
  status: string;
  payload: StageEvent | ActivitySnapshot;
  source: "event" | "snapshot";
}

export function createRunsStore() {
  const [recentRuns, setRecentRuns] = createSignal<Run[]>([]);
  const [activeStageRuns, setActiveStageRuns] = createSignal<StageRun[]>([]);
  const [activity, setActivity] = createSignal<ActivityEntry[]>([]);

  async function refresh() {
    setRecentRuns(await api.listRecentRuns(50));
  }

  async function loadStageRuns(runId: number) {
    setActiveStageRuns(await api.listStageRuns(runId));
  }

  async function syncRun(runId: number) {
    await Promise.all([refresh(), loadStageRuns(runId)]);
  }

  async function spawnStageRun(input: SpawnStageRunInput) {
    const stageRunId = await api.spawnStageRun(input);
    await syncRun(input.run_id);
    return stageRunId;
  }

  function pushActivity(e: ActivityEntry) {
    setActivity((prev) => [e, ...prev].slice(0, 200));
  }

  let unlistenStage: (() => void) | null = null;
  let unlistenSnap: (() => void) | null = null;

  async function attach() {
    detach(); // idempotent — clear any previous listeners before re-subscribing
    unlistenStage = await onStageEvent((ev) => {
      pushActivity({
        ts: Date.now(),
        stage: (ev.stage as string) ?? "?",
        status: (ev.event as string) ?? "?",
        payload: ev,
        source: "event",
      });
      const runId = typeof ev.run_id === "number" ? ev.run_id : null;
      if (runId != null) void syncRun(runId);
    });
    unlistenSnap = await onActivitySnapshot((snap) => {
      for (const s of snap) {
        pushActivity({
          ts:
            (s.ended_at ?? s.started_at ?? Math.floor(Date.now() / 1000)) *
            1000,
          stage: s.stage,
          status: s.status,
          payload: s,
          source: "snapshot",
        });
      }
    });
  }

  function detach() {
    unlistenStage?.();
    unlistenSnap?.();
  }

  // onCleanup requires a reactive owner; skip when called outside (e.g. test factories)
  if (getOwner()) onCleanup(detach);

  return {
    recentRuns,
    activeStageRuns,
    activity,
    refresh,
    loadStageRuns,
    syncRun,
    spawnStageRun,
    attach,
    detach,
  };
}

export type RunsStore = ReturnType<typeof createRunsStore>;
