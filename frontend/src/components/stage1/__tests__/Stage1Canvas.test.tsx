import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  api: {
    listRecentRuns: vi.fn(async () => []),
    listStageRuns: vi.fn(async () => []),
    listStageOutputs: vi.fn(async () => []),
    spawnStageRun: vi.fn(async () => 99),
    regenerateBrief: vi.fn(async () => 21),
    setActiveBrief: vi.fn(async () => undefined),
    saveBriefEdits: vi.fn(async () => undefined),
  },
  app: {
    projects: {
      projects: vi.fn(() => [
        {
          id: 7,
          slug: "project",
          title: "Project",
          query: "keyword",
        },
      ]),
    },
    setStageInitial: vi.fn(),
    goStage: vi.fn(),
    runs: {
      spawnStageRun: vi.fn(async () => 99),
    },
  },
}));

const eventMocks = vi.hoisted(() => ({
  stageEventHandler: null as
    | ((ev: Record<string, unknown>) => void | Promise<void>)
    | null,
}));

const run = {
  id: 10,
  keyword: "keyword",
  status: "running",
  started_at: 1,
  ended_at: null,
  total_cost_cents: 0,
  project_id: 7,
};

const benchmarkerRun = {
  id: 20,
  run_id: 10,
  stage: "benchmarker",
  stage_order: 1,
  status: "completed",
  partial: false,
  started_at: 1,
  ended_at: 2,
  cost_cents: 0,
  error_message: null,
};

const runningScriptwriterRun = {
  id: 21,
  run_id: 10,
  stage: "scriptwriter",
  stage_order: 2,
  status: "running",
  partial: false,
  started_at: 3,
  ended_at: null,
  cost_cents: 0,
  error_message: null,
};

const briefOutput = {
  id: 30,
  stage_run_id: 20,
  output_type: "brief",
  original_data_json: JSON.stringify({
    brief_id: "brief-1",
    video_proposal: {
      title_primary: "Title",
      title_alternatives: [],
      hook_first_5s: "Hook",
      target_length_seconds: 60,
      target_type: "long",
    },
    structure: [],
    key_talking_points: [],
    source_query: "keyword",
    source_candidates: 5,
    metadata: {
      captions_available: 4,
      analyzed_videos: 5,
      transcript_evidence_packs: 5,
      transcript_llm_digests: 2,
      comments_analyzed: 0,
    },
  }),
  edited_data_json: null,
  user_edited: false,
  file_path: "output/stage1/brief/brief.json",
  status: "completed",
  created_at: 2,
};

const patternsOutput = {
  id: 31,
  stage_run_id: 20,
  output_type: "patterns",
  original_data_json: JSON.stringify({
    patterns_observed: [{ pattern: "Pattern text", evidence: ["video-1"] }],
    top_outlier_insights: [
      {
        video_id: "video-1",
        title: "Outlier title",
        why_it_worked: "Strong deadline framing",
      },
    ],
  }),
  edited_data_json: null,
  user_edited: false,
  file_path: "output/stage1/brief/patterns.json",
  status: "completed",
  created_at: 2,
};

const briefOutputWithAvoid = {
  ...briefOutput,
  original_data_json: JSON.stringify({
    brief_id: "brief-1",
    video_proposal: {
      title_primary: "Title",
      title_alternatives: [],
      hook_first_5s: "Hook",
      target_length_seconds: 60,
      target_type: "long",
    },
    structure: [],
    key_talking_points: [],
    analysis: {
      patterns_observed: ["Pattern text"],
      top_outlier_insights: [
        {
          video_id: "video-1",
          title: "Outlier title",
          why_it_worked: "Strong deadline framing",
        },
      ],
      what_to_avoid: ["날짜를 너무 먼 미래로 잡아 데드라인 효과를 흐리는 것"],
    },
  }),
};

vi.mock("@/api/commands", () => ({
  api: mocks.api,
}));

vi.mock("@/router", () => ({
  useApp: () => mocks.app,
}));

vi.mock("@/api/events", () => ({
  onStageEvent: vi.fn(async (handler) => {
    eventMocks.stageEventHandler = handler;
    return () => {
      eventMocks.stageEventHandler = null;
    };
  }),
  onActivitySnapshot: vi.fn(async () => () => {}),
}));

import { Stage1Canvas } from "../Stage1Canvas";

