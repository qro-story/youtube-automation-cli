import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../commands";

afterEach(() => {
  vi.restoreAllMocks();
});

// Note: @tauri-apps/api/core invoke() signature is invoke(cmd, args={}, options) and
// always calls __TAURI_INTERNALS__.invoke(cmd, args, options) — the 3rd arg (options)
// is always passed (as undefined when not supplied). We check only the first 2 args.
describe("api wrappers", () => {
  it("listProjects passes through", async () => {
    const invoke = vi.fn(async () => [{ id: 1, slug: "s", title: "t" }]);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    const out = await api.listProjects();
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual(["list_projects", {}]);
    expect(out[0].id).toBe(1);
  });

  it("createProject sends nested input", async () => {
    const invoke = vi.fn(async () => ({
      project_id: 7,
      run_id: 8,
      stage_run_id: 9,
      slug: "s",
    }));
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.createProject({ title: "T", query: "q" });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "create_project",
      { input: { title: "T", query: "q" } },
    ]);
  });

  it("createProject sends scraper options", async () => {
    const invoke = vi.fn(async () => ({
      project_id: 7,
      run_id: 8,
      stage_run_id: 9,
      slug: "s",
    }));
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.createProject({
      title: "T",
      query: "q",
      scraper_options: {
        days: 90,
        video_type: "long",
        regions: ["KR", "JP"],
        top: 40,
        min_views: 1000,
        min_likes: 10,
        no_cache: true,
      },
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "create_project",
      {
        input: {
          title: "T",
          query: "q",
          scraper_options: {
            days: 90,
            video_type: "long",
            regions: ["KR", "JP"],
            top: 40,
            min_views: 1000,
            min_likes: 10,
            no_cache: true,
          },
        },
      },
    ]);
  });

  it("openYoutubeVideo sends video id only", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.openYoutubeVideo("e60cvOZr_vY");
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "open_youtube_video",
      { videoId: "e60cvOZr_vY" },
    ]);
  });

  it("cancelStageRun returns boolean", async () => {
    const invoke = vi.fn(async () => true);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    const ok = await api.cancelStageRun(42);
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "cancel_stage_run",
      { stageRunId: 42 },
    ]);
    expect(ok).toBe(true);
  });

  it("stage asset wrappers pass exact command names", async () => {
    const invoke = vi.fn(async () => []);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.listRecentImagePacks(5);
    await api.listRecentStoryboards(5, 42);
    await api.readAudioFile("output/stage3/a/audio.mp3");
    await api.readSubtitleFile("output/stage3/a/subtitles.srt");
    await api.readImageManifest("output/stage5/a/manifest.json");
    await api.readThumbnailFile("output/stage7/a/thumbnails/v1.png");
    await api.checkDependencies();
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "list_recent_image_packs",
      { limit: 5 },
    ]);
    expect(invoke.mock.calls[1].slice(0, 2)).toEqual([
      "list_recent_storyboards",
      { limit: 5, projectId: 42 },
    ]);
    expect(invoke.mock.calls[2].slice(0, 2)).toEqual([
      "read_audio_file",
      { path: "output/stage3/a/audio.mp3" },
    ]);
    expect(invoke.mock.calls[3].slice(0, 2)).toEqual([
      "read_subtitle_file",
      { path: "output/stage3/a/subtitles.srt" },
    ]);
    expect(invoke.mock.calls[4].slice(0, 2)).toEqual([
      "read_image_manifest",
      { path: "output/stage5/a/manifest.json" },
    ]);
    expect(invoke.mock.calls[5].slice(0, 2)).toEqual([
      "read_thumbnail_file",
      { path: "output/stage7/a/thumbnails/v1.png" },
    ]);
    expect(invoke.mock.calls[6].slice(0, 2)).toEqual([
      "check_dependencies",
      {},
    ]);
  });
});

describe("Stage 1 brief feedback commands", () => {
  it("regenerateBrief invokes regenerate_brief and returns new stage_run_id", async () => {
    const invoke = vi.fn(async () => 42);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    const r = await api.regenerateBrief({
      runId: 10,
      benchmarkerStageRunId: 20,
      stage0JsonPath: "/x/stage0.json",
      instructions: "hook 도발적으로",
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "regenerate_brief",
      {
        runId: 10,
        benchmarkerStageRunId: 20,
        stage0JsonPath: "/x/stage0.json",
        instructions: "hook 도발적으로",
      },
    ]);
    expect(r).toBe(42);
  });

  it("setActiveBrief invokes set_active_brief", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.setActiveBrief({ stageRunId: 20, outputId: 31 });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "set_active_brief",
      { stageRunId: 20, outputId: 31 },
    ]);
  });

  it("saveBriefEdits invokes save_brief_edits", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.saveBriefEdits({
      outputId: 31,
      fieldPath: "video_proposal.title_primary",
      value: "new title",
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "save_brief_edits",
      {
        outputId: 31,
        fieldPath: "video_proposal.title_primary",
        value: "new title",
      },
    ]);
  });
});

describe("Stage 2 script feedback commands", () => {
  it("setActiveScript invokes set_active_script", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.setActiveScript({ stageRunId: 21, outputId: 41 });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "set_active_script",
      { stageRunId: 21, outputId: 41 },
    ]);
  });

  it("saveScriptEdits invokes save_script_edits with content", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.saveScriptEdits({
      outputId: 41,
      content: "# new\n\n## Scene 1\n\nupdated\n",
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "save_script_edits",
      { outputId: 41, content: "# new\n\n## Scene 1\n\nupdated\n" },
    ]);
  });

  it("saveSubtitleEdits invokes save_subtitle_edits", async () => {
    const invoke = vi.fn(async () => undefined);
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
    await api.saveSubtitleEdits({
      outputId: 42,
      cues: [
        { index: 1, start_s: 0, end_s: 1, text: "안녕" },
        { index: 2, start_s: 1, end_s: 2, text: "여러분" },
      ],
    });
    expect(invoke.mock.calls[0].slice(0, 2)).toEqual([
      "save_subtitle_edits",
      {
        outputId: 42,
        cues: [
          { index: 1, start_s: 0, end_s: 1, text: "안녕" },
          { index: 2, start_s: 1, end_s: 2, text: "여러분" },
        ],
      },
    ]);
  });
});
