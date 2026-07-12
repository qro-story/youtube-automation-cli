import {
  createContext,
  createSignal,
  useContext,
  type ParentComponent,
} from "solid-js";

import { createProjectsStore, type ProjectsStore } from "./store/projects";
import { createRunsStore, type RunsStore } from "./store/runs";
import { createTodayStore, type TodayStore } from "./store/today";
import type { RecentStageAsset } from "./api/types";

export type Page =
  | { kind: "dashboard" }
  | { kind: "stage"; projectId: number; stage: number };

export interface StageInitialPayload {
  autoRun?: boolean;
  scriptStageRunId?: number;
  brief?: RecentStageAsset;
  script?: RecentStageAsset;
  audioPack?: RecentStageAsset;
  storyboard?: RecentStageAsset;
  imagePack?: RecentStageAsset;
  finalPack?: RecentStageAsset;
}

interface AppContextValue {
  page: () => Page;
  goDashboard: () => void;
  goStage: (projectId: number, stage: number) => void;
  setStageInitial: (
    projectId: number,
    stage: number,
    payload: StageInitialPayload,
  ) => void;
  consumeStageInitial: (
    projectId: number,
    stage: number,
  ) => StageInitialPayload | null;
  projects: ProjectsStore;
  runs: RunsStore;
  today: TodayStore;
}

const Ctx = createContext<AppContextValue>();

export const AppProvider: ParentComponent = (props) => {
  const [page, setPage] = createSignal<Page>({ kind: "dashboard" });
  const [stageInitials, setStageInitials] = createSignal<
    Record<string, StageInitialPayload>
  >({});

  const projects = createProjectsStore();
  const runs = createRunsStore();
  const today = createTodayStore();

  const value: AppContextValue = {
    page,
    goDashboard: () => setPage({ kind: "dashboard" }),
    goStage: (projectId, stage) => setPage({ kind: "stage", projectId, stage }),
    setStageInitial: (projectId, stage, payload) =>
      setStageInitials((prev) => ({
        ...prev,
        [`${projectId}:${stage}`]: payload,
      })),
    consumeStageInitial: (projectId, stage) => {
      const key = `${projectId}:${stage}`;
      const payload = stageInitials()[key] ?? null;
      if (payload) {
        setStageInitials((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
      return payload;
    },
    projects,
    runs,
    today,
  };

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
};

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppProvider not mounted");
  return v;
}