describe("Stage1Canvas", () => {
  beforeEach(() => {
    mocks.api.listRecentRuns.mockResolvedValue([]);
    mocks.api.listStageRuns.mockResolvedValue([]);
    mocks.api.listStageOutputs.mockResolvedValue([]);
    vi.clearAllMocks();
  });

  it("keeps the bottom action bar inside the shell viewport", () => {
    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    expect(screen.getByRole("main")).toHaveStyle({
      "min-height": "0",
      overflow: "hidden",
    });

    const footer = screen.getByRole("button", {
      name: "View patterns.json",
    }).parentElement?.parentElement;

    expect(footer).toHaveStyle({
      "flex-shrink": "0",
    });
  });

  it("starts Stage 2 and hands its active run to the scriptwriter canvas", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs.mockResolvedValue([briefOutput]);

    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    const stage2Button = await screen.findByRole("button", { name: /Stage 2/ });
    await waitFor(() =>
      expect(stage2Button).toHaveAttribute("aria-disabled", "false"),
    );
    fireEvent.click(stage2Button);

    await waitFor(() =>
      expect(mocks.app.runs.spawnStageRun).toHaveBeenCalledWith({
        run_id: benchmarkerRun.run_id,
        stage: "scriptwriter",
        args: [briefOutput.file_path, "--strategy", "oneshot"],
      }),
    );
    await waitFor(() =>
      expect(mocks.app.setStageInitial).toHaveBeenCalledWith(
        7,
        2,
        expect.objectContaining({
          scriptStageRunId: 99,
          brief: expect.objectContaining({
            file_path: briefOutput.file_path,
            stage: "benchmarker",
            stage_run_id: benchmarkerRun.id,
          }),
        }),
      ),
    );
    expect(mocks.app.goStage).toHaveBeenCalledWith(7, 2);
  });

  it("shows brief avoid notes in the left evidence panel", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs.mockResolvedValue([
      patternsOutput,
      briefOutputWithAvoid,
    ]);

    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    expect(await screen.findByText("What to avoid")).toBeInTheDocument();
    expect(
      screen.getByText("날짜를 너무 먼 미래로 잡아 데드라인 효과를 흐리는 것"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Analysis")).not.toBeInTheDocument();
  });

  it("shows transcript evidence pack status in the left panel", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs.mockResolvedValue([patternsOutput, briefOutput]);

    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    expect(await screen.findByText("Evidence Pack")).toBeInTheDocument();
    expect(screen.getByText("captions")).toBeInTheDocument();
    expect(screen.getByText("4/5")).toBeInTheDocument();
    expect(screen.getByText("packs")).toBeInTheDocument();
    expect(screen.getByText("digests")).toBeInTheDocument();
  });

  it("does not start another Stage 2 run while scriptwriter is already running", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([
      benchmarkerRun,
      runningScriptwriterRun,
    ]);
    mocks.api.listStageOutputs.mockResolvedValue([briefOutput]);

    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    const stage2Button = await screen.findByRole("button", {
      name: /Stage 2 Running/,
    });
    expect(stage2Button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(stage2Button);
    expect(mocks.app.runs.spawnStageRun).not.toHaveBeenCalled();
  });
});

const briefV2 = {
  ...briefOutput,
  id: 32,
  status: "active",
  file_path: "output/stage1/brief/brief_v2.json",
  created_at: 3,
  original_data_json: JSON.stringify({
    brief_id: "brief-1",
    video_proposal: {
      title_primary: "Title V2",
      title_alternatives: [],
      hook_first_5s: "Hook V2",
      target_length_seconds: 60,
      target_type: "long",
    },
    structure: [],
    key_talking_points: [],
  }),
};

const briefV1Inactive = { ...briefOutput, status: "inactive" };

describe("Stage1Canvas multi-version", () => {
  beforeEach(() => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    eventMocks.stageEventHandler = null;
    vi.clearAllMocks();
  });

  it("renders V2 (active) content when V1 inactive + V2 active", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs.mockResolvedValue([briefV1Inactive, briefV2]);
    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);
    expect(await screen.findByText("Title V2")).toBeInTheDocument();
  });

  it("clicking V1 dispatches setActiveBrief", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs.mockResolvedValue([briefV1Inactive, briefV2]);
    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);
    await screen.findByText("Title V2");
    fireEvent.click(screen.getByRole("button", { name: "V1" }));
    await waitFor(() =>
      expect(mocks.api.setActiveBrief).toHaveBeenCalledWith({
        stageRunId: 20,
        outputId: 30,
      }),
    );
  });

  it("refetches and surfaces V2 when benchmarker stage-event 'completed' arrives", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([benchmarkerRun]);
    mocks.api.listStageOutputs
      .mockResolvedValueOnce([briefOutput])
      .mockResolvedValueOnce([briefV1Inactive, briefV2]);

    render(() => <Stage1Canvas projectId={7} preselectedRanks={[]} />);

    await screen.findByText("Title");
    expect(screen.queryByText("Title V2")).not.toBeInTheDocument();

    await waitFor(() => expect(eventMocks.stageEventHandler).not.toBeNull());

    await eventMocks.stageEventHandler!({
      event: "completed",
      stage: "benchmarker",
      stage_run_id: 20,
      run_id: 10,
    });

    await waitFor(() =>
      expect(screen.getByText("Title V2")).toBeInTheDocument(),
    );
  });
});
