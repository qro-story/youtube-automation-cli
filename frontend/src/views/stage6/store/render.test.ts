import { describe, expect, it } from "vitest";

import { createRenderStore } from "./render";

describe("createRenderStore", () => {
  it("tracks the active render stage run and ignores unrelated progress events", () => {
    const store = createRenderStore();

    store.acceptEvent({
      event: "progress",
      stage: "editor",
      stage_run_id: 99,
      scene: 72,
      total: 100,
    });
    expect(store.progress().percent).toBe(0);

    store.beginRun(42);
    store.acceptEvent({
      event: "progress",
      stage: "editor",
      stage_run_id: 99,
      scene: 72,
      total: 100,
    });
    expect(store.progress().percent).toBe(0);

    store.acceptEvent({
      event: "progress",
      stage: "editor",
      stage_run_id: 42,
      scene: 38,
      total: 100,
      message: "Rendering 38%",
    });
    expect(store.activeStageRunId()).toBe(42);
    expect(store.progress().percent).toBe(38);
    expect(store.progress().message).toBe("Rendering 38%");

    store.completeRun();
    expect(store.activeStageRunId()).toBeNull();
  });
});
