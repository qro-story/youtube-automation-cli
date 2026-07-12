import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecentStageAsset, Run, StageEvent } from "@/api/types";

const brief: RecentStageAsset = {
  id: 1,
  run_id: 10,
  stage_run_id: 20,
  stage: "benchmarker",
  title: "Brief",
  brief_id: "brief-1",
  file_path: "output/stage1/brief/brief.json",
  created_at: 1,
  meta_json: "{}",
};

const script: RecentStageAsset = {
  id: 2,
  run_id: 10,
  stage_run_id: 99,
  stage: "scriptwriter",
  title: "Script",
  brief_id: "brief-1",
  file_path: "output/stage2/script/script.md",
  created_at: 2,
  meta_json: "{}",
};

const run: Run = {
  id: 10,
  keyword: "keyword",
  status: "running",
  started_at: 1,
  ended_at: null,
  total_cost_cents: 0,
  project_id: 7,
};

const mocks = vi.hoisted(() => ({
  scripts: [] as RecentStageAsset[],
  stageHandler: null as ((ev: StageEvent) => void | Promise<void>) | null,
  activityHandler: null as
    | ((
        snapshot: {
          id: number;
          run_id: number;
          stage: string;
          status: string;
        }[],
      ) => void | Promise<void>)
    | null,
  invoke: {
    listRecentBriefs: vi.fn(async () => [] as RecentStageAsset[]),
    listRecentScripts: vi.fn(async () => [] as RecentStageAsset[]),
    listStageOutputs: vi.fn(async () => []),
    listStageRuns: vi.fn(async () => []),
    readScriptFile: vi.fn(async () => ""),
    spawnStageRun: vi.fn(async () => 99),
  },
  app: {
    consumeStageInitial: vi.fn(() => null),
    setStageInitial: vi.fn(),
    goStage: vi.fn(),
    runs: {
      recentRuns: vi.fn(() => [] as Run[]),
      refresh: vi.fn(async () => undefined),
      spawnStageRun: vi.fn(async () => 99),
    },
  },
}));

vi.mock("@/api/commands", () => ({
  api: mocks.invoke,
}));

vi.mock("@/api/events", () => ({
  onStageEvent: vi.fn(async (handler: (ev: StageEvent) => void) => {
    mocks.stageHandler = handler;
    return vi.fn();
  }),
  onActivitySnapshot: vi.fn(
    async (
      handler: (
        snapshot: {
          id: number;
          run_id: number;
          stage: string;
          status: string;
        }[],
      ) => void,
    ) => {
      mocks.activityHandler = handler;
      return vi.fn();
    },
  ),
}));

vi.mock("@/router", () => ({
  useApp: () => mocks.app,
}));

import { Stage2Canvas } from "../Stage2Canvas";

