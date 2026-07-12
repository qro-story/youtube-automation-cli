import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { api } from "@/api/commands";
import { onStageEvent } from "@/api/events";
import type { RecentStageAsset } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick, StageRunNotice } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  runIdFromAssets,
  thumbnailManifestPath,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { ThumbnailReview } from "./ThumbnailReview";
import { createThumbnailerStore } from "./store/thumbnailer";

interface Props {
  projectId: number;
}

export function Stage7Canvas(props: Props) {
  const app = useApp();
  const store = createThumbnailerStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 7);
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(null);
  const [activeStageRunId, setActiveStageRunId] = createSignal<number | null>(
    null,
  );
  const [generating, setGenerating] = createSignal(false);
  const [progressPercent, setProgressPercent] = createSignal<number | null>(
    null,
  );
  const [progressMessage, setProgressMessage] =
    createSignal("썸네일 생성 준비 중");
  const run = createMemo(() =>
    currentRunForProject(app.runs.recentRuns(), props.projectId),
  );
  const runId = createMemo(
    () =>
      run()?.id ??
      runIdFromAssets(
        initial?.brief,
        initial?.script,
        selected(),
        store.briefs()[0],
        store.scripts()[0],
        store.thumbnailPacks()[0],
      ),
  );
  let unlistenStageEvents: (() => void) | undefined;

  onCleanup(() => {
    unlistenStageEvents?.();
  });

  async function loadThumbnailPack(stageRunId?: number) {
    await store.refresh();
    const asset =
      stageRunId != null
        ? (store
            .thumbnailPacks()
            .find((item) => item.stage_run_id === stageRunId) ?? null)
        : (store.thumbnailPacks()[0] ?? null);
    if (!asset) return false;
    const canonicalAsset = {
      ...asset,
      file_path: thumbnailManifestPath(asset.file_path),
    };
    setSelected(canonicalAsset);
    await store.load(canonicalAsset);
    return true;
  }

  async function isCurrentThumbnailRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "thumbnailer",
    );
  }

  async function completeThumbnailRun(stageRunId: number) {
    if (!(await isCurrentThumbnailRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressPercent(100);
    await app.runs.refresh();
    const loaded = await loadThumbnailPack(stageRunId);
    if (loaded) setSheetOpen(false);
  }

  async function syncRunningThumbnailRun() {
    const currentRunId = runId();
    if (currentRunId == null || store.pack()) return;
    const stageRuns = await api.listStageRuns(currentRunId);
    const rows = stageRuns
      .filter((item) => item.stage === "thumbnailer")
      .sort((a, b) => b.id - a.id);
    const running = rows.find((item) => item.status === "running");
    if (running) {
      setActiveStageRunId(running.id);
      setGenerating(true);
      setSheetOpen(false);
      setProgressMessage("실행 중인 썸네일 생성 작업을 추적하고 있습니다.");
      return;
    }
    const completed = rows.find((item) => item.status === "completed");
    if (completed) await completeThumbnailRun(completed.id);
  }

  onMount(async () => {
    await Promise.all([store.refresh(), app.runs.refresh()]);
    unlistenStageEvents = await onStageEvent(async (ev) => {
      const stageRunId = Number(ev.stage_run_id);
      if (ev.stage === "thumbnailer" && ev.event === "started") {
        if (await isCurrentThumbnailRun(stageRunId)) {
          setActiveStageRunId(stageRunId);
          setGenerating(true);
          setSheetOpen(false);
          setProgressMessage(
            "텍스트 후보와 썸네일 이미지를 생성하고 있습니다.",
          );
        }
        return;
      }
      if (ev.stage === "thumbnailer" && ev.event === "progress") {
        if (
          activeStageRunId() == null ||
          activeStageRunId() === stageRunId ||
          (await isCurrentThumbnailRun(stageRunId))
        ) {
          setActiveStageRunId(stageRunId);
          setGenerating(true);
          setSheetOpen(false);
          const scene = typeof ev.scene === "number" ? ev.scene : null;
          const total = typeof ev.total === "number" ? ev.total : null;
          setProgressPercent(
            scene != null && total != null && total > 0
              ? (scene / total) * 100
              : null,
          );
          setProgressMessage(String(ev.message ?? progressMessage()));
        }
        return;
      }
      if (ev.event === "completed") await completeThumbnailRun(stageRunId);
    });

    if (!(await loadThumbnailPack())) {
      setSheetOpen(true);
      await syncRunningThumbnailRun();
    }
  });

  async function spawn(
    _brief: RecentStageAsset,
    _script: RecentStageAsset,
    args: string[],
  ) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    const stageRunId = await app.runs.spawnStageRun({
      run_id: currentRunId,
      stage: "thumbnailer",
      args,
    });
    setActiveStageRunId(stageRunId);
    setGenerating(true);
    setProgressPercent(null);
    setProgressMessage("텍스트 후보와 썸네일 이미지를 생성하고 있습니다.");
    setSheetOpen(false);
  }

  async function openExternal(path: string) {
    await api.openInExternal(path);
  }

  return (
    <>
      {generating() ? (
        <StageRunNotice
          stage="Stage 7 · Thumbnailer"
          title="썸네일 생성 중"
          message="선택한 brief와 script로 문구 후보와 16:9 썸네일 이미지를 만들고 있습니다."
          detail={progressMessage()}
          percent={progressPercent()}
        />
      ) : store.thumbnailPacks().length === 0 && !store.pack() ? (
        <EmptyBrick title="Stage 7 is ready">
          Select brief and script sources to generate thumbnail assets.
        </EmptyBrick>
      ) : (
        <ThumbnailReview
          pack={store.pack()}
          manifestPath={selected()?.file_path ?? ""}
          onRegenerate={() => setSheetOpen(true)}
          onOpenExternal={openExternal}
        />
      )}
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        briefs={store.briefs()}
        scripts={store.scripts()}
        initialBrief={initial?.brief}
        initialScript={initial?.script}
        disabled={runId() == null}
        onRun={spawn}
      />
    </>
  );
}
