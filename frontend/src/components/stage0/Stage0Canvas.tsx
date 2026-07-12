import { Show, createMemo, createResource, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { PanelHeader } from "@/components/shell/PanelHeader";
import { BottomStatusBar } from "@/components/shell/BottomStatusBar";
import { CandidateGrid, type GridState } from "./CandidateGrid";
import type { Candidate } from "./CandidateCard";
import { NewSearchSheet } from "./NewSearchSheet";
import { ScraperRunSummary } from "./ScraperRunSummary";
import { summarizeScraperPayload, type ScraperSummary } from "./scraperSummary";
import { api } from "@/api/commands";
import { useApp } from "@/router";
import type { StageRun } from "@/api/types";

interface Props {
  projectId: number;
  onSendToStage1: (selectedRanks: number[]) => void;
}

export function Stage0Canvas(props: Props) {
  const { projects } = useApp();
  const [selected, setSelected] = createSignal<Set<number>>(new Set());
  const [newSearchOpen, setNewSearchOpen] = createSignal(false);

  const project = createMemo(() =>
    projects.projects().find((p) => p.id === props.projectId),
  );

  type StageData = {
    state: GridState;
    candidates: Candidate[];
    stageRun: StageRun | null;
    summary: ScraperSummary | null;
  };

  async function loadScraperRunOutput(
    scraperRun: StageRun,
    state: GridState = "results",
  ): Promise<StageData> {
    const outs = await api.listStageOutputs(scraperRun.id);
    const top = outs.find(
      (o) =>
        o.output_type === "scraper_candidates" ||
        o.output_type === "scraper_result",
    );
    if (!top)
      return {
        state: "empty",
        candidates: [],
        stageRun: scraperRun,
        summary: null,
      };
    try {
      const parsed = JSON.parse(top.original_data_json);
      const cs: Candidate[] = parsed.candidates ?? [];
      const summary = summarizeScraperPayload(parsed, top.file_path);
      return {
        state: cs.length > 0 ? state : "empty",
        candidates: cs,
        stageRun: scraperRun,
        summary,
      };
    } catch {
      return {
        state: "error",
        candidates: [],
        stageRun: scraperRun,
        summary: null,
      };
    }
  }

  // Stage 0 의 가장 최근 stage_run 을 찾고, 그 stage_run 의 stage_outputs 에서 candidates 를 꺼냄.
  const [stageData] = createResource(
    () => project(),
    async (p): Promise<StageData> => {
      if (!p)
        return {
          state: "loading",
          candidates: [],
          stageRun: null,
          summary: null,
        };
      const recent = await api.listRecentRuns(50);
      const myRun = recent.find((r) => r.project_id === p.id);
      if (!myRun)
        return {
          state: "loading",
          candidates: [],
          stageRun: null,
          summary: null,
        };
      const sruns = await api.listStageRuns(myRun.id);
      // 같은 프로젝트에서 scraper 를 여러 번 재실행하면 stage_order 가 같은
      // row 가 여러 개 쌓이므로, 가장 최근(id 가 큰) scraper run 을 사용한다.
      const scraperRuns = sruns
        .filter((s) => s.stage === "scraper")
        .sort((a, b) => b.id - a.id);
      const scraperRun = scraperRuns[0];
      if (!scraperRun)
        return {
          state: "loading",
          candidates: [],
          stageRun: null,
          summary: null,
        };
      const previousCompletedRun = scraperRuns.find(
        (s) => s.status === "completed",
      );
      if (scraperRun.status === "running") {
        if (previousCompletedRun) {
          const previous = await loadScraperRunOutput(
            previousCompletedRun,
            "stale",
          );
          return {
            ...previous,
            stageRun: scraperRun,
          };
        }
        return {
          state: "loading",
          candidates: [],
          stageRun: scraperRun,
          summary: null,
        };
      }
      if (scraperRun.status === "failed") {
        if (previousCompletedRun) {
          const previous = await loadScraperRunOutput(
            previousCompletedRun,
            "stale",
          );
          return {
            ...previous,
            stageRun: scraperRun,
          };
        }
        return {
          state: "error",
          candidates: [],
          stageRun: scraperRun,
          summary: null,
        };
      }
      // completed → stage_outputs 의 첫 번째 row 에서 file_path 의 JSON 을 frontend 가 직접 읽을 수 없음 (sandbox).
      // 대신 stage_outputs.original_data_json 안에 candidates 가 들어 있다면 그것을 사용.
      return loadScraperRunOutput(scraperRun);
    },
  );

  function toggle(rank: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rank)) next.delete(rank);
      else next.add(rank);
      return next;
    });
  }

  async function openYoutube(videoId: string) {
    await api.openYoutubeVideo(videoId);
  }

  return (
    <main
      class="col dashboard-main"
      style={{ flex: 1, "min-width": 0, background: "var(--bg-base)" }}
    >
      <PanelHeader
        title={
          <>
            Stage 0 <span class="muted">·</span>{" "}
            <span class="mono amber" style={{ "font-size": "16px" }}>
              "{project()?.query}"
            </span>
          </>
        }
        meta={
          <>
            <Show when={stageData()?.state === "loading"}>
              <StatusBadge status="running">scraping</StatusBadge>
            </Show>
            <Show when={stageData()?.state === "results"}>
              <span class="mono">
                {stageData()?.candidates.length} candidates
              </span>
            </Show>
          </>
        }
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNewSearchOpen(true)}
            >
              + Add Search
            </Button>
            <Button
              variant="primary"
              disabled={selected().size === 0}
              onClick={() => props.onSendToStage1([...selected()])}
            >
              Send selected → <Kbd>⌘↵</Kbd>
            </Button>
          </>
        }
      />

      <ScraperRunSummary summary={stageData()?.summary ?? null} />

      <CandidateGrid
        candidates={stageData()?.candidates ?? []}
        state={stageData()?.state ?? "loading"}
        selected={selected()}
        onToggle={toggle}
        onOpen={openYoutube}
      />

      <BottomStatusBar
        freshness={`${stageData()?.candidates.length ?? 0} candidates · selected ${selected().size}`}
        hints={[
          { keys: ["space"], label: "select" },
          { keys: ["⌘↵"], label: "send" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />

      <Show when={newSearchOpen()}>
        <NewSearchSheet
          open
          onOpenChange={setNewSearchOpen}
          existingRunId={stageData()?.stageRun?.run_id}
          initialQuery={project()?.query}
        />
      </Show>
    </main>
  );
}
