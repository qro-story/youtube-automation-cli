import { createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import { imageManifestPath } from "@/views/common/stageUtils";
import {
  parseImageManifest,
  type ImageManifest,
} from "../lib/parseImageManifest";

export function createImagerStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [storyboards, setStoryboards] = createSignal<RecentStageAsset[]>([]);
  const [imagePacks, setImagePacks] = createSignal<RecentStageAsset[]>([]);
  const [manifest, setManifest] = createSignal<ImageManifest | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextStoryboards, nextImagePacks] = await Promise.all([
      api.listRecentStoryboards(5, currentProjectId),
      api.listRecentImagePacks(5, currentProjectId),
    ]);
    setStoryboards(nextStoryboards);
    setImagePacks(nextImagePacks);
  }

  async function load(asset: RecentStageAsset) {
    let raw: string;
    try {
      raw = await api.readImageManifest(imageManifestPath(asset.file_path));
    } catch {
      raw = asset.meta_json;
    }
    let nextManifest = parseImageManifest(raw);
    if (
      nextManifest.scenes.length === 0 &&
      asset.meta_json &&
      asset.meta_json !== raw
    ) {
      const snapshot = parseImageManifest(asset.meta_json);
      if (snapshot.scenes.length > 0) {
        raw = asset.meta_json;
        nextManifest = snapshot;
      }
    }
    setManifest(nextManifest);
  }

  return { storyboards, imagePacks, manifest, refresh, load };
}

export type ImagerStore = ReturnType<typeof createImagerStore>;
