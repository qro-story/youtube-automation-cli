import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { api } from "@/api/commands";
import { onActivitySnapshot, onStageEvent } from "@/api/events";
import type { RecentStageAsset, StageEvent } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick } from "@/views/common/StagePrimitives";
import {
  audioMetaPath,
  currentRunForProject,
  runIdFromAssets,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { AudioReview } from "./AudioReview";
import type { Cue } from "./lib/parseAudioMeta";
import { createTtsStore } from "./store/tts";

interface Props {
  projectId: number;
}

export function Stage3Canvas(props: Props) {
  const app = useApp();
  const store = createTtsStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 3);
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(null);
  const [activeStageRunId, setActiveStageRunId] = createSignal<number | null>(
    null,
  );
  const [generating, setGenerating] = createSignal(false);
  const [progressPercent, setProgressPercent] = createSignal(0);
  const [progressLabel, setProgressLabel] = createSignal("음성 합성 준비 중");
  const [progressDetail, setProgressDetail] = createSignal(
    "씬별 대본을 음성 파일로 합성하고 있습니다.",
  );
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [subtitleSaveState, setSubtitleSaveState] = createSignal<
    "idle" | "saving" | "saved" | "error"
  >("idle");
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
        store.audioPacks()[0],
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

  async function loadAudioPack(stageRunId?: number) {
    setLoadError(null);
    await store.refresh();
    const matchingRunAsset =
      stageRunId != null
        ? store.audioPacks().find((item) => item.stage_run_id === stageRunId)
        : null;
    const asset =
      stageRunId != null ? matchingRunAsset : (store.audioPacks()[0] ?? null);
    if (!asset) {
      setSelected(null);
      store.clear();
      return false;
    }
    const canonicalAsset = {
      ...asset,
      file_path: audioMetaPath(asset.file_path),
    };
    setSelected(canonicalAsset);
    try {
      await store.load(canonicalAsset);
      return true;
    } catch (error) {
      setSelected(null);
      store.clear();
      setLoadError(String(error));
      if (stageRunId == null) setSheetOpen(true);
      return false;
    }
  }

  async function isCurrentTtsRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "tts",
    );
  }

  async function loadCompletedTtsRun(stageRunId: number) {
    if (!(await isCurrentTtsRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressPercent(100);
    setProgressLabel("음성 합성 완료");
    await app.runs.refresh();
    const loaded = await loadAudioPack(stageRunId);
    if (loaded) setSheetOpen(false);
  }

  async function handleTerminalTtsRun(stageRunId: number, ev: StageEvent) {
    const status = String(ev.status ?? "completed");
    if (status === "completed") {
      await loadCompletedTtsRun(stageRunId);
      return;
    }
    if (!(await isCurrentTtsRun(stageRunId))) return;
    if (activeStageRunId() === stageRunId) setActiveStageRunId(null);
    setGenerating(false);
    setProgressPercent(0);
    setProgressLabel(status === "cancelled" ? "TTS 실행 취소됨" : "TTS 실행 실패");
    setProgressDetail(String(ev.error ?? ev.message ?? "Stage 3 작업이 완료되지 않았습니다."));
    setLoadError(String(ev.error ?? ev.message ?? `TTS ${status}`));
    setSheetOpen(true);
  }

  async function syncRunningTtsRun() {
    const currentRunId = runId();
    if (currentRunId == null || store.meta()) return;
    const stageRuns = await api.listStageRuns(currentRunId);
    const ttsRuns = stageRuns
      .filter((item) => item.stage === "tts")
      .sort((a, b) => b.id - a.id);
    const running = ttsRuns.find((item) => item.status === "running");
    if (running) {
      setActiveStageRunId(running.id);
      setGenerating(true);
      setProgressPercent(5);
      setProgressLabel("실행 중인 TTS 작업 추적 중");
      setSheetOpen(false);
      return;
    }
    const completed = ttsRuns.find((item) => item.status === "completed");
    if (completed) await loadCompletedTtsRun(completed.id);
  }

  async function attachStageListeners() {
    try {
      unlistenStageEvents = await onStageEvent(async (ev) => {
        const stageRunId = Number(ev.stage_run_id);
        if (ev.stage === "tts" && ev.event === "started") {
          if (await isCurrentTtsRun(stageRunId)) {
            setActiveStageRunId(stageRunId);
            setGenerating(true);
            setProgressPercent(3);
            setProgressLabel("TTS 실행 시작");
            setProgressDetail("선택한 script.md를 씬 단위로 읽고 있습니다.");
            setSheetOpen(false);
          }
          return;
        }
        if (ev.stage === "tts" && ev.event === "progress") {
          if (
            activeStageRunId() == null ||
            activeStageRunId() === stageRunId ||
            (await isCurrentTtsRun(stageRunId))
          ) {
            setActiveStageRunId(stageRunId);
            setGenerating(true);
            setSheetOpen(false);
            const scene = typeof ev.scene === "number" ? ev.scene : null;
            const total = typeof ev.total === "number" ? ev.total : null;
            if (scene != null && total != null && total > 0) {
              setProgressPercent(Math.min(92, (scene / total) * 82 + 8));
              setProgressLabel(`씬 ${scene}/${total} 음성 합성 중`);
            } else {
              setProgressPercent((p) => Math.max(p, 92));
              setProgressLabel("자막 alignment 진행 중");
            }
            setProgressDetail(String(ev.message ?? progressDetail()));
          }
          return;
        }
        if (ev.event === "completed") await handleTerminalTtsRun(stageRunId, ev);
      });
    } catch (error) {
      setLoadError(String(error));
    }

    try {
      unlistenActivitySnapshots = await onActivitySnapshot(async (snapshot) => {
        if (store.meta()) return;
        const currentRunId = runId();
        if (currentRunId == null) return;
        const ttsRows = snapshot
          .filter(
            (item) => item.run_id === currentRunId && item.stage === "tts",
          )
          .sort((a, b) => b.id - a.id);
        const running = ttsRows.find((item) => item.status === "running");
        if (running) {
          setActiveStageRunId(running.id);
          setGenerating(true);
          setProgressPercent(5);
          setProgressLabel("실행 중인 TTS 작업 추적 중");
          setProgressDetail("최근 스냅샷에서 running 상태를 확인했습니다.");
          setSheetOpen(false);
          return;
        }
        const completed = ttsRows.find((item) => item.status === "completed");
        if (completed) await loadCompletedTtsRun(completed.id);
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
    const asset = store.audioPacks()[0] ?? null;
    if (asset) {
      await loadAudioPack();
    } else {
      setSheetOpen(true);
      await syncRunningTtsRun();
    }
  });

  async function spawn(_script: RecentStageAsset, args: string[]) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    const stageRunId = await app.runs.spawnStageRun({
      run_id: currentRunId,
      stage: "tts",
      args,
    });
    setActiveStageRunId(stageRunId);
    setGenerating(true);
    setProgressPercent(3);
    setProgressLabel("TTS 실행 시작");
    setProgressDetail("씬별 음성 합성을 시작했습니다.");
    setSheetOpen(false);
  }

  function sendToStage6() {
    const asset = selected();
    if (!asset) return;
    app.setStageInitial(props.projectId, 6, { audioPack: asset });
    app.goStage(props.projectId, 6);
  }

  function handleCueEdit(index: number, text: string) {
    const asset = selected();
    if (!asset) return;
    store.updateCue(index, text);
    setSubtitleSaveState("saving");
    void api
      .saveSubtitleEdits({
        outputId: asset.id,
        cues: store.cues().map((c) => ({
          index: c.index,
          start_s: c.start_s,
          end_s: c.end_s,
          text: c.text,
        })),
      })
      .then(() => {
        setSubtitleSaveState("saved");
        window.setTimeout(() => setSubtitleSaveState("idle"), 2200);
      })
      .catch((e: unknown) => {
        setSubtitleSaveState("error");
        console.error("saveSubtitleEdits failed", e);
      });
  }

  function handleRawSave(cues: Cue[]) {
    const asset = selected();
    if (!asset) return;
    store.replaceCues(cues);
    setSubtitleSaveState("saving");
    void api
      .saveSubtitleEdits({
        outputId: asset.id,
        cues: cues.map((c) => ({
          index: c.index,
          start_s: c.start_s,
          end_s: c.end_s,
          text: c.text,
        })),
      })
      .then(() => {
        setSubtitleSaveState("saved");
        window.setTimeout(() => setSubtitleSaveState("idle"), 2200);
      })
      .catch((e: unknown) => {
        setSubtitleSaveState("error");
        console.error("saveSubtitleEdits failed (raw)", e);
      });
  }

  return (
    <>
      {generating() ? (
        <AudioReview
          mode="generating"
          meta={store.meta()}
          audioSrc={null}
          cues={[]}
          progress={{
            percent: progressPercent(),
            label: progressLabel(),
            detail: progressDetail(),
          }}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage6={sendToStage6}
          onCueEdit={handleCueEdit}
          onRawSave={handleRawSave}
        />
      ) : store.meta() ? (
        <AudioReview
          mode="complete"
          meta={store.meta()}
          audioSrc={store.audioUrl()}
          cues={store.cues()}
          subtitleSaveState={subtitleSaveState()}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage6={sendToStage6}
          onCueEdit={handleCueEdit}
          onRawSave={handleRawSave}
        />
      ) : (
        <EmptyBrick title="Stage 3 is ready">
          {loadError()
            ? "Could not load the recent audio pack. Select a Stage 2 script to synthesize again."
            : "Select a Stage 2 script and synthesize narration."}
        </EmptyBrick>
      )}
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        scripts={store.scripts()}
        initialScript={initial?.script}
        disabled={runId() == null}
        onRun={spawn}
      />
    </>
  );
}
