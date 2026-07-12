import { describe, expect, it } from "vitest";

import { parseRenderEvent } from "./parseRenderEvent";

describe("parseRenderEvent", () => {
  it("maps percent progress to rendering frames phase", () => {
    const state = parseRenderEvent({
      event: "progress",
      stage: "editor",
      scene: 38,
      total: 100,
      message: "Rendering 38%",
    });
    expect(state.percent).toBe(38);
    expect(state.currentPhase).toBe("rendering_frames");
  });
});
