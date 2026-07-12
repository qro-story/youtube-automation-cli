import { invoke } from "@tauri-apps/api/core";

import type {
  Channel,
  ChannelProfile,
  CreateChannelInput,
  CreateProjectInput,
  CreateProjectOutput,
  DependencyStatus,
  Project,
  RecentStageAsset,
  Run,
  SpawnStageRunInput,
  StageOutput,
  StageRun,
  UpdateChannelProfileInput,
} from "./types";

function recentAssetArgs(limit: number, projectId?: number) {
  return projectId == null ? { limit } : { limit, projectId };
}

// Deviation from plan: listProjects and todayBurn pass {} as 2nd arg so that
// invoke is called as invoke("list_projects", {}) — matching test expectations
// (toHaveBeenCalledWith("list_projects", {})). The @tauri-apps/api/core invoke
// signature accepts args as optional, but the test mock checks the exact call
// signature including the second argument.
export const api = {
  listProjects: () => invoke<Project[]>("list_projects", {}),
  getProject: (id: number) => invoke<Project | null>("get_project", { id }),
  listChannels: () => invoke<Channel[]>("list_channels", {}),
  getChannelProfile: (channelSlug: string) =>
    invoke<ChannelProfile>("get_channel_profile", { channelSlug }),
  listRecentRuns: (limit = 50) => invoke<Run[]>("list_recent_runs", { limit }),
  listStageRuns: (runId: number) =>
    invoke<StageRun[]>("list_stage_runs", { runId }),
  listStageOutputs: (stageRunId: number) =>
    invoke<StageOutput[]>("list_stage_outputs", { stageRunId }),
  listRecentBriefs: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_briefs",
      recentAssetArgs(limit, projectId),
    ),
  listRecentScripts: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_scripts",
      recentAssetArgs(limit, projectId),
    ),
  listRecentAudioPacks: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_audio_packs",
      recentAssetArgs(limit, projectId),
    ),
  listRecentStoryboards: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_storyboards",
      recentAssetArgs(limit, projectId),
    ),
  listRecentImagePacks: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_image_packs",
      recentAssetArgs(limit, projectId),
    ),
  listRecentFinals: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_finals",
      recentAssetArgs(limit, projectId),
    ),
  listRecentThumbnailPacks: (limit = 5, projectId?: number) =>
    invoke<RecentStageAsset[]>(
      "list_recent_thumbnail_packs",
      recentAssetArgs(limit, projectId),
    ),
  readScriptFile: (path: string) =>
    invoke<string>("read_script_file", { path }),
  writeScriptFile: (path: string, content: string) =>
    invoke<void>("write_script_file", { path, content }),
  readAudioMeta: (path: string) => invoke<string>("read_audio_meta", { path }),
  readAudioFile: (path: string) =>
    invoke<number[]>("read_audio_file", { path }),
  readSubtitleFile: (path: string) =>
    invoke<string>("read_subtitle_file", { path }),
  readStoryboardFile: (path: string) =>
    invoke<string>("read_storyboard_file", { path }),
  writeStoryboardFile: (path: string, content: string) =>
    invoke<void>("write_storyboard_file", { path, content }),
  readImageManifest: (path: string) =>
    invoke<string>("read_image_manifest", { path }),
  readImageFile: (path: string) =>
    invoke<number[]>("read_image_file", { path }),
  readFinalMeta: (path: string) => invoke<string>("read_final_meta", { path }),
  readVideoFile: (path: string) =>
    invoke<number[]>("read_video_file", { path }),
  readThumbnailPack: (path: string) =>
    invoke<string>("read_thumbnail_pack", { path }),
  readThumbnailFile: (path: string) =>
    invoke<number[]>("read_thumbnail_file", { path }),
  openInExternal: (path: string) => invoke<void>("open_in_external", { path }),
  revealInFinder: (path: string) => invoke<void>("reveal_in_finder", { path }),
  openYoutubeVideo: (videoId: string) =>
    invoke<void>("open_youtube_video", { videoId }),
  checkDependencies: () => invoke<DependencyStatus>("check_dependencies", {}),
  todayBurn: () => invoke<number>("today_burn", {}),
  pinProject: (id: number, pinned: boolean) =>
    invoke<void>("pin_project", { id, pinned }),
  archiveProject: (id: number, archived: boolean) =>
    invoke<void>("archive_project", { id, archived }),
  updateProjectTitle: (id: number, title: string) =>
    invoke<void>("update_project_title", { id, title }),
  createChannel: (input: CreateChannelInput) =>
    invoke<Channel>("create_channel", { input }),
  updateChannelProfile: (input: UpdateChannelProfileInput) =>
    invoke<ChannelProfile>("update_channel_profile", { input }),
  createProject: (input: CreateProjectInput) =>
    invoke<CreateProjectOutput>("create_project", { input }),
  spawnStageRun: (input: SpawnStageRunInput) =>
    invoke<number>("spawn_stage_run", { input }),
  cancelStageRun: (stageRunId: number) =>
    invoke<boolean>("cancel_stage_run", { stageRunId }),
  regenerateBrief: (args: {
    runId: number;
    benchmarkerStageRunId: number;
    stage0JsonPath: string;
    instructions: string;
  }) => invoke<number>("regenerate_brief", args),
  setActiveBrief: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_brief", args),
  saveBriefEdits: (args: {
    outputId: number;
    fieldPath: string;
    value: string;
  }) => invoke<void>("save_brief_edits", args),

  setActiveScript: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_script", args),
  setActiveStoryboard: (args: { stageRunId: number; outputId: number }) =>
    invoke<void>("set_active_storyboard", args),

  saveScriptEdits: (args: { outputId: number; content: string }) =>
    invoke<void>("save_script_edits", args),

  saveSubtitleEdits: (args: {
    outputId: number;
    cues: { index: number; start_s: number; end_s: number; text: string }[];
  }) => invoke<void>("save_subtitle_edits", args),
};
