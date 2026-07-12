import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { api } from "@/api/commands";
import { onStageEvent } from "@/api/events";
import type { RecentStageAsset } from "@/api/types";
import { useApp } from "@/router";
import { EmptyBrick } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  parentDir,
  runIdFromAssets,
} from "@/views/common/stageUtils";
import { NewRunSheet } from "./NewRunSheet";
import { RenderProgress } from "./RenderProgress";
import { VideoReview } from "./VideoReview";
import { createRenderStore } from "./store/render";

interface Props {
  projectId: number;
}

export function Stage6Canvas(props: Props) {
  const app = useApp();
  const store = createRenderStore(() => props.projectId);
  const initial = app.consumeStageInitial(props.projectId, 6);
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(null);
  const [rendering, setRendering] = createSignal(false);
  const run = createMemo(() =>
    currentRunForProject(app.runs.recentRuns(), props.projectId),
  );
  const runId = createMemo(
    () =>
      run()?.id ??
      runIdFromAssets(
        initial?.imagePack,
        initial?.audioPack,
        selected(),
        store.imagePacks()[0],
        store.audioPacks()[0],
        store.finals()[0],
      ),
  );
  let unlistenStageEvents: (() => void) | undefined;
  let cancelled = false;
  onCleanup(() => {
    cancelled = true;
    unlistenStageEvents?.();
  });

  onMount(async () => {
    await Promise.all([store.refresh(), app.runs.refresh()]);
    const off = await onStageEvent(async (ev) => {
      store.acceptEvent(ev);
      if (ev.stage === "editor" && ev.event === "started") {
        const stageRunId = Number(ev.stage_run_id);
        if (await isCurrentEditorRun(stageRunId)) {
          store.beginRun(stageRunId);
          setRendering(true);
          setSheetOpen(false);
        }
        return;
      }
      if (ev.stage !== "editor" && ev.event !== "completed") return;
      const active = store.activeStageRunId();
      if (active == null || ev.stage_run_id !== active) return;
      if (ev.event === "completed") {
        store.completeRun();
        setRendering(false);
        await store.refresh();
        await app.runs.refresh();
        const final = store.finals()[0] ?? null;
        setSelected(final);
      }
    });
    if (cancelled) {
      off();
      return;
    }
    unlistenStageEvents = off;
    const asset = store.finals()[0] ?? null;
    if (asset) {
      setSelected(asset);
    } else {
      setSheetOpen(true);
      await syncRunningEditorRun();
    }
  });

  async function isCurrentEditorRun(stageRunId: number) {
    const currentRunId = runId();
    if (currentRunId == null) return false;
    const stageRuns = await api.listStageRuns(currentRunId);
    return stageRuns.some(
      (item) => item.id === stageRunId && item.stage === "editor",
    );
  }

  async function syncRunningEditorRun() {
    const currentRunId = runId();
    if (currentRunId == null || selected()) return;
    const stageRuns = await api.listStageRuns(currentRunId);
    const rows = stageRuns
      .filter((item) => item.stage === "editor")
      .sort((a, b) => b.id - a.id);
    const running = rows.find((item) => item.status === "running");
    if (running) {
      store.beginRun(running.id);
      setRendering(true);
      setSheetOpen(false);
      return;
    }
  }

  async function spawn(
    _image: RecentStageAsset,
    _audio: RecentStageAsset,
    args: string[],
  ) {
    const currentRunId = runId();
    if (currentRunId == null) return;
    const stageRunId = await app.runs.spawnStageRun({
      run_id: currentRunId,
      stage: "editor",
      args,
    });
    store.beginRun(stageRunId);
    setRendering(true);
    setSheetOpen(false);
  }

  async function cancelRender() {
    const stageRunId = store.activeStageRunId();
    if (stageRunId != null) await api.cancelStageRun(stageRunId);
    store.completeRun();
    setRendering(false);
  }

  function sendToStage7() {
    const asset = selected();
    if (!asset) return;
    app.setStageInitial(props.projectId, 7, { finalPack: asset });
    app.goStage(props.projectId, 7);
  }

  function selectedVideoPath() {
    const asset = selected();
    if (!asset) return "";
    return asset.file_path.endsWith(".mp4")
      ? asset.file_path
      : `${parentDir(asset.file_path)}/final.mp4`;
  }

  function selectedAspect(): string {
    const asset = selected();
    if (!asset?.meta_json) return "16:9";
    try {
      const json = JSON.parse(asset.meta_json) as {
        aspect?: string;
        aspect_ratio?: string;
      };
      return String(json.aspect ?? json.aspect_ratio ?? "16:9");
    } catch {
      return "16:9";
    }
  }

  return (
    <>
      {rendering() ? (
        <RenderProgress progress={store.progress()} onCancel={cancelRender} />
      ) : selected() ? (
        <VideoReview
          title={selected()!.title}
          videoPath={selectedVideoPath()}
          aspect={selectedAspect()}
          onRegenerate={() => setSheetOpen(true)}
          onSendToStage7={sendToStage7}
        />
      ) : (
        <EmptyBrick title="Stage 6 is ready">
          Stage 6 combines a Stage 5 image pack with a matching Stage 3 audio
          pack. Select both sources to render a draft or final video.
          <div style={{ "margin-top": "14px" }}>
            <Button variant="primary" onClick={() => setSheetOpen(true)}>
              영상 렌더 시작
            </Button>
          </div>
        </EmptyBrick>
      )}
      <NewRunSheet
        open={sheetOpen()}
        onOpenChange={setSheetOpen}
        imagePacks={store.imagePacks()}
        audioPacks={store.audioPacks()}
        initialImagePack={initial?.imagePack}
        initialAudioPack={initial?.audioPack}
        dependencies={store.dependencies()}
        disabled={runId() == null}
        onRun={spawn}
      />
    </>
  );
}
