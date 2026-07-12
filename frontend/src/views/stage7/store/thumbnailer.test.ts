import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecentStageAsset } from "@/api/types";
import { createThumbnailerStore } from "./thumbnailer";

const asset: RecentStageAsset = {
  id: 1,
  run_id: 10,
  stage_run_id: 20,
  stage: "thumbnailer",
  title: "Project",
  brief_id: "brief-1",
  file_path: "output/stage7/brief-1/thumbnails/thumbnail_v03_native.png",
  created_at: 1,
  meta_json: "{}",
};

const mocks = vi.hoisted(() => ({
  listRecentBriefs: vi.fn(async () => []),
  listRecentScripts: vi.fn(async () => []),
  listRecentFinals: vi.fn(async () => []),
  listRecentThumbnailPacks: vi.fn(async () => []),
  readThumbnailPack: vi.fn(async () =>
    JSON.stringify({
      brief_id: "brief-1",
      thumbnails: [{ variant_idx: 1, filename: "thumbnail_v01_native.png" }],
      text_candidates: {
        main_text: ["오늘 버리면 1년 손해"],
        sub_label: ["오늘의 금기 3"],
      },
    }),
  ),
}));

vi.mock("@/api/commands", () => ({
  api: {
    listRecentBriefs: mocks.listRecentBriefs,
    listRecentScripts: mocks.listRecentScripts,
    listRecentFinals: mocks.listRecentFinals,
    listRecentThumbnailPacks: mocks.listRecentThumbnailPacks,
    readThumbnailPack: mocks.readThumbnailPack,
  },
}));

describe("createThumbnailerStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes thumbnail PNG output paths before reading the pack", async () => {
    const store = createThumbnailerStore(() => 7);

    await store.refresh();
    await store.load(asset);

    expect(mocks.listRecentThumbnailPacks).toHaveBeenCalledWith(5, 7);
    expect(mocks.readThumbnailPack).toHaveBeenCalledWith(
      "output/stage7/brief-1/manifest.json",
    );
    expect(store.pack()?.thumbnails).toHaveLength(1);
    expect(store.pack()?.main_text[0]).toBe("오늘 버리면 1년 손해");
  });

  it("uses merged DB snapshot text when the manifest has only thumbnail metadata", async () => {
    mocks.readThumbnailPack.mockResolvedValueOnce(
      JSON.stringify({
        brief_id: "brief-1",
        thumbnails: [{ variant_idx: 1, filename: "thumbnail_v01_native.png" }],
        text_candidates: { from_cache: false },
      }),
    );
    const store = createThumbnailerStore(() => 7);

    await store.load({
      ...asset,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        thumbnails: [{ variant_idx: 1, filename: "thumbnail_v01_native.png" }],
        text_candidates: {
          main_text: ["오늘 버리면 1년 손해"],
          sub_label: ["오늘의 금기 3"],
        },
      }),
    });

    expect(store.pack()?.thumbnails).toHaveLength(1);
    expect(store.pack()?.main_text[0]).toBe("오늘 버리면 1년 손해");
  });

  it("uses the DB snapshot when the thumbnail pack cannot be read", async () => {
    mocks.readThumbnailPack.mockRejectedValueOnce(new Error("missing file"));
    const store = createThumbnailerStore(() => 7);

    await store.load({
      ...asset,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        thumbnails: [{ variant_idx: 1, filename: "thumbnail_v01_native.png" }],
        text_candidates: {
          main_text: ["오늘 버리면 1년 손해"],
          sub_label: ["오늘의 금기 3"],
        },
      }),
    });

    expect(store.pack()?.thumbnails).toHaveLength(1);
    expect(store.pack()?.sub_label[0]).toBe("오늘의 금기 3");
  });
});
