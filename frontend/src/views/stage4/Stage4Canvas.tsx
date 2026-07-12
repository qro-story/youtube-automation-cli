import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { api } from "@/api/commands";
import { onStageEvent } from "@/api/events";
import type { RecentStageAsset } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick, StageRunNotice } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  runIdFromAssets,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { StoryboardReview } from "./StoryboardReview";
import { createStoryboardStore } from "./store/storyboard";

interface Props {
  projectId: number;
}

export function Stage4Canvas(props: Props) {
  const app = useApp();
  const store = createStoryboardStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 4);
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
    createSignal("스토리보드 생성 준비 중");
  const run = createMemo(() =>
    currentRunForProject(app.runs.recentRuns(), props.projectId),
  );
  const runId = createMemo(
    () =>
      run()?.id ??
      runIdFromAssets(
        initial?.script,
        selected(),
        store.scripts()[0],
        store.storyboards()[0],
      ),
  );
  let unlistenStageEvents: (() => void) | undefined;

  onCleanup(() => {
    unlistenStageEvents?.();
  });

  const nextSuffix = () => {
    const n = store.versions().length;
    return n === 0 ? undefined : `v${n + 1}`;
  };

  async function selectVersion(outputId: number) {
    const out = store.stageOutputs().find((o) => o.id === outputId);
    if (!out) return;
    await api.setActiveStoryboard({
      stageRunId: out.stage_run_id,
      outputId,
    });
    await store.refresh();
    await store.loadByOutputId(outputId);
  }

  async function loadStoryboard(stageRunId?: number) {
    await store.refresh();
    const asset =
      stageRunId != null
        ? (store
            .storyboards()
            .find((item) => item.stage_run_id === stageRunId) ?? null)
        : (store.storyboards()[0] ?? null);
    if (!asset) return false;
    setSelected(asset);
    await store.load(asset);
    return true;
  }

  async function isCurrentStoryboardRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "storyboarder",
    );
  }

  async function completeStoryboardRun(stageRunId: number) {
    if (!(await isCurrentStoryboardRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressPercent(100);
    await app.runs.refresh();
    const loaded = await loadStoryboard(stageRunId);
    if (loaded) setSheetOpen(false);
  }

  async function syncRunningStoryboardRun() {
    const currentRunId = runId();
    if (currentRunId == null || store.doc()) return;
    const stageRuns = await api.listStageRuns(currentRunId);
    const rows = stageRuns
      .filter((item) => item.stage === "storyboarder")
      .sort((a, b) => b.id - a.id);
    const running = rows.find((item) => item.status === "running");
    if (running) {
      setActiveStageRunId(running.id);
      setGenerating(true);
      setSheetOpen(false);
      setProgressMessage("실행 중인 스토리보드 작업을 추적하고 있습니다.");
      return;
    }
    const completed = rows.find((item) => item.status === "completed");
    if (completed) await completeStoryboardRun(completed.id);
  }

  onMount(async () => {
    await Promise.all([store.refresh(), app.runs.refresh()]);
    unlistenStageEvents = await onStageEvent(async (ev) => {
      const stageRunId = Number(ev.stage_run_id);
      if (ev.stage === "storyboarder" && ev.event === "started") {
        if (await isCurrentStoryboardRun(stageRunId)) {
          setActiveStageRunId(stageRunId);
          setGenerating(true);
          setSheetOpen(false);
          setProgressMessage(
            "대본을 씬별 이미지 프롬프트로 변환하고 있습니다.",
          );
        }
        return;
      }
      if (ev.stage === "storyboarder" && ev.event === "progress") {
        if (
          activeStageRunId() == null ||
          activeStageRunId() === stageRunId ||
          (await isCurrentStoryboardRun(stageRunId))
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
      if (ev.event === "completed") await completeStoryboardRun(stageRunId);
    });

    if (!(await loadStoryboard())) {
      setSheetOpen(true);
      await syncRunningStoryboardRun();
    }
  });

  async function spawn(_script: RecentStageAsset, args: string[]) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    const stageRunId = await app.runs.spawnStageRun({
      run_id: currentRunId,
      stage: "storyboarder",
      args,
    });
    setActiveStageRunId(stageRunId);
    setGenerating(true);
    setProgressPercent(null);
    setProgressMessage("대본을 씬별 이미지 프롬프트로 변환하고 있습니다.");
    setSheetOpen(false);
  }

  function sendToStage5() {
    const asset = selected();
    if (!asset) return;
    app.setStageInitial(props.projectId, 5, { storyboard: asset });
    app.goStage(props.projectId, 5);
  }

  return (
    <>
      {generating() ? (
        <StageRunNotice
          stage="Stage 4 · Storyboarder"
          title="스토리보드 생성 중"
          message="Stage 2 대본을 장면별 촬영 지시와 이미지 프롬프트로 정리하고 있습니다."
          detail={progressMessage()}
          percent={progressPercent()}
        />
      ) : store.storyboards().length === 0 && !store.doc() ? (
        <EmptyBrick title="Stage 4 is ready">
          Select a script to generate storyboard prompts.
        </EmptyBrick>
      ) : (
        <StoryboardReview
          doc={store.doc()}
          content={store.content()}
          saving={store.saving()}
          onContentChange={store.updateContent}
          onSave={() => selected() && store.save(selected()!.file_path)}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage5={sendToStage5}
          versions={store.versions()}
          onSelectVersion={selectVersion}
        />
      )}
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        scripts={store.scripts()}
        initialScript={initial?.script}
        disabled={runId() == null}
        onRun={spawn}
        nextVersionSuffix={nextSuffix()}
      />
    </>
  );
}
