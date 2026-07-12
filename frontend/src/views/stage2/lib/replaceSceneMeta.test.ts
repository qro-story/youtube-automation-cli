import { describe, expect, it } from "vitest";

import { replaceSceneMeta } from "./replaceSceneMeta";

describe("replaceSceneMeta", () => {
  it("updates one scene metadata comment", () => {
    const next = replaceSceneMeta(
      "## Scene 1 — Hook\n<!-- duration_s: 8, visual_hint: old -->\n본문",
      1,
      12,
      "new hint",
    );
    expect(next).toContain("duration_s: 12");
    expect(next).toContain("new hint");
  });
});
