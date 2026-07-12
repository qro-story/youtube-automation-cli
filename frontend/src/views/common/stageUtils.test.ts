import { describe, expect, it } from "vitest";

import {
  audioMetaPath,
  currentRunForProject,
  imageManifestPath,
  manifestAssetPath,
  runIdFromAssets,
  stageIndexFromSlug,
  thumbnailManifestPath,
} from "./stageUtils";

describe("stageIndexFromSlug", () => {
  it("maps the full Stage 0~7 backend contract", () => {
    expect(stageIndexFromSlug("scraper")).toBe(0);
    expect(stageIndexFromSlug("benchmarker")).toBe(1);
    expect(stageIndexFromSlug("scriptwriter")).toBe(2);
    expect(stageIndexFromSlug("tts")).toBe(3);
    expect(stageIndexFromSlug("storyboarder")).toBe(4);
    expect(stageIndexFromSlug("imager")).toBe(5);
    expect(stageIndexFromSlug("editor")).toBe(6);
    expect(stageIndexFromSlug("thumbnailer")).toBe(7);
  });

  it("falls back to Stage 0 for empty or unknown stages", () => {
    expect(stageIndexFromSlug(null)).toBe(0);
    expect(stageIndexFromSlug("unknown")).toBe(0);
  });
});

describe("currentRunForProject", () => {
  it("does not fall back to another project's run", () => {
    expect(
      currentRunForProject(
        [
          {
            id: 1,
            keyword: "project-a",
            status: "completed",
            started_at: 1,
            ended_at: null,
            total_cost_cents: 0,
            project_id: 1,
          },
        ],
        2,
      ),
    ).toBeNull();
  });
});

describe("runIdFromAssets", () => {
  it("uses the first available asset run id", () => {
    expect(
      runIdFromAssets(null, undefined, {
        id: 1,
        run_id: 10,
        stage_run_id: 20,
        stage: "scriptwriter",
        title: "Script",
        brief_id: "brief-1",
        file_path: "output/stage2/script.md",
        created_at: 1,
        meta_json: "{}",
      }),
    ).toBe(10);
  });
});

describe("manifestAssetPath", () => {
  it("respects manifest filenames that already include an asset directory", () => {
    expect(
      manifestAssetPath(
        "output/stage5/brief/manifest.json",
        "scenes/scene_01.png",
        "scenes",
      ),
    ).toBe("output/stage5/brief/scenes/scene_01.png");
  });

  it("keeps legacy bare filenames under the fallback directory", () => {
    expect(
      manifestAssetPath(
        "output/stage5/brief/manifest.json",
        "scene_01.png",
        "scenes",
      ),
    ).toBe("output/stage5/brief/scenes/scene_01.png");
  });
});

describe("output manifest path helpers", () => {
  it("keeps already-canonical pack files unchanged", () => {
    expect(audioMetaPath("output/stage3/brief/meta.json")).toBe(
      "output/stage3/brief/meta.json",
    );
    expect(imageManifestPath("output/stage5/brief/manifest.json")).toBe(
      "output/stage5/brief/manifest.json",
    );
    expect(thumbnailManifestPath("output/stage7/brief/manifest.json")).toBe(
      "output/stage7/brief/manifest.json",
    );
  });

  it("normalizes per-asset output paths back to their pack manifests", () => {
    expect(audioMetaPath("output/stage3/brief/scenes/scene_10.mp3")).toBe(
      "output/stage3/brief/meta.json",
    );
    expect(imageManifestPath("output/stage5/brief/scenes/scene_10.png")).toBe(
      "output/stage5/brief/manifest.json",
    );
    expect(
      thumbnailManifestPath(
        "output/stage7/brief/thumbnails/thumbnail_v03_native.png",
      ),
    ).toBe("output/stage7/brief/manifest.json");
  });
});
