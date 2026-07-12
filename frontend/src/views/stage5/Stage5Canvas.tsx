import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { api } from "@/api/commands";
import { onStageEvent } from "@/api/events";
import type { RecentStageAsset } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick, StageRunNotice } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  imageManifestPath,
  runIdFromAssets,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { ImageReview } from "./ImageReview";
import { createImagerStore } from "./store/imager";

interface Props {
  projectId: number;
}

export function Stage5Canvas(props: Props) {
  const app = useApp();
  const store = createImagerStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 5);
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
    createSignal("이미지 생성 준비 중");
  const run = createMemo(() =>
    currentRunForProject(app.runs.recentRuns(), props.projectId),
  );
  const runId = createMemo(
    () =>
      run()?.id ??
      runIdFromAssets(
        initial?.storyboard,
        selected(),
        store.storyboards()[0],
        store.imagePacks()[0],
      ),
  );
  let unlistenStageEvents: (() => void) | undefined;

  onCleanup(() => {
    unlistenStageEvents?.();
  });

  async function loadImagePack(stageRunId?: number) {
    await store.refresh();
    const asset =
      stageRunId != null
        ? (store
            .imagePacks()
            .find((item) => item.stage_run_id === stageRunId) ?? null)
        : (store.imagePacks()[0] ?? null);
    if (!asset) return false;
    const canonicalAsset = {
      ...asset,
      file_path: imageManifestPath(asset.file_path),
    };
    setSelected(canonicalAsset);
    await store.load(canonicalAsset);
    return true;
  }

  async function isCurrentImageRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "imager",
    );
  }

  async function completeImageRun(stageRunId: number) {
    if (!(await isCurrentImageRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressPercent(100);
    await app.runs.refresh();
    const loaded = await loadImagePack(stageRunId);
    if (loaded) setSheetOpen(false);
  }

  async function syncRunningImageRun() {
    const currentRunId = runId();
    if (currentRunId == null || store.manifest()) return;
    const stageRuns = await api.listStageRuns(currentRunId);
    const rows = stageRuns
      .filter((item) => item.stage === "imager")
      .sort((a, b) => b.id - a.id);
    const running = rows.find((item) => item.status === "running");
    if (running) {
      setActiveStageRunId(running.id);
      setGenerating(true);
      setSheetOpen(false);
      setProgressMessage("실행 중인 이미지 생성 작업을 추적하고 있습니다.");
      return;
    }
    const completed = rows.find((item) => item.status === "completed");
    if (completed) await completeImageRun(completed.id);
  }

  onMount(async () => {
    await Promise.all([store.refresh(), app.runs.refresh()]);
    unlistenStageEvents = await onStageEvent(async (ev) => {
      const stageRunId = Number(ev.stage_run_id);
      if (ev.stage === "imager" && ev.event === "started") {
        if (await isCurrentImageRun(stageRunId)) {
          setActiveStageRunId(stageRunId);
          setGenerating(true);
          setSheetOpen(false);
          setProgressMessage(
            "스토리보드 프롬프트로 장면 이미지를 생성하고 있습니다.",
          );
        }
        return;
      }
      if (ev.stage === "imager" && ev.event === "progress") {
        if (
          activeStageRunId() == null ||
          activeStageRunId() === stageRunId ||
          (await isCurrentImageRun(stageRunId))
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
      if (ev.event === "completed") await completeImageRun(stageRunId);
    });

    if (!(await loadImagePack())) {
      setSheetOpen(true);
      await syncRunningImageRun();
    }
  });

  async function spawn(_storyboard: RecentStageAsset, args: string[]) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    const stageRunId = await app.runs.spawnStageRun({
      run_id: currentRunId,
      stage: "imager",
      args,
    });
    setActiveStageRunId(stageRunId);
    setGenerating(true);
    setProgressPercent(null);
    setProgressMessage(
      "스토리보드 프롬프트로 장면 이미지를 생성하고 있습니다.",
    );
    setSheetOpen(false);
  }

  function sendToStage6() {
    const asset = selected();
    if (!asset) return;
    app.setStageInitial(props.projectId, 6, { imagePack: asset });
    app.goStage(props.projectId, 6);
  }

  return (
    <>
      {generating() ? (
        <StageRunNotice
          stage="Stage 5 · Imager"
          title="장면 이미지 생성 중"
          message="선택한 스토리보드의 각 씬을 이미지로 만들고 있습니다."
          detail={progressMessage()}
          percent={progressPercent()}
        />
      ) : store.imagePacks().length === 0 && !store.manifest() ? (
        <EmptyBrick title="Stage 5 is ready">
          Select a storyboard to generate scene images.
        </EmptyBrick>
      ) : (
        <ImageReview
          manifest={store.manifest()}
          manifestPath={selected()?.file_path ?? ""}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage6={sendToStage6}
        />
      )}
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        storyboards={store.storyboards()}
        initialStoryboard={initial?.storyboard}
        disabled={runId() == null}
        onRun={spawn}
      />
    </>
  );
}
