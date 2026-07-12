import { For } from "solid-js";

import { Kbd } from "@/components/atoms/Kbd";
import { useApp } from "@/router";
import type { DashboardFilter } from "@/store/projects";

const FILTERS: DashboardFilter[] = [
  "all",
  "running",
  "error",
  "queued",
  "published",
  "archived",
];

export function FilterRow() {
  const { projects } = useApp();

  const counts = (f: DashboardFilter) => {
    const all = projects.projects();
    switch (f) {
      case "all":
        return all.length;
      case "running":
        return all.filter((p) => p.current_status === "running").length;
      case "error":
        return all.filter((p) => p.current_status === "failed").length;
      case "queued":
        return all.filter(
          (p) =>
            p.current_status === "completed" &&
            p.current_stage !== "thumbnailer",
        ).length;
      case "published":
        return all.filter(
          (p) =>
            p.current_status === "completed" &&
            p.current_stage === "thumbnailer",
        ).length;
      case "archived":
        return all.filter((p) => p.archived).length;
      case "review":
        return 0;
    }
  };

  return (
    <div
      style={{
        display: "flex",
        "align-items": "center",
        gap: "12px",
        padding: "10px 28px",
        "border-bottom": "1px solid var(--border-hairline)",
        background: "var(--bg-surface)",
      }}
    >
      <div
        style={{
          flex: 1,
          "max-width": "380px",
          height: "30px",
          display: "flex",
          "align-items": "center",
          gap: "8px",
          background: "var(--bg-elevated)",
          border: "1px solid var(--border-hairline)",
          "border-radius": "var(--r-sm)",
          padding: "0 10px",
        }}
      >
        <span
          style={{
            color: "var(--text-muted)",
            "font-family": "var(--font-mono)",
          }}
        >
          ›
        </span>
        <input
          type="text"
          placeholder="search projects, queries, slugs…"
          value={projects.searchTerm()}
          onInput={(e) => projects.setSearchTerm(e.currentTarget.value)}
          style={{
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-primary)",
            flex: 1,
            "font-size": "12px",
          }}
        />
        <Kbd>/</Kbd>
      </div>
      <div style={{ display: "flex", gap: "4px" }}>
        <For each={FILTERS}>
          {(f) => (
            <button
              class="btn ghost sm"
              style={{
                padding: "4px 10px",
                "font-size": "11px",
                background:
                  projects.filter() === f
                    ? "var(--bg-elevated)"
                    : "transparent",
                "border-color":
                  projects.filter() === f
                    ? "var(--border-strong)"
                    : "transparent",
                color:
                  projects.filter() === f
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
              }}
              onClick={() => projects.setFilter(f)}
            >
              {f}
              <span
                class="mono muted"
                style={{ "font-size": "10px", "margin-left": "4px" }}
              >
                {counts(f)}
              </span>
            </button>
          )}
        </For>
      </div>
      <span style={{ flex: 1 }} />
      <span class="mono muted" style={{ "font-size": "10px" }}>
        sort: updated ↓
      </span>
    </div>
  );
}
