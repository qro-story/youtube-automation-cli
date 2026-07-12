import { createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import { thumbnailManifestPath } from "@/views/common/stageUtils";
import {
  parseThumbnailPack,
  type ThumbnailPack,
} from "../lib/parseThumbnailPack";

export function createThumbnailerStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [briefs, setBriefs] = createSignal<RecentStageAsset[]>([]);
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [finals, setFinals] = createSignal<RecentStageAsset[]>([]);
  const [thumbnailPacks, setThumbnailPacks] = createSignal<RecentStageAsset[]>(
    [],
  );
  const [pack, setPack] = createSignal<ThumbnailPack | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextBriefs, nextScripts, nextFinals, nextThumbnailPacks] =
      await Promise.all([
        api.listRecentBriefs(5, currentProjectId),
        api.listRecentScripts(5, currentProjectId),
        api.listRecentFinals(5, currentProjectId),
        api.listRecentThumbnailPacks(5, currentProjectId),
      ]);
    setBriefs(nextBriefs);
    setScripts(nextScripts);
    setFinals(nextFinals);
    setThumbnailPacks(nextThumbnailPacks);
  }

  async function load(asset: RecentStageAsset) {
    let raw: string;
    try {
      raw = await api.readThumbnailPack(thumbnailManifestPath(asset.file_path));
    } catch {
      raw = asset.meta_json;
    }
    let nextPack = parseThumbnailPack(raw);
    if (asset.meta_json && asset.meta_json !== raw) {
      const snapshot = parseThumbnailPack(asset.meta_json);
      const snapshotHasText =
        snapshot.main_text.length > 0 || snapshot.sub_label.length > 0;
      const currentHasText =
        nextPack.main_text.length > 0 || nextPack.sub_label.length > 0;
      if (
        snapshot.thumbnails.length > nextPack.thumbnails.length ||
        (snapshotHasText && !currentHasText)
      ) {
        raw = asset.meta_json;
        nextPack = snapshot;
      }
    }
    setPack(nextPack);
  }

  return { briefs, scripts, finals, thumbnailPacks, pack, refresh, load };
}

export type ThumbnailerStore = ReturnType<typeof createThumbnailerStore>;
