import { describe, expect, it } from "vitest";

import { parseStoryboard } from "./parseStoryboard";

describe("parseStoryboard", () => {
  it("normalizes global style and scene prompts", () => {
    const doc = parseStoryboard(
      JSON.stringify({
        brief_id: "b1",
        aspect_ratio: "9:16",
        global_style: "cinematic documentary",
        scenes: [
          {
            scene_idx: 1,
            label: "Hook",
            duration_s: 8,
            visual_hint_ko: "차트",
            image_prompt: "cinematic chart",
          },
        ],
      }),
    );
    expect(doc.scenes[0].image_prompt).toContain("chart");
  });
});
