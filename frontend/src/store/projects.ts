import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { Project, ProjectStatus } from "@/api/types";

export type DashboardFilter =
  | "all"
  | "running"
  | "review"
  | "error"
  | "queued"
  | "published"
  | "archived";

export function deriveStatus(p: Project): ProjectStatus {
  if (p.archived) return "archived";
  if (p.current_status === "running") return "running";
  if (p.current_status === "failed") return "error";
  if (p.current_status === "cached") return "cached";
  if (p.current_status === "completed" && p.current_stage === "thumbnailer")
    return "success";
  if (p.current_status === "completed") return "queued"; // 다음 stage 대기 톤
  return "idle";
}

export function createProjectsStore() {
  const [projects, setProjects] = createSignal<Project[]>([]);
  const [filter, setFilter] = createSignal<DashboardFilter>("all");
  const [searchTerm, setSearchTerm] = createSignal<string>("");
  const [focusIndex, setFocusIndex] = createSignal<number>(0);

  const filtered = createMemo<Project[]>(() => {
    const all = projects();
    const f = filter();
    const q = searchTerm().trim().toLowerCase();

    return all.filter((p) => {
      if (
        q &&
        !(
          p.title.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.query.toLowerCase().includes(q) ||
          (p.channel_slug?.toLowerCase().includes(q) ?? false) ||
          (p.channel_display_name?.toLowerCase().includes(q) ?? false)
        )
      ) {
        return false;
      }
      const status = deriveStatus(p);
      switch (f) {
        case "all":
          return true;
        case "running":
          return status === "running";
        case "error":
          return status === "error";
        case "queued":
          return status === "queued";
        case "published":
          return status === "success";
        case "archived":
          return status === "archived";
        case "review":
          return (
            p.current_status === "completed" &&
            p.current_stage !== "thumbnailer"
          );
      }
    });
  });

  async function refresh() {
    const next = await api.listProjects();
    setProjects(next);
    if (focusIndex() >= next.length) {
      setFocusIndex(Math.max(0, next.length - 1));
    }
  }

  function focusNext() {
    const len = filtered().length;
    if (len === 0) return;
    setFocusIndex((i) => (i + 1) % len);
  }
  function focusPrev() {
    const len = filtered().length;
    if (len === 0) return;
    setFocusIndex((i) => (i - 1 + len) % len);
  }

  async function pin(id: number, pinned: boolean) {
    await api.pinProject(id, pinned);
    await refresh();
  }
  async function archive(id: number, archived: boolean) {
    await api.archiveProject(id, archived);
    await refresh();
  }

  return {
    projects,
    filtered,
    filter,
    setFilter,
    searchTerm,
    setSearchTerm,
    focusIndex,
    setFocusIndex,
    focusNext,
    focusPrev,
    refresh,
    pin,
    archive,
  };
}

export type ProjectsStore = ReturnType<typeof createProjectsStore>;
