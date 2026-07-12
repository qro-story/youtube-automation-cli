import { createRoot } from "solid-js";
import { describe, expect, it, vi, beforeEach } from "vitest";

import { createRunsStore } from "../runs";
import type { Run, StageRun } from "@/api/types";

const run: Run = {
  id: 10,
  keyword: "keyword",
  status: "running",
  started_at: 1,
  ended_at: null,
  total_cost_cents: 0,
  project_id: 7,
};

const stageRun: StageRun = {
  id: 99,
  run_id: 10,
  stage: "scriptwriter",
  stage_order: 2,
  status: "running",
  partial: false,
  started_at: 2,
  ended_at: null,
  cost_cents: 0,
  error_message: null,
};

describe("runs store", () => {
  beforeEach(() => {
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === "spawn_stage_run") return 99;
      if (cmd === "list_recent_runs") return [run];
      if (cmd === "list_stage_runs") return [stageRun];
      return [];
    });
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };
  });

  it("spawnStageRun immediately syncs recent and stage runs", async () => {
    await createRoot(async (dispose) => {
      try {
        const store = createRunsStore();

        const id = await store.spawnStageRun({
          run_id: 10,
          stage: "scriptwriter",
          args: ["brief.json"],
        });

        expect(id).toBe(99);
        expect(store.recentRuns()).toEqual([run]);
        expect(store.activeStageRuns()).toEqual([stageRun]);
      } finally {
        dispose();
      }
    });
  });
});
