import {
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { PanelHeader } from "@/components/shell/PanelHeader";
import { PatternsPanel } from "./PatternsPanel";
import { BriefPanel } from "./BriefPanel";
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
import { NewRunSheet } from "./NewRunSheet";
import { api } from "@/api/commands";
import { onStageEvent } from "@/api/events";
import { createUndoStack } from "@/views/common/useUndoStack";
import type { Pattern } from "./PatternCard";
import type { Insight } from "./InsightCard";
import type { Brief } from "./BriefPanel";
import type { StageOutput, StageRun } from "@/api/types";
import { useApp } from "@/router";

interface Props {
  projectId: number;
  preselectedRanks?: number[];
}

interface Stage1Data {
  pass1: StageRun | null;
  pass2: StageRun | null;
  benchmarkerRun: StageRun | null;
  scriptwriterRun: StageRun | null;
  patterns: Pattern[];
  insights: Insight[];
  avoid: string[];
  versions: VersionEntry[];
  activeOut: StageOutput | null;
  activeBrief: Brief | null;
  stage0Output: StageOutput | null;
  evidence: BenchmarkEvidence | null;
  briefError: string | null;
  runId: number | null;
}

interface BenchmarkEvidence {
  sourceLabel: string;
  candidateCount: number;
  captionsAvailable: number;
  analyzedVideos: number;
  evidencePacks: number;
  llmDigests: number;
  commentsAnalyzed: number;
  sourceMode?: string;
}

function readFieldFromBrief(brief: Brief | null, fieldPath: string): string | null {
  if (!brief) return null;
  let cursor: unknown = brief;
  const tokens = fieldPath.split(".").flatMap((tok) => {
    const parts: (string | number)[] = [];
    let rest = tok;
    while (true) {
      const open = rest.indexOf("[");
      if (open < 0) {
        if (rest) parts.push(rest);
        break;
      }
      if (open > 0) parts.push(rest.slice(0, open));
      const close = rest.indexOf("]", open);
      if (close < 0) break;
      parts.push(parseInt(rest.slice(open + 1, close), 10));
      rest = rest.slice(close + 1);
      if (rest.startsWith(".")) rest = rest.slice(1);
    }
    return parts;
  });
  for (const t of tokens) {
    if (cursor == null) return null;
    if (typeof t === "number" && Array.isArray(cursor)) cursor = cursor[t];
    else if (typeof t === "string" && typeof cursor === "object") cursor = (cursor as Record<string, unknown>)[t];
    else return null;
  }
  return typeof cursor === "string" ? cursor : null;
}

function buildEvidenceSummary(
  stage0Output: StageOutput | null,
  brief: Brief | null,
): BenchmarkEvidence | null {
  let sourceLabel = brief?.source_query ?? "Stage 0 source";
  let candidateCount = brief?.source_candidates ?? 0;
  let sourceMode: string | undefined;

  if (stage0Output) {
    try {
      const parsed = JSON.parse(stage0Output.original_data_json);
      sourceLabel = parsed.query ?? sourceLabel;
      candidateCount = parsed.candidates?.length ?? candidateCount;
      sourceMode = parsed.params?.source_mode;
    } catch {
      sourceLabel = stage0Output.file_path ?? sourceLabel;
    }
  }

  const metadata = brief?.metadata;
  const analyzedVideos = metadata?.analyzed_videos ?? candidateCount;
  const captionsAvailable = metadata?.captions_available ?? 0;
  const evidencePacks = metadata?.transcript_evidence_packs ?? 0;
  const llmDigests = metadata?.transcript_llm_digests ?? 0;
  const commentsAnalyzed = metadata?.comments_analyzed ?? 0;

  if (!stage0Output && !brief) return null;
  return {
    sourceLabel,
    candidateCount,
    captionsAvailable,
    analyzedVideos,
    evidencePacks,
    llmDigests,
    commentsAnalyzed,
    sourceMode,
  };
}

export function Stage1Canvas(props: Props) {
  const app = useApp();
  const { projects } = app;
  const [newRunOpen, setNewRunOpen] = createSignal(false);
  const [autoOpened, setAutoOpened] = createSignal(false);
  const [adopting, setAdopting] = createSignal(false);
  const [adoptError, setAdoptError] = createSignal<string | null>(null);
  const project = createMemo(() =>
    projects.projects().find((p) => p.id === props.projectId),
  );

  const [data, { refetch }] = createResource<Stage1Data, number>(
    () => props.projectId,
    async (): Promise<Stage1Data> => {
      const empty: Stage1Data = {
        pass1: null,
        pass2: null,
        benchmarkerRun: null,
        scriptwriterRun: null,
        patterns: [],
        insights: [],
        avoid: [],
        versions: [],
        activeOut: null,
        activeBrief: null,
        stage0Output: null,
        evidence: null,
        briefError: null,
        runId: null,
      };
      const recent = await api.listRecentRuns(20);
      const myRun = recent.find((r) => r.project_id === props.projectId);
      if (!myRun) return empty;

      const sruns = await api.listStageRuns(myRun.id);
      // Stage 0 와 동일한 패턴: scraper / benchmarker 를 같은 프로젝트에서
      // 여러 번 재실행하면 stage_order 가 같은 row 가 누적된다.
      // .find() 는 가장 오래된 (id 가 작은) row 를 잡으므로,
      // 항상 가장 최근 (id 가 큰) run 을 선택해야 한다.
      const scraperRun = sruns
        .filter((s) => s.stage === "scraper" && s.status === "completed")
        .sort((a, b) => b.id - a.id)[0];
      const benchmarkerRun = sruns
        .filter((s) => s.stage === "benchmarker")
        .sort((a, b) => b.id - a.id)[0];
      const scriptwriterRun =
        sruns
          .filter((s) => s.stage === "scriptwriter")
          .sort((a, b) => b.id - a.id)[0] ?? null;

      let stage0Output: StageOutput | null = null;
      if (scraperRun) {
        const outs = await api.listStageOutputs(scraperRun.id);
        stage0Output =
          outs.find(
            (o) =>
              o.output_type === "scraper_candidates" ||
              o.output_type === "scraper_result",
          ) ?? null;
      }

      if (!benchmarkerRun) {
        return {
          ...empty,
          runId: myRun.id,
          stage0Output,
          evidence: buildEvidenceSummary(stage0Output, null),
          scriptwriterRun,
        };
      }

      const outs = await api.listStageOutputs(benchmarkerRun.id);
      const patternsOut = outs.find((o) => o.output_type === "patterns");

      const briefOuts = outs
        .filter(
          (o) =>
            o.output_type === "brief" || o.output_type === "benchmarker_brief",
        )
        .sort((a, b) => a.created_at - b.created_at);

      const versions: VersionEntry[] = briefOuts.map((o, idx) => ({
        id: o.id,
        label: `V${idx + 1}`,
        createdAt: o.created_at,
        isActive: o.status === "active",
      }));

      const activeOut =
        briefOuts.find((o) => o.status === "active") ??
        briefOuts[briefOuts.length - 1] ??
        null;

      let activeBrief: Brief | null = null;
      let avoid: string[] = [];
      let briefError: string | null = null;
      if (activeOut) {
        try {
          activeBrief = JSON.parse(
            activeOut.edited_data_json ?? activeOut.original_data_json,
          ) as Brief;
          avoid = activeBrief.analysis?.what_to_avoid ?? [];
        } catch (e) {
          briefError = String(e);
        }
      }
      if (benchmarkerRun.status === "failed" && benchmarkerRun.error_message) {
        briefError = benchmarkerRun.error_message;
      }

      let patterns: Pattern[] = [];
      let insights: Insight[] = [];
      if (patternsOut) {
        try {
          const p = JSON.parse(patternsOut.original_data_json);
          patterns = p.patterns_observed ?? [];
          insights = p.top_outlier_insights ?? [];
        } catch (e) {
          /* ignore */
        }
      }

      return {
        pass1: patternsOut ? benchmarkerRun : null,
        pass2: activeOut ? benchmarkerRun : null,
        benchmarkerRun: benchmarkerRun ?? null,
        scriptwriterRun,
        patterns,
        insights,
        avoid,
        versions,
        activeOut,
        activeBrief,
        stage0Output,
        evidence: buildEvidenceSummary(stage0Output, activeBrief),
        briefError,
        runId: myRun.id,
      };
    },
  );

  const undoStack = createUndoStack<{
    outputId: number;
    fieldPath: string;
    prev: string;
  }>({ capacity: 5 });

  // 실제 benchmarker stage_run 이 진행 중일 때만 loading badge 를 띄운다.
  // pass1/pass2 stage_output 이 없다고 무조건 running 으로 표시하면, 한 번도
  // 안 돌렸거나 failed 인 상태가 "extracting patterns" 처럼 잘못 보인다.
  const isRunning = () => data()?.benchmarkerRun?.status === "running";
  const isScriptwriterRunning = () => data()?.scriptwriterRun?.status === "running";
  const pass1Loading = () => isRunning() && !data()?.pass1;
  const pass2Loading = () => isRunning() && !data()?.pass2;
  const benchmarkStatusLabel = () => {
    if (!isRunning()) return null;
    if (pass1Loading()) return "building evidence";
    if (pass2Loading()) return "drafting brief";
    return "running";
  };

  createEffect(() => {
    const loaded = data();
    if (!loaded || newRunOpen() || autoOpened()) return;
    if (
      props.preselectedRanks?.length &&
      loaded.stage0Output &&
      !loaded.pass1 &&
      !loaded.pass2 &&
      !loaded.briefError
    ) {
      setAutoOpened(true);
      setNewRunOpen(true);
    }
  });

  // Global ⌘Z handler
  createEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        e.preventDefault();
        void undoLast();
      }
    };
    window.addEventListener("keydown", handler);
    onCleanup(() => window.removeEventListener("keydown", handler));
  });

  // Stage 2/5/6/7 와 동일 패턴 — benchmarker stage_run 이 완료되면 refetch.
  // 누락 시 새로 만든 brief_v{N} 가 disk/DB 에 들어가도 createResource
  // cache 가 stale 이라 VersionRail 에 V chip 이 추가되지 않는다.
  let unlistenStageEvents: (() => void) | undefined;
  onCleanup(() => unlistenStageEvents?.());
  onMount(async () => {
    try {
      unlistenStageEvents = await onStageEvent(async (ev) => {
        if (ev.stage !== "benchmarker") return;
        if (ev.event !== "completed") return;
        const currentRunId = data()?.runId;
        if (
          currentRunId != null &&
          ev.run_id != null &&
          ev.run_id !== currentRunId
        ) {
          return;
        }
        await refetch();
      });
    } catch (e) {
      console.error("Stage1Canvas onStageEvent subscribe failed", e);
    }
  });

  async function selectVersion(outputId: number) {
    const d = data();
    if (!d?.benchmarkerRun) return;
    await api.setActiveBrief({ stageRunId: d.benchmarkerRun.id, outputId });
    refetch();
  }

  async function saveField(fieldPath: string, value: string) {
    const d = data();
    if (!d?.activeOut) return;
    const prev = readFieldFromBrief(d.activeBrief, fieldPath);
    try {
      await api.saveBriefEdits({ outputId: d.activeOut.id, fieldPath, value });
      undoStack.push({ outputId: d.activeOut.id, fieldPath, prev: prev ?? "" });
      refetch();
    } catch (e) {
      console.error("saveBriefEdits failed", e);
    }
  }

  async function undoLast() {
    const entry = undoStack.pop();
    if (!entry) return;
    await api.saveBriefEdits({
      outputId: entry.outputId,
      fieldPath: entry.fieldPath,
      value: entry.prev,
    });
    refetch();
  }

  // Re-run modal entrypoint — 같은 NewRunSheet 가 첫 실행과 재실행 둘 다 처리.
  // 재실행은 default 가 "reuse" (Pass 2 만), instructions textarea 가 비어있으면
  // 옵션만으로 brief 재생성, 적혀 있으면 LLM 에 우선 지시로 주입.
  const nextSuffix = () => {
    const n = data()?.versions.length ?? 0;
    return n === 0 ? undefined : `v${n + 1}`;
  };
  const defaultPass1Mode = () =>
    (data()?.pass1 ? "reuse" : "fresh") as "fresh" | "reuse";
  const defaultTargetLength = () =>
    data()?.activeBrief?.video_proposal?.target_length_seconds;
  const canAdoptStage2 = () => {
    const loaded = data();
    return (
      !!loaded?.activeBrief &&
      !!loaded.pass2 &&
      !!loaded.activeOut?.file_path &&
      !pass2Loading() &&
      !isScriptwriterRunning() &&
      !loaded.briefError &&
      !adopting()
    );
  };

  async function adoptForStage2() {
    const loaded = data();
    if (!loaded?.activeBrief || !loaded.pass2 || !loaded.activeOut?.file_path) {
      return;
    }
    setAdopting(true);
    setAdoptError(null);
    try {
      const stageRunId = await app.runs.spawnStageRun({
        run_id: loaded.pass2.run_id,
        stage: "scriptwriter",
        args: [loaded.activeOut.file_path, "--strategy", "oneshot"],
      });
      app.setStageInitial(props.projectId, 2, {
        scriptStageRunId: stageRunId,
        brief: {
          id: loaded.activeOut?.id ?? loaded.pass2.id,
          run_id: loaded.pass2.run_id,
          stage_run_id: loaded.pass2.id,
          stage: "benchmarker",
          title: project()?.title ?? project()?.query ?? "Stage 1 brief",
          brief_id: loaded.activeBrief.brief_id ?? null,
          file_path: loaded.activeOut?.file_path ?? "",
          created_at:
            loaded.pass2.ended_at ??
            loaded.pass2.started_at ??
            Math.floor(Date.now() / 1000),
          meta_json: JSON.stringify(loaded.activeBrief),
        },
      });
      app.goStage(props.projectId, 2);
    } catch (error) {
      setAdoptError(String(error));
    } finally {
      setAdopting(false);
    }
  }

  return (
    <main
      class="col"
      style={{
        flex: 1,
        "min-width": 0,
        "min-height": 0,
        overflow: "hidden",
        background: "var(--bg-base)",
      }}
    >
      <PanelHeader
        title={
          <>
            Stage 1 <span class="muted">·</span>{" "}
            <span class="mono amber" style={{ "font-size": "16px" }}>
              "{project()?.query}"
            </span>
          </>
        }
        meta={
          <>
            <span class="mono">
              patterns.json · {data()?.patterns.length ?? 0} patterns
            </span>
            <span style={{ color: "var(--border-strong)" }}>·</span>
            <span class="mono">brief.json</span>
            <Show when={benchmarkStatusLabel()}>
              {(label) => <StatusBadge status="running">{label()}</StatusBadge>}
            </Show>
          </>
        }
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setNewRunOpen(true)}
          >
            ↻ Re-run
          </Button>
        }
      />

      <div
        style={{
          flex: 1,
          display: "grid",
          "grid-template-columns": "380px 1fr",
          "min-height": 0,
        }}
      >
        <PatternsPanel
          loading={pass1Loading()}
          patterns={data()?.patterns ?? []}
          insights={data()?.insights ?? []}
          avoid={data()?.avoid ?? []}
          evidence={data()?.evidence ?? null}
        />
        <BriefPanel
          loading={pass2Loading()}
          error={data()?.briefError ?? null}
          brief={data()?.activeBrief ?? null}
          hasPatterns={!!data()?.pass1}
          railSlot={
            <VersionRail
              versions={data()?.versions ?? []}
              onSelect={selectVersion}
            />
          }
          onEditField={saveField}
        />
      </div>

      <div
        style={{
          padding: "12px 20px",
          "border-top": "1px solid var(--border-hairline)",
          background: "var(--bg-surface)",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "flex-shrink": 0,
        }}
      >
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm">
            View patterns.json
          </Button>
          <Button variant="ghost" size="sm">
            View brief.md
          </Button>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm" onClick={() => setNewRunOpen(true)}>
            ↻ Re-run
          </Button>
          <Show when={adoptError()}>
            {(message) => <div class="stage-warning">{message()}</div>}
          </Show>
          <Button
            variant="primary"
            disabled={!canAdoptStage2()}
            onClick={adoptForStage2}
          >
            {isScriptwriterRunning()
              ? "Stage 2 Running"
              : adopting()
                ? "Starting Stage 2"
                : "Adopt & Run Stage 2"} →{" "}
            <Kbd>⌘↵</Kbd>
          </Button>
        </div>
      </div>

      <Show when={data()?.runId}>
        <NewRunSheet
          open={newRunOpen()}
          onOpenChange={setNewRunOpen}
          preselectedStage0Output={data()?.stage0Output ?? undefined}
          preselectedRanks={props.preselectedRanks}
          runId={data()!.runId!}
          defaultPass1Mode={defaultPass1Mode()}
          nextVersionSuffix={nextSuffix()}
          defaultTargetLengthS={defaultTargetLength()}
          onStarted={() => refetch()}
        />
      </Show>
    </main>
  );
}
