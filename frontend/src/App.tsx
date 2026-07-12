import {
  createEffect,
  createMemo,
  createSignal,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";

import { AppProvider, useApp } from "./router";
import { Window } from "./components/shell/Window";
import { Layout } from "./components/shell/Layout";
import { Dashboard } from "./components/dashboard/Dashboard";
import { HomeRail } from "./components/dashboard/HomeRail";
import { NewProjectSheet } from "./components/dashboard/NewProjectSheet";
import { CommandPalette } from "./components/shell/CommandPalette";
import { ActivityFeed } from "./components/shell/ActivityFeed";
import { StageRail } from "./components/stage/StageRail";
import { Stage0Canvas } from "./components/stage0/Stage0Canvas";
import { Stage1Canvas } from "./components/stage1/Stage1Canvas";
import { EmptyBrick } from "@/views/common/StagePrimitives";
import {
  currentRunForProject,
  stageIndexFromSlug,
} from "@/views/common/stageUtils";
import { Stage2Canvas } from "@/views/stage2/Stage2Canvas";
import { Stage3Canvas } from "@/views/stage3/Stage3Canvas";
import { Stage4Canvas } from "@/views/stage4/Stage4Canvas";
import { Stage5Canvas } from "@/views/stage5/Stage5Canvas";
import { Stage6Canvas } from "@/views/stage6/Stage6Canvas";
import { Stage7Canvas } from "@/views/stage7/Stage7Canvas";

function StageView(props: {
  projectId: number;
  stage: number;
  preselectedRanks: number[];
  onSendToStage1: (ranks: number[]) => void;
}) {
  return (
    <Switch
      fallback={
        <main class="stage-main">
          <EmptyBrick title={`Stage ${props.stage} is not available`}>
            Choose a stage from the pipeline rail.
          </EmptyBrick>
        </main>
      }
    >
      <Match when={props.stage === 0}>
        <Stage0Canvas
          projectId={props.projectId}
          onSendToStage1={props.onSendToStage1}
        />
      </Match>
      <Match when={props.stage === 1}>
        <Stage1Canvas
          projectId={props.projectId}
          preselectedRanks={props.preselectedRanks}
        />
      </Match>
      <Match when={props.stage === 2}>
        <main class="stage-main">
          <Stage2Canvas projectId={props.projectId} />
        </main>
      </Match>
      <Match when={props.stage === 3}>
        <main class="stage-main">
          <Stage3Canvas projectId={props.projectId} />
        </main>
      </Match>
      <Match when={props.stage === 4}>
        <main class="stage-main">
          <Stage4Canvas projectId={props.projectId} />
        </main>
      </Match>
      <Match when={props.stage === 5}>
        <main class="stage-main">
          <Stage5Canvas projectId={props.projectId} />
        </main>
      </Match>
      <Match when={props.stage === 6}>
        <main class="stage-main">
          <Stage6Canvas projectId={props.projectId} />
        </main>
      </Match>
      <Match when={props.stage === 7}>
        <main class="stage-main">
          <Stage7Canvas projectId={props.projectId} />
        </main>
      </Match>
    </Switch>
  );
}

function AppShell() {
  const app = useApp();
  const [newProjectOpen, setNewProjectOpen] = createSignal(false);
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [stage1Preselect, setStage1Preselect] = createSignal<number[]>([]);
  const [refreshing, setRefreshing] = createSignal(false);
  const page = () => app.page();
  let stageRefreshTimer: number | undefined;

  const currentProject = createMemo(() => {
    const p = page();
    if (p.kind !== "stage") return null;
    return (
      app.projects.projects().find((project) => project.id === p.projectId) ??
      null
    );
  });

  const stageStatuses = createMemo(() => {
    const out: Record<number, string> = {};
    const project = currentProject();
    if (project?.current_stage) {
      const current = stageIndexFromSlug(project.current_stage);
      for (let idx = 0; idx < current; idx += 1) out[idx] = "completed";
      out[current] = project.current_status ?? "idle";
    }
    for (const stageRun of app.runs.activeStageRuns()) {
      out[stageIndexFromSlug(stageRun.stage)] = stageRun.status;
    }
    return out;
  });

  const currentRun = createMemo(() => {
    const p = page();
    if (p.kind !== "stage") return null;
    return currentRunForProject(app.runs.recentRuns(), p.projectId);
  });

  async function refreshAll() {
    setRefreshing(true);
    try {
      await Promise.all([
        app.projects.refresh(),
        app.today.refresh(),
        app.runs.refresh(),
      ]);
      const p = page();
      if (p.kind === "stage") {
        const run = currentRunForProject(app.runs.recentRuns(), p.projectId);
        if (run) await app.runs.loadStageRuns(run.id);
      }
    } finally {
      setRefreshing(false);
    }
  }

  createEffect(() => {
    const run = currentRun();
    if (run) void app.runs.loadStageRuns(run.id);
  });

  onMount(async () => {
    await Promise.all([refreshAll(), app.runs.attach()]);
    stageRefreshTimer = window.setInterval(() => {
      if (page().kind === "stage") void refreshAll();
    }, 10_000);
  });

  onCleanup(() => {
    if (stageRefreshTimer != null) window.clearInterval(stageRefreshTimer);
  });

  return (
    <Window
      projectName={
        page().kind === "stage"
          ? `~/projects/${currentProject()?.slug ?? "..."}`
          : "~/projects"
      }
      runningLabel={
        app.runs.activeStageRuns()[0]?.stage ??
        currentProject()?.current_stage ??
        undefined
      }
    >
      <Switch>
        <Match when={page().kind === "dashboard"}>
          <Layout
            rail={<HomeRail onNewProject={() => setNewProjectOpen(true)} />}
            main={
              <Dashboard
                onNewProject={() => setNewProjectOpen(true)}
                onOpenCommandPalette={() => setPaletteOpen(true)}
              />
            }
          />
        </Match>
        <Match when={page().kind === "stage"}>
          <Layout
            rail={
              <StageRail
                activeStage={(page() as { kind: "stage"; stage: number }).stage}
                onSelect={(stage) => {
                  const p = page();
                  if (p.kind === "stage") app.goStage(p.projectId, stage);
                }}
                statuses={stageStatuses()}
                refreshing={refreshing()}
                onRefresh={refreshAll}
              />
            }
            main={
              <StageView
                projectId={
                  (page() as { kind: "stage"; projectId: number }).projectId
                }
                stage={(page() as { kind: "stage"; stage: number }).stage}
                preselectedRanks={stage1Preselect()}
                onSendToStage1={(ranks) => {
                  const p = page();
                  if (p.kind !== "stage") return;
                  setStage1Preselect(ranks);
                  app.goStage(p.projectId, 1);
                }}
              />
            }
            feed={
              <ActivityFeed refreshing={refreshing()} onRefresh={refreshAll} />
            }
          />
        </Match>
      </Switch>

      <Show when={newProjectOpen()}>
        <NewProjectSheet open onOpenChange={setNewProjectOpen} />
      </Show>
      <CommandPalette
        open={paletteOpen()}
        onOpenChange={setPaletteOpen}
        onNewProject={() => setNewProjectOpen(true)}
      />
    </Window>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
