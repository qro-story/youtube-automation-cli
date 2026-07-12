import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecentStageAsset, Run, StageEvent, StageRun } from "@/api/types";

const script: RecentStageAsset = {
  id: 1,
  run_id: 10,
  stage_run_id: 20,
  stage: "scriptwriter",
  title: "Script",
  brief_id: "brief-1",
  file_path: "output/stage2/brief/script.md",
  created_at: 1,
  meta_json: "{}",
};

const audioPack: RecentStageAsset = {
  id: 2,
  run_id: 10,
  stage_run_id: 99,
  stage: "tts",
  title: "Audio",
  brief_id: "brief-1",
  file_path: "output/stage3/brief/meta.json",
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

const ttsRun: StageRun = {
  id: 99,
  run_id: run.id,
  stage: "tts",
  stage_order: 3,
  status: "running",
  partial: false,
  started_at: 1,
  ended_at: null,
  cost_cents: 0,
  error_message: null,
};

const mocks = vi.hoisted(() => ({
  audioPacks: [] as RecentStageAsset[],
  stageRuns: [] as StageRun[],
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
    listRecentScripts: vi.fn(async () => [] as RecentStageAsset[]),
    listRecentAudioPacks: vi.fn(async () => [] as RecentStageAsset[]),
    listStageRuns: vi.fn(async () => [] as StageRun[]),
    readAudioMeta: vi.fn(async () => ""),
    readAudioFile: vi.fn(async () => [] as number[]),
    readSubtitleFile: vi.fn(async () => ""),
    spawnStageRun: vi.fn(async () => 99),
    saveSubtitleEdits: vi.fn(async () => undefined),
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

import { Stage3Canvas } from "../Stage3Canvas";

describe("Stage3Canvas", () => {
  beforeEach(() => {
    mocks.audioPacks = [];
    mocks.stageRuns = [];
    mocks.stageHandler = null;
    mocks.activityHandler = null;
    mocks.invoke.listRecentScripts.mockImplementation(async () => [script]);
    mocks.invoke.listRecentAudioPacks.mockImplementation(
      async () => mocks.audioPacks,
    );
    mocks.invoke.listStageRuns.mockImplementation(async () => mocks.stageRuns);
    mocks.invoke.readAudioMeta.mockResolvedValue(
      JSON.stringify({
        brief_id: "brief-1",
        voice: "nova",
        model: "tts-1",
        actual_duration_s: 1320,
        cost_cents: 2,
      }),
    );
    mocks.invoke.readAudioFile.mockResolvedValue([0, 1, 2]);
    mocks.invoke.readSubtitleFile.mockResolvedValue(
      "1\n00:00:01,000 --> 00:00:03,000\n첫 문장\n",
    );
    mocks.invoke.spawnStageRun.mockResolvedValue(99);
    mocks.app.runs.spawnStageRun.mockResolvedValue(99);
    mocks.app.consumeStageInitial.mockReturnValue({ script });
    mocks.app.runs.recentRuns.mockReturnValue([run]);
    URL.createObjectURL = vi.fn(() => "blob:test-audio");
    URL.revokeObjectURL = vi.fn();
    vi.clearAllMocks();
  });

  it("shows a generating review when the current TTS run is already running", async () => {
    mocks.stageRuns = [ttsRun];

    render(() => <Stage3Canvas projectId={7} />);

    expect(
      await screen.findByText("Audio + Subtitle Review"),
    ).toBeInTheDocument();
    expect(screen.getByText("실행 중인 TTS 작업 추적 중")).toBeInTheDocument();
    expect(screen.queryByText("Stage 3 is ready")).not.toBeInTheDocument();
  });

  it("loads a completed TTS run from activity snapshots", async () => {
    render(() => <Stage3Canvas projectId={7} />);

    await waitFor(() => expect(mocks.activityHandler).toBeTypeOf("function"));
    expect(mocks.invoke.readAudioMeta).not.toHaveBeenCalled();

    mocks.stageRuns = [{ ...ttsRun, status: "completed", ended_at: 2 }];
    mocks.audioPacks = [audioPack];
    await mocks.activityHandler?.([
      {
        id: 99,
        run_id: run.id,
        stage: "tts",
        status: "completed",
      },
    ]);

    await waitFor(() =>
      expect(mocks.invoke.readAudioMeta).toHaveBeenCalledWith(
        audioPack.file_path,
      ),
    );
    expect(screen.getByText("audio ready")).toBeInTheDocument();
  });

  it("does not treat failed terminal TTS events as completed audio", async () => {
    mocks.stageRuns = [ttsRun];

    render(() => <Stage3Canvas projectId={7} />);

    await waitFor(() => expect(mocks.stageHandler).toBeTypeOf("function"));
    await mocks.stageHandler?.({
      event: "completed",
      stage: "tts",
      stage_run_id: ttsRun.id,
      status: "failed",
      error: "OpenAI timeout",
    });

    expect(screen.getByText("Stage 3 is ready")).toBeInTheDocument();
    expect(screen.getByText(/Could not load the recent audio pack/i)).toBeInTheDocument();
    expect(mocks.invoke.readAudioMeta).not.toHaveBeenCalled();
  });

  it("keeps the run button enabled from the source script when recent runs are not hydrated", async () => {
    mocks.app.consumeStageInitial.mockReturnValue(null);
    mocks.app.runs.recentRuns.mockReturnValue([]);

    render(() => <Stage3Canvas projectId={7} />);

    const runButton = await screen.findByRole("button", {
      name: /선택한 대본으로 음성 합성/i,
    });
    expect(runButton).toBeEnabled();

    fireEvent.click(runButton);

    await waitFor(() =>
      expect(mocks.app.runs.spawnStageRun).toHaveBeenCalledWith({
        run_id: script.run_id,
        stage: "tts",
        args: [
          script.file_path,
          "--voice",
          "nova",
          "--model",
          "tts-1",
          "--speed",
          "1.0",
          "--language",
          "ko",
        ],
      }),
    );
  });

  it("calls saveSubtitleEdits when a cue is edited", async () => {
    const editableAudioPack: RecentStageAsset = {
      ...audioPack,
      id: 55,
      stage_run_id: 40,
      file_path: "output/stage3/run/meta.json",
    };
    mocks.audioPacks = [editableAudioPack];
    mocks.invoke.readAudioMeta.mockResolvedValue(
      JSON.stringify({
        brief_id: "x",
        voice: "nova",
        model: "tts-1",
        duration_s: 1,
      }),
    );
    mocks.invoke.readSubtitleFile.mockResolvedValue(
      "1\n00:00:00,000 --> 00:00:01,000\nold\n",
    );
    mocks.invoke.readAudioFile.mockResolvedValue([]);

    render(() => <Stage3Canvas projectId={7} />);

    const ta = (await screen.findByLabelText(
      /cue 1 text/i,
    )) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "new" } });
    fireEvent.blur(ta);

    await waitFor(() =>
      expect(mocks.invoke.saveSubtitleEdits).toHaveBeenCalledWith({
        outputId: 55,
        cues: [{ index: 1, start_s: 0, end_s: 1, text: "new" }],
      }),
    );
  });

  it("Edit SRT 토글 → 유효한 raw save → saveSubtitleEdits 가 전체 cues 로 호출", async () => {
    const editableAudioPack: RecentStageAsset = {
      ...audioPack,
      id: 77,
      stage_run_id: 40,
      file_path: "output/stage3/run/meta.json",
    };
    mocks.audioPacks = [editableAudioPack];
    mocks.invoke.readAudioMeta.mockResolvedValue(
      JSON.stringify({
        brief_id: "x",
        voice: "nova",
        model: "tts-1",
        duration_s: 5,
      }),
    );
    mocks.invoke.readSubtitleFile.mockResolvedValue(
      "1\n00:00:00,000 --> 00:00:01,000\nold\n",
    );
    mocks.invoke.readAudioFile.mockResolvedValue([]);

    render(() => <Stage3Canvas projectId={7} />);

    // Edit SRT 토글
    const toggle = await screen.findByRole("button", { name: /Edit SRT/i });
    fireEvent.click(toggle);

    // raw textarea 가 노출되고 cues 의 serialize 결과로 채워짐
    const raw = (await screen.findByLabelText(
      /raw srt editor/i,
    )) as HTMLTextAreaElement;
    fireEvent.input(raw, {
      target: {
        value:
          "1\n00:00:00,000 --> 00:00:02,000\nfresh\n\n" +
          "2\n00:00:02,000 --> 00:00:04,500\nbatch\n",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /SRT 저장/i }));

    await waitFor(() =>
      expect(mocks.invoke.saveSubtitleEdits).toHaveBeenCalledWith({
        outputId: 77,
        cues: [
          { index: 1, start_s: 0, end_s: 2, text: "fresh" },
          { index: 2, start_s: 2, end_s: 4.5, text: "batch" },
        ],
      }),
    );
  });
});
