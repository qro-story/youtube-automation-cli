import { describe, expect, it } from "vitest";

import { parseThumbnailPack } from "./parseThumbnailPack";

describe("parseThumbnailPack", () => {
  it("extracts thumbnails and text candidates", () => {
    const pack = parseThumbnailPack(
      JSON.stringify({
        brief_id: "b1",
        thumbnails: [
          {
            variant_idx: 1,
            concept_label: "face",
            filename: "thumbnail_v01_native.png",
            image_prompt: "face",
            cache_hit: false,
            elapsed_s: 22,
          },
        ],
        text_candidates: { main_text: ["폭락"], sub_label: ["지금"] },
      }),
    );
    expect(pack.main_text[0]).toBe("폭락");
  });
});