describe("Stage2Canvas", () => {
  beforeEach(() => {
    mocks.scripts = [];
    mocks.stageHandler = null;
    mocks.activityHandler = null;
    mocks.invoke.listRecentBriefs.mockImplementation(async () => [brief]);
    mocks.invoke.listRecentScripts.mockImplementation(
      async () => mocks.scripts,
    );
    mocks.invoke.listStageRuns.mockResolvedValue([
      {
        id: 99,
        run_id: run.id,
        stage: "scriptwriter",
        stage_order: 2,
        status: "completed",
        partial: false,
        started_at: 1,
        ended_at: 2,
        cost_cents: 0,
        error_message: null,
      },
    ]);
    mocks.invoke.readScriptFile.mockResolvedValue(`# Generated Script

## Scene 1 - Hook
<!-- duration_s: 8, visual_hint: opening -->
첫 문장입니다.`);
    mocks.invoke.spawnStageRun.mockResolvedValue(99);
    mocks.app.runs.spawnStageRun.mockResolvedValue(99);
    mocks.app.consumeStageInitial.mockReturnValue({ brief });
    mocks.app.runs.recentRuns.mockReturnValue([run]);
    vi.clearAllMocks();
  });

  it("loads the generated script when its spawned stage run completes", async () => {
    render(() => <Stage2Canvas projectId={7} />);

    fireEvent.click(
      await screen.findByRole("button", { name: /선택한 brief로 대본 생성/ }),
    );
    await waitFor(() =>
      expect(mocks.app.runs.spawnStageRun).toHaveBeenCalled(),
    );
    await waitFor(() => expect(mocks.stageHandler).toBeTypeOf("function"));
    await waitFor(() =>
      expect(mocks.app.runs.refresh).toHaveBeenCalledTimes(1),
    );

    mocks.scripts = [script];
    await mocks.stageHandler?.({
      event: "completed",
      stage_run_id: 99,
      status: "completed",
    });

    await waitFor(() =>
      expect(mocks.invoke.readScriptFile).toHaveBeenCalledWith(
        script.file_path,
      ),
    );
    expect(screen.getByDisplayValue(/첫 문장입니다/)).toBeInTheDocument();
  });

  it("auto-runs the initial brief handed off from Stage 1", async () => {
    mocks.app.consumeStageInitial.mockReturnValue({ brief, autoRun: true });

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() =>
      expect(mocks.app.runs.spawnStageRun).toHaveBeenCalledWith({
        run_id: run.id,
        stage: "scriptwriter",
        args: [brief.file_path, "--strategy", "oneshot"],
      }),
    );
    await waitFor(() => expect(mocks.stageHandler).toBeTypeOf("function"));

    mocks.scripts = [script];
    await mocks.stageHandler?.({
      event: "completed",
      stage_run_id: 99,
      status: "completed",
    });

    await waitFor(() =>
      expect(mocks.invoke.readScriptFile).toHaveBeenCalledWith(
        script.file_path,
      ),
    );
    await waitFor(() =>
      expect(screen.getByDisplayValue(/첫 문장입니다/)).toBeInTheDocument(),
    );
  });

  it("auto-runs a handed-off brief as a new script version when a script already exists", async () => {
    mocks.app.consumeStageInitial.mockReturnValue({ brief, autoRun: true });
    mocks.scripts = [script];
    mocks.invoke.listStageOutputs.mockResolvedValueOnce([
      {
        id: 41,
        stage_run_id: 99,
        output_type: "scriptwriter_script",
        original_data_json: "{}",
        edited_data_json: null,
        user_edited: false,
        file_path: "output/stage2/script/script.md",
        status: "active",
        created_at: 2,
      },
    ]);

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() =>
      expect(mocks.app.runs.spawnStageRun).toHaveBeenCalledWith({
        run_id: run.id,
        stage: "scriptwriter",
        args: [
          brief.file_path,
          "--strategy",
          "oneshot",
          "--script-version-suffix",
          "v2",
        ],
      }),
    );
  });

  it("tracks a scriptwriter run that Stage 1 already spawned", async () => {
    mocks.app.consumeStageInitial.mockReturnValue({
      brief,
      scriptStageRunId: 99,
    });

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() => expect(mocks.stageHandler).toBeTypeOf("function"));
    expect(mocks.app.runs.spawnStageRun).not.toHaveBeenCalled();

    mocks.scripts = [script];
    await mocks.stageHandler?.({
      event: "completed",
      stage_run_id: 99,
      status: "completed",
    });

    await waitFor(() =>
      expect(mocks.invoke.readScriptFile).toHaveBeenCalledWith(
        script.file_path,
      ),
    );
    await waitFor(() =>
      expect(screen.getByDisplayValue(/첫 문장입니다/)).toBeInTheDocument(),
    );
  });

  it("does not load a stale recent script while a handed-off run is generating", async () => {
    mocks.app.consumeStageInitial.mockReturnValue({
      brief,
      scriptStageRunId: 99,
    });
    mocks.scripts = [
      {
        ...script,
        id: 3,
        stage_run_id: 88,
        file_path: "output/stage2/stale/script.md",
      },
    ];
    mocks.invoke.readScriptFile.mockRejectedValue(
      new Error("stale script should not be loaded"),
    );

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() =>
      expect(screen.getByText("대본 생성 중")).toBeInTheDocument(),
    );
    expect(mocks.invoke.readScriptFile).not.toHaveBeenCalled();
    expect(screen.getByText("대본 생성 중")).toBeInTheDocument();
    expect(screen.queryByText("No script loaded")).not.toBeInTheDocument();
  });

  it("keeps the canvas actionable when a recent script cannot be read", async () => {
    mocks.app.consumeStageInitial.mockReturnValue(null);
    mocks.scripts = [script];
    mocks.invoke.readScriptFile.mockRejectedValue(new Error("missing script"));

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() =>
      expect(mocks.invoke.readScriptFile).toHaveBeenCalledWith(
        script.file_path,
      ),
    );
    expect(screen.getByText("Stage 2 is ready")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Could not load the recent script. Select a Stage 1 brief to generate again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("No script loaded")).not.toBeInTheDocument();
  });

  it("loads a completed scriptwriter run from activity snapshots", async () => {
    mocks.app.consumeStageInitial.mockReturnValue(null);

    render(() => <Stage2Canvas projectId={7} />);

    await waitFor(() => expect(mocks.activityHandler).toBeTypeOf("function"));
    expect(mocks.invoke.readScriptFile).not.toHaveBeenCalled();

    mocks.scripts = [script];
    await mocks.activityHandler?.([
      {
        id: 99,
        run_id: run.id,
        stage: "scriptwriter",
        status: "completed",
      },
    ]);

    await waitFor(() =>
      expect(mocks.invoke.readScriptFile).toHaveBeenCalledWith(
        script.file_path,
      ),
    );
    expect(screen.getByDisplayValue(/첫 문장입니다/)).toBeInTheDocument();
  });
});
