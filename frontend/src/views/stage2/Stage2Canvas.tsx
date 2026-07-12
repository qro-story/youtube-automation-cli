import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";

import { api } from "@/api/commands";
import { onActivitySnapshot, onStageEvent } from "@/api/events";
import type { RecentStageAsset } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick, StageRunNotice } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  runIdFromAssets,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { ScriptReview } from "./ScriptReview";
import { createScriptStore } from "./store/script";

interface Props {
  projectId: number;
}

export function Stage2Canvas(props: Props) {
  const app = useApp();
  const store = createScriptStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 2);
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(null);
  const [activeStageRunId, setActiveStageRunId] = createSignal<number | null>(
    null,
  );
  const [generating, setGenerating] = createSignal(false);
  const [progressMessage, setProgressMessage] = createSignal(
    "Stage 1 brief를 바탕으로 한국어 대본을 작성하고 있습니다.",
  );
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const run = createMemo(() =>
    currentRunForProject(app.runs.recentRuns(), props.projectId),
  );
  const runId = createMemo(
    () =>
      run()?.id ??
      runIdFromAssets(
        initial?.brief,
        selected(),
        store.briefs()[0],
        store.scripts()[0],
      ),
  );
  let unlistenStageEvents: (() => void) | undefined;
  let unlistenActivitySnapshots: (() => void) | undefined;
  let cancelled = false;

  onCleanup(() => {
    cancelled = true;
    unlistenStageEvents?.();
    unlistenActivitySnapshots?.();
  });

  const nextSuffix = () => {
    const n = store.versions().length;
    return n === 0 ? undefined : `v${n + 1}`;
  };

  function scriptwriterArgs(brief: RecentStageAsset) {
    const args = [brief.file_path, "--strategy", "oneshot"];
    const suffix = nextSuffix();
    if (suffix) args.push("--script-version-suffix", suffix);
    return args;
  }

  async function selectVersion(outputId: number) {
    const out = store.stageOutputs().find((o) => o.id === outputId);
    if (!out) return;
    await api.setActiveScript({ stageRunId: out.stage_run_id, outputId });
    await store.refresh();
    await store.loadByOutputId(outputId);
  }

  async function loadGeneratedScript(stageRunId?: number) {
    setLoadError(null);
    await store.refresh();
    const matchingRunAsset =
      stageRunId != null
        ? store.scripts().find((item) => item.stage_run_id === stageRunId)
        : null;
    const asset =
      stageRunId != null ? matchingRunAsset : (store.scripts()[0] ?? null);
    if (!asset) {
      setSelected(null);
      store.clear();
      return false;
    }
    setSelected(asset);
    try {
      await store.load(asset);
      return true;
    } catch (error) {
      setSelected(null);
      store.clear();
      setLoadError(String(error));
      if (stageRunId == null) setSheetOpen(true);
      return false;
    }
  }

  async function isCurrentScriptwriterRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "scriptwriter",
    );
  }

  async function loadCompletedScriptwriterRun(stageRunId: number) {
    if (!(await isCurrentScriptwriterRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressMessage("대본 생성이 완료되었습니다.");
    await app.runs.refresh();
    const loaded = await loadGeneratedScript(stageRunId);
    if (loaded) setSheetOpen(false);
  }

  async function attachStageListeners() {
    try {
      unlistenStageEvents = await onStageEvent(async (ev) => {
        const stageRunId = Number(ev.stage_run_id);
        if (ev.stage === "scriptwriter" && ev.event === "progress") {
          if (activeStageRunId() == null || activeStageRunId() === stageRunId) {
            setActiveStageRunId(stageRunId);
            setGenerating(true);
            setSheetOpen(false);
            setProgressMessage(String(ev.message ?? progressMessage()));
          }
          return;
        }
        if (ev.event !== "completed") return;
        await loadCompletedScriptwriterRun(stageRunId);
      });
    } catch (error) {
      setLoadError(String(error));
    }

    try {
      unlistenActivitySnapshots = await onActivitySnapshot(async (snapshot) => {
        if (store.doc()) return;
        const currentRunId = runId();
        if (currentRunId == null) return;
        const completed = snapshot.find(
          (item) =>
            item.run_id === currentRunId &&
            item.stage === "scriptwriter" &&
            item.status === "completed",
        );
        if (completed) await loadCompletedScriptwriterRun(completed.id);
      });
    } catch (error) {
      setLoadError(String(error));
    }
  }

  onMount(async () => {
    try {
      await Promise.all([store.refresh(), app.runs.refresh()]);
    } catch (error) {
      setLoadError(String(error));
      setSheetOpen(true);
      return;
    }
    await attachStageListeners();
    if (cancelled) {
      unlistenStageEvents?.();
      unlistenActivitySnapshots?.();
      return;
    }
    if (initial?.scriptStageRunId != null) {
      setActiveStageRunId(initial.scriptStageRunId);
      setGenerating(true);
      setProgressMessage("Stage 2 대본 생성 실행을 추적하고 있습니다.");
      setSheetOpen(false);
      await loadGeneratedScript(initial.scriptStageRunId);
      return;
    }
    if (initial?.brief && initial.autoRun) {
      await spawn(initial.brief, scriptwriterArgs(initial.brief));
      return;
    }
    if (!initial?.brief && store.scripts()[0]) {
      await loadGeneratedScript();
    } else {
      setSheetOpen(true);
    }
  });

  async function spawn(_brief: RecentStageAsset, args: string[]) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    setGenerating(true);
    setProgressMessage(
      "Stage 1 brief를 바탕으로 한국어 대본을 작성하고 있습니다.",
    );
    try {
      const stageRunId = await app.runs.spawnStageRun({
        run_id: currentRunId,
        stage: "scriptwriter",
        args,
      });
      setActiveStageRunId(stageRunId);
      setSheetOpen(false);
      await loadGeneratedScript(stageRunId);
    } catch (error) {
      setGenerating(false);
      throw error;
    }
  }

  function send(stage: 3 | 4 | 7) {
    const asset = selected();
    if (!asset) return;
    app.setStageInitial(props.projectId, stage, {
      script: asset,
      brief: initial?.brief,
    });
    app.goStage(props.projectId, stage);
  }

  return (
    <>
      <Show
        when={store.doc()}
        fallback={
          generating() ? (
            <StageRunNotice
              stage="Stage 2 · Scriptwriter"
              title="대본 생성 중"
              message="선택한 brief의 구조와 목표 분량에 맞춰 씬 단위 대본을 생성하고 있습니다."
              detail={progressMessage()}
              percent={null}
            />
          ) : (
            <EmptyBrick title="Stage 2 is ready">
              {loadError()
                ? "Could not load the recent script. Select a Stage 1 brief to generate again."
                : "Select a Stage 1 brief to generate the first script."}
            </EmptyBrick>
          )
        }
      >
        <ScriptReview
          asset={selected()}
          doc={store.doc()}
          content={store.content()}
          saving={store.saving()}
          onContentChange={store.updateContent}
          onSave={() => selected() && store.save(selected()!.file_path)}
          onRegenerate={() => setSheetOpen(true)}
          onSend={send}
          versions={store.versions()}
          onSelectVersion={selectVersion}
        />
      </Show>
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        briefs={store.briefs()}
        initialBrief={initial?.brief}
        disabled={runId() == null}
        onRun={spawn}
        nextVersionSuffix={nextSuffix()}
      />
    </>
  );
}
