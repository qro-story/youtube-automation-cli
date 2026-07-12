import { describe, expect, it } from "vitest";

import { parseImageManifest } from "./parseImageManifest";

describe("parseImageManifest", () => {
  it("extracts scene count and regen state", () => {
    const doc = parseImageManifest(
      JSON.stringify({
        brief_id: "b1",
        quality: "medium",
        aspect_ratio: "9:16",
        scene_count: 3,
        scenes: [
          {
            scene_idx: 1,
            label: "Hook",
            filename: "scene_01.png",
            cache_hit: false,
            elapsed_s: 12.4,
          },
        ],
      }),
    );
    expect(doc.scene_count).toBe(3);
    expect(doc.scenes[0].elapsed_s).toBe(12.4);
  });
});
