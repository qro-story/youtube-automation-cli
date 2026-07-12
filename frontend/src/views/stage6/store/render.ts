import { createSignal } from "solid-js";

import { api } from "@/api/commands";
import type {
  DependencyStatus,
  RecentStageAsset,
  StageEvent,
} from "@/api/types";
import {
  parseRenderEvent,
  type RenderProgressState,
} from "../lib/parseRenderEvent";

export function createRenderStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [imagePacks, setImagePacks] = createSignal<RecentStageAsset[]>([]);
  const [audioPacks, setAudioPacks] = createSignal<RecentStageAsset[]>([]);
  const [finals, setFinals] = createSignal<RecentStageAsset[]>([]);
  const [dependencies, setDependencies] = createSignal<DependencyStatus | null>(
    null,
  );
  const [progress, setProgress] = createSignal<RenderProgressState>({
    percent: 0,
    currentPhase: "prepare_props",
    message: "",
  });
  const [activeStageRunId, setActiveStageRunId] = createSignal<number | null>(
    null,
  );

  async function refresh() {
    const currentProjectId = projectId();
    const [nextImagePacks, nextAudioPacks, nextFinals, deps] =
      await Promise.all([
        api.listRecentImagePacks(5, currentProjectId),
        api.listRecentAudioPacks(5, currentProjectId),
        api.listRecentFinals(5, currentProjectId),
        api.checkDependencies(),
      ]);
    setImagePacks(nextImagePacks);
    setAudioPacks(nextAudioPacks);
    setFinals(nextFinals);
    setDependencies(deps);
  }

  function acceptEvent(ev: StageEvent) {
    if (ev.stage !== "editor") return;
    const active = activeStageRunId();
    if (active == null || ev.stage_run_id !== active) return;
    setProgress(parseRenderEvent(ev));
  }

  function beginRun(stageRunId: number) {
    setActiveStageRunId(stageRunId);
    setProgress({ percent: 0, currentPhase: "prepare_props", message: "" });
  }

  function completeRun() {
    setActiveStageRunId(null);
  }

  return {
    imagePacks,
    audioPacks,
    finals,
    dependencies,
    progress,
    activeStageRunId,
    refresh,
    acceptEvent,
    beginRun,
    completeRun,
  };
}

export type RenderStore = ReturnType<typeof createRenderStore>;
