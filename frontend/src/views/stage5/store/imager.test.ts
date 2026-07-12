import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecentStageAsset } from "@/api/types";
import { createImagerStore } from "./imager";

const asset: RecentStageAsset = {
  id: 1,
  run_id: 10,
  stage_run_id: 20,
  stage: "imager",
  title: "Project",
  brief_id: "brief-1",
  file_path: "output/stage5/brief-1/scenes/scene_10.png",
  created_at: 1,
  meta_json: "{}",
};

const mocks = vi.hoisted(() => ({
  listRecentStoryboards: vi.fn(async () => []),
  listRecentImagePacks: vi.fn(async () => []),
  readImageManifest: vi.fn(async () =>
    JSON.stringify({
      brief_id: "brief-1",
      scene_count: 1,
      scenes: [{ scene_idx: 1, filename: "scenes/scene_01.png" }],
    }),
  ),
}));

vi.mock("@/api/commands", () => ({
  api: {
    listRecentStoryboards: mocks.listRecentStoryboards,
    listRecentImagePacks: mocks.listRecentImagePacks,
    readImageManifest: mocks.readImageManifest,
  },
}));

describe("createImagerStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes scene PNG output paths before reading the manifest", async () => {
    const store = createImagerStore(() => 7);

    await store.refresh();
    await store.load(asset);

    expect(mocks.listRecentImagePacks).toHaveBeenCalledWith(5, 7);
    expect(mocks.readImageManifest).toHaveBeenCalledWith(
      "output/stage5/brief-1/manifest.json",
    );
    expect(store.manifest()?.scenes).toHaveLength(1);
  });

  it("uses the DB snapshot when the manifest read returns an empty document", async () => {
    mocks.readImageManifest.mockResolvedValueOnce("{}");
    const store = createImagerStore(() => 7);

    await store.load({
      ...asset,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        scene_count: 1,
        scenes: [{ scene_idx: 1, filename: "scenes/scene_01.png" }],
      }),
    });

    expect(store.manifest()?.scene_count).toBe(1);
    expect(store.manifest()?.scenes).toHaveLength(1);
  });

  it("uses the DB snapshot when the manifest file cannot be read", async () => {
    mocks.readImageManifest.mockRejectedValueOnce(new Error("missing file"));
    const store = createImagerStore(() => 7);

    await store.load({
      ...asset,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        scene_count: 1,
        scenes: [{ scene_idx: 1, filename: "scenes/scene_01.png" }],
      }),
    });

    expect(store.manifest()?.scenes).toHaveLength(1);
  });
});
