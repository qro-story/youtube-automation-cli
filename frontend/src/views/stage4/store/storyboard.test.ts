import { createRoot } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStoryboardStore } from "./storyboard";
import type { RecentStageAsset } from "@/api/types";

const mocks = vi.hoisted(() => ({
  listRecentScripts: vi.fn(async () => []),
  listRecentStoryboards: vi.fn(async () => []),
  readStoryboardFile: vi.fn(async () => "{}"),
}));

vi.mock("@/api/commands", () => ({
  api: {
    listRecentScripts: mocks.listRecentScripts,
    listRecentStoryboards: mocks.listRecentStoryboards,
    readStoryboardFile: mocks.readStoryboardFile,
  },
}));

describe("createStoryboardStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readStoryboardFile.mockResolvedValue("{}");
  });

  it("refreshes scripts and storyboards within the current project", async () => {
    await createRoot(async (dispose) => {
      try {
        const store = createStoryboardStore(() => 7);

        await store.refresh();

        expect(mocks.listRecentScripts).toHaveBeenCalledWith(5, 7);
        expect(mocks.listRecentStoryboards).toHaveBeenCalledWith(5, 7);
      } finally {
        dispose();
      }
    });
  });

  it("falls back to the DB snapshot when the storyboard file cannot be read", async () => {
    mocks.readStoryboardFile.mockRejectedValueOnce(new Error("missing file"));
    const asset: RecentStageAsset = {
      id: 1,
      run_id: 10,
      stage_run_id: 20,
      stage: "storyboarder",
      title: "Project",
      brief_id: "brief-1",
      file_path: "output/stage4/brief-1/storyboard.json",
      created_at: 1,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        aspect_ratio: "16:9",
        global_style: "documentary",
        scenes: [{ scene_idx: 1, label: "Hook", duration_s: 8 }],
      }),
    };

    await createRoot(async (dispose) => {
      try {
        const store = createStoryboardStore(() => 7);
        await store.load(asset);

        expect(store.doc()?.aspect_ratio).toBe("16:9");
        expect(store.doc()?.scenes).toHaveLength(1);
        expect(store.content()).toBe(asset.meta_json);
      } finally {
        dispose();
      }
    });
  });

  it("uses the DB snapshot when the readable storyboard file is empty", async () => {
    mocks.readStoryboardFile.mockResolvedValueOnce("{}");
    const asset: RecentStageAsset = {
      id: 1,
      run_id: 10,
      stage_run_id: 20,
      stage: "storyboarder",
      title: "Project",
      brief_id: "brief-1",
      file_path: "output/stage4/brief-1/storyboard.json",
      created_at: 1,
      meta_json: JSON.stringify({
        brief_id: "brief-1",
        aspect_ratio: "16:9",
        global_style: "documentary",
        scenes: [{ scene_idx: 1, label: "Hook", duration_s: 8 }],
      }),
    };

    await createRoot(async (dispose) => {
      try {
        const store = createStoryboardStore(() => 7);
        await store.load(asset);

        expect(store.doc()?.scenes).toHaveLength(1);
        expect(store.content()).toBe(asset.meta_json);
      } finally {
        dispose();
      }
    });
  });
});
