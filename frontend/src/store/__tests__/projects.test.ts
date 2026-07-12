import { createRoot } from "solid-js";
import { describe, expect, it, vi, beforeEach } from "vitest";

import { createProjectsStore } from "../projects";
import type { Project } from "@/api/types";

const sample: Project = {
  id: 1,
  slug: "ai-news-001",
  title: "AI News",
  query: "AI 뉴스",
  created_at: 1715200000,
  updated_at: 1715200000,
  pinned: false,
  archived: false,
  current_stage: "scraper",
  current_status: "completed",
  total_cost_cents: 12,
  runs_count: 1,
  channel_slug: "maeumchapter",
  channel_display_name: "마음챕터",
};

describe("projects store", () => {
  beforeEach(() => {
    (globalThis as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => [sample]),
    };
  });

  it("search includes channel fields", async () => {
    await createRoot(async (dispose) => {
      try {
        const store = createProjectsStore();
        await store.refresh();
        store.setSearchTerm("maeum");
        expect(store.filtered()).toHaveLength(1);
      } finally {
        dispose();
      }
    });
  });

  it("refresh() loads list_projects", async () => {
    await createRoot(async (dispose) => {
      try {
        const store = createProjectsStore();
        await store.refresh();
        expect(store.projects()).toHaveLength(1);
        expect(store.projects()[0].slug).toBe("ai-news-001");
      } finally {
        dispose();
      }
    });
  });

  it("setFilter narrows", async () => {
    (globalThis as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => [
        sample,
        { ...sample, id: 2, slug: "x", current_status: "running" },
      ]),
    };
    await createRoot(async (dispose) => {
      try {
        const store = createProjectsStore();
        await store.refresh();
        store.setFilter("running");
        expect(store.filtered()).toHaveLength(1);
        expect(store.filtered()[0].current_status).toBe("running");
      } finally {
        dispose();
      }
    });
  });

  it("focus j/k navigation wraps", async () => {
    (globalThis as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => [
        sample,
        { ...sample, id: 2 },
        { ...sample, id: 3 },
      ]),
    };
    await createRoot(async (dispose) => {
      try {
        const store = createProjectsStore();
        await store.refresh();
        expect(store.focusIndex()).toBe(0);
        store.focusNext();
        expect(store.focusIndex()).toBe(1);
        store.focusPrev();
        store.focusPrev();
        expect(store.focusIndex()).toBe(2); // wrapped to last
      } finally {
        dispose();
      }
    });
  });
});
