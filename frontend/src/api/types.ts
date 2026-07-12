// Tauri 백엔드에서 직렬화되는 row 들. Rust 의 ProjectRow / RunRow / StageRunRow / StageOutputRow 와 1:1.

export interface Project {
  id: number;
  slug: string;
  title: string;
  query: string;
  created_at: number;
  updated_at: number;
  pinned: boolean;
  archived: boolean;
  current_stage: string | null;
  current_status: string | null;
  total_cost_cents: number;
  runs_count: number;
  channel_slug: string | null;
  channel_display_name: string | null;
}

export interface Channel {
  id: number;
  slug: string;
  display_name: string;
  platform: string;
  platform_channel_id: string | null;
  project_count: number;
  updated_at: number;
}

export interface ChannelProfile {
  id: number;
  slug: string;
  display_name: string;
  platform: string;
  platform_channel_id: string | null;
  audience: string[];
  voice_tone: string;
  voice_avoid: string[];
  content_pillars: string[];
  avoid_patterns: string[];
  title_role: string;
  thumbnail_role: string;
  intro_policy: string;
  retention_goal_avg_percentage: number;
  updated_at: number;
}

export interface Run {
  id: number;
  keyword: string;
  status: string;
  started_at: number;
  ended_at: number | null;
  total_cost_cents: number;
  project_id: number | null;
}

export interface StageRun {
  id: number;
  run_id: number;
  stage: string;
  stage_order: number;
  status: string;
  partial: boolean;
  started_at: number | null;
  ended_at: number | null;
  cost_cents: number;
  error_message: string | null;
}

export interface StageOutput {
  id: number;
  stage_run_id: number;
  output_type: string;
  original_data_json: string;
  edited_data_json: string | null;
  user_edited: boolean;
  file_path: string | null;
  status: string;
  created_at: number;
}

export interface RecentStageAsset {
  id: number;
  run_id: number;
  stage_run_id: number;
  stage: string;
  title: string;
  brief_id: string | null;
  file_path: string;
  created_at: number;
  meta_json: string;
}

export interface DependencyStatus {
  node: boolean;
  npx: boolean;
  ffprobe: boolean;
}

export interface CreateProjectInput {
  title: string;
  query: string;
  channel_slug?: string;
  scraper_options?: CreateProjectScraperOptions;
}

export interface CreateChannelInput {
  slug: string;
  display_name: string;
  platform_channel_id?: string;
  audience?: string;
  voice_tone?: string;
  content_pillars?: string[];
  avoid_patterns?: string[];
  title_role?: string;
  thumbnail_role?: string;
  intro_policy?: string;
}

export interface UpdateChannelProfileInput {
  slug: string;
  display_name: string;
  platform_channel_id?: string;
  audience: string[];
  voice_tone: string;
  voice_avoid: string[];
  content_pillars: string[];
  avoid_patterns: string[];
  title_role: string;
  thumbnail_role: string;
  intro_policy: string;
  retention_goal_avg_percentage: number;
}

export interface CreateProjectScraperOptions {
  days?: number;
  video_type?: "long" | "short" | "all";
  regions?: string[];
  top?: number;
  min_views?: number;
  min_likes?: number;
  no_cache?: boolean;
  manual_urls?: string[];
}

export interface CreateProjectOutput {
  project_id: number;
  run_id: number;
  stage_run_id: number;
  slug: string;
}

export interface SpawnStageRunInput {
  run_id: number;
  stage: string;
  args: string[];
}

// Tauri 가 emit 하는 event payload. stdout_reader.rs 가 stdout JSON-line 위에 stage_run_id 를 합쳐서 그대로 전달.
export interface StageEvent {
  event: string;
  stage_run_id: number;
  schema_version?: number;
  stage?: string;
  run_id?: number;
  ts?: string;
  // event 별 페이로드 필드는 unknown 으로 두고 호출처가 narrow.
  [key: string]: unknown;
}

export interface ActivitySnapshot {
  id: number;
  run_id: number;
  stage: string;
  status: string;
  started_at: number | null;
  ended_at: number | null;
}

// 화면 상태 도우미.
export type ProjectStatus =
  | "running"
  | "success"
  | "error"
  | "queued"
  | "cached"
  | "idle"
  | "archived";

export const STAGE_NAMES = [
  "Scraper",
  "Benchmarker",
  "Scriptwriter",
  "TTS",
  "Storyboarder",
  "Imager",
  "Editor",
  "Thumbnailer",
] as const;

export const STAGE_PACKAGES = [
  "yt_scraper",
  "yt_benchmarker",
  "yt_scriptwriter",
  "yt_tts",
  "yt_storyboarder",
  "yt_imager",
  "yt_editor",
  "yt_thumbnailer",
] as const;
