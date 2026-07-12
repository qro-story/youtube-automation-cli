import type { RecentStageAsset, Run } from "@/api/types";

export const STAGE_SLUGS: Record<number, string> = {
  0: "scraper",
  1: "benchmarker",
  2: "scriptwriter",
  3: "tts",
  4: "storyboarder",
  5: "imager",
  6: "editor",
  7: "thumbnailer",
};

const STAGE_INDEX: Record<string, number> = Object.fromEntries(
  Object.entries(STAGE_SLUGS).map(([idx, slug]) => [slug, Number(idx)]),
);

export const STAGE_LABELS = [
  "Scraper",
  "Benchmarker",
  "Scriptwriter",
  "TTS",
  "Storyboarder",
  "Imager",
  "Editor",
  "Thumbnailer",
] as const;

export function stageIndexFromSlug(stage: string | null | undefined): number {
  return stage ? (STAGE_INDEX[stage] ?? 0) : 0;
}

export function currentRunForProject(
  runs: Run[],
  projectId: number,
): Run | null {
  return runs.find((r) => r.project_id === projectId) ?? null;
}

export function runIdFromAssets(
  ...assets: Array<RecentStageAsset | null | undefined>
): number | null {
  for (const asset of assets) {
    if (asset) return asset.run_id;
  }
  return null;
}

export function assetLabel(asset: RecentStageAsset | null): string {
  if (!asset) return "No source selected";
  return asset.brief_id ? `${asset.title} · ${asset.brief_id}` : asset.title;
}

export function parentDir(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? path : path.slice(0, idx);
}

function basename(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? path : path.slice(idx + 1);
}

function dirname(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? "" : path.slice(0, idx);
}

function joinPath(dir: string, file: string): string {
  return dir ? `${dir}/${file}` : file;
}

export function outputManifestPath(
  path: string,
  assetDir: string,
  manifest: string,
): string {
  const clean = path.replace(/\/+$/, "");
  if (!clean) return "";
  if (basename(clean) === manifest) return clean;

  const parent = dirname(clean);
  if (basename(parent) === assetDir) {
    return joinPath(dirname(parent), manifest);
  }
  return joinPath(parent, manifest);
}

export function audioMetaPath(path: string): string {
  return outputManifestPath(path, "scenes", "meta.json");
}

export function imageManifestPath(path: string): string {
  return outputManifestPath(path, "scenes", "manifest.json");
}

export function thumbnailManifestPath(path: string): string {
  return outputManifestPath(path, "thumbnails", "manifest.json");
}

export function manifestAssetPath(
  manifestPath: string,
  filename: string,
  fallbackDir?: string,
): string {
  const clean = filename.replace(/^\/+/, "");
  if (!clean) return "";
  const base = parentDir(manifestPath);
  if (clean.includes("/") || !fallbackDir) return `${base}/${clean}`;
  return `${base}/${fallbackDir}/${clean}`;
}

export function formatSeconds(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0s";
  const min = Math.floor(value / 60);
  const sec = Math.round(value % 60);
  return min > 0 ? `${min}:${String(sec).padStart(2, "0")}` : `${sec}s`;
}

export function formatBytes(value?: number): string {
  if (!value) return "0 KB";
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function dollars(cents?: number): string {
  return `$${((cents ?? 0) / 100).toFixed(2)}`;
}
