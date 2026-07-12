import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const appState = vi.hoisted(() => ({
  projects: {
    projects: vi.fn(() => [
      {
        id: 7,
        slug: "wealth",
        title: "부자 프로젝트",
        query: "부자 되는 법",
        created_at: 1,
        updated_at: 1,
        pinned: false,
        archived: false,
        current_stage: "scraper",
        current_status: "completed",
        total_cost_cents: 0,
        runs_count: 1,
        channel_slug: "maeumchapter",
        channel_display_name: "마음챕터",
      },
    ]),
  },
  today: {
    quotaPercent: vi.fn(() => 0),
    quotaUsed: vi.fn(() => 0),
  },
  runs: { refresh: vi.fn(async () => undefined) },
}));

const apiMocks = vi.hoisted(() => ({
  listRecentRuns: vi.fn(async () => [
    {
      id: 8,
      keyword: "부자 되는 법",
      status: "completed",
      started_at: 1,
      ended_at: 2,
      total_cost_cents: 0,
      project_id: 7,
    },
  ]),
  listStageRuns: vi.fn(async () => [
    {
      id: 9,
      run_id: 8,
      stage: "scraper",
      stage_order: 1,
      status: "completed",
      partial: false,
      started_at: 1,
      ended_at: 2,
      cost_cents: 0,
      error_message: null,
    },
  ]),
  listStageOutputs: vi.fn(async () => [
    {
      id: 10,
      stage_run_id: 9,
      output_type: "scraper_candidates",
      original_data_json: JSON.stringify({
        query: "부자 되는 법",
        params: {},
        candidates: [
          {
            rank: 1,
            video_id: "0xAH1onGyi8",
            title: "테스트 영상",
            channel_title: "테스트 채널",
            subscriber_count: 1000,
            duration_seconds: 480,
            type: "long",
            region: "KR",
            stats: { views: 1000, likes: 100, comments: 10 },
            scores: {
              outlier_score: 2.5,
              score_method: "channel_recent_avg",
              engagement_rate: 0.1,
            },
          },
        ],
      }),
      edited_data_json: null,
      user_edited: false,
      file_path: "output/stage0/test.json",
      status: "active",
      created_at: 1,
    },
  ]),
  openYoutubeVideo: vi.fn(async () => undefined),
}));

vi.mock("@/router", () => ({
  useApp: () => appState,
}));

vi.mock("@/api/commands", () => ({
  api: apiMocks,
}));

import { Stage0Canvas } from "../Stage0Canvas";

describe("Stage0Canvas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens the Add Search sheet from the header button", async () => {
    render(() => <Stage0Canvas projectId={7} onSendToStage1={() => {}} />);

    fireEvent.click(screen.getByText("+ Add Search"));

    expect(await screen.findByText("Add Search")).toBeInTheDocument();
  });

  it("sends selected candidates to Stage 1", async () => {
    const onSendToStage1 = vi.fn();
    render(() => (
      <Stage0Canvas projectId={7} onSendToStage1={onSendToStage1} />
    ));

    await screen.findByText("테스트 영상");
    fireEvent.click(screen.getByText("Select for Stage 1"));
    fireEvent.click(screen.getByText(/Send selected/));

    await waitFor(() => expect(onSendToStage1).toHaveBeenCalledWith([1]));
  });

  it("keeps previous candidates visible while a new scraper run is running", async () => {
    apiMocks.listStageRuns.mockResolvedValueOnce([
      {
        id: 10,
        run_id: 8,
        stage: "scraper",
        stage_order: 1,
        status: "running",
        partial: false,
        started_at: 3,
        ended_at: null,
        cost_cents: 0,
        error_message: null,
      },
      {
        id: 9,
        run_id: 8,
        stage: "scraper",
        stage_order: 1,
        status: "completed",
        partial: false,
        started_at: 1,
        ended_at: 2,
        cost_cents: 0,
        error_message: null,
      },
    ]);

    render(() => <Stage0Canvas projectId={7} onSendToStage1={() => {}} />);

    expect(await screen.findByText("테스트 영상")).toBeInTheDocument();
    expect(apiMocks.listStageOutputs).toHaveBeenCalledWith(9);
  });
});
