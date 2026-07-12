import { For } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { Kbd } from "@/components/atoms/Kbd";
import type { LedTone } from "@/components/atoms/LED";
import { useApp } from "@/router";
import type { DashboardFilter } from "@/store/projects";

interface RailItem {
  id: DashboardFilter;
  label: string;
  count: () => number;
  kbd: string;
  tone?: LedTone;
}

interface Props {
  onNewProject: () => void;
}

export function HomeRail(props: Props) {
  const { projects, today } = useApp();

  const items = (): RailItem[] => {
    const all = projects.projects();
    return [
      { id: "all", label: "All projects", count: () => all.length, kbd: "⌘1" },
      {
        id: "running",
        label: "Running",
        count: () => all.filter((p) => p.current_status === "running").length,
        kbd: "⌘2",
        tone: "amber",
      },
      {
        id: "review",
        label: "Needs review",
        count: () =>
          all.filter(
            (p) =>
              p.current_status === "completed" &&
              p.current_stage !== "thumbnailer",
          ).length,
        kbd: "⌘3",
        tone: "amber",
      },
      {
        id: "error",
        label: "Errors",
        count: () => all.filter((p) => p.current_status === "failed").length,
        kbd: "⌘4",
        tone: "error",
      },
      {
        id: "published",
        label: "Published",
        count: () =>
          all.filter(
            (p) =>
              p.current_status === "completed" &&
              p.current_stage === "thumbnailer",
          ).length,
        kbd: "⌘5",
        tone: "success",
      },
      {
        id: "archived",
        label: "Archived",
        count: () => all.filter((p) => p.archived).length,
        kbd: "⌘6",
      },
    ];
  };

  const burnTone = () => {
    const pct = today.burnPercent();
    if (pct >= 95) return "var(--status-error)";
    if (pct >= 70) return "var(--status-warning)";
    return "var(--accent-amber)";
  };

  return (
    <aside class="rail">
      <div class="rail-header">
        <div class="rail-title">Workspace</div>
        <span class="mono muted" style={{ "font-size": "10px" }}>
          main
        </span>
      </div>

      <div class="rail-list">
        <For each={items()}>
          {(it) => (
            <div
              class={`rail-item ${projects.filter() === it.id ? "active" : ""}`}
              onClick={() => projects.setFilter(it.id)}
            >
              {it.tone ? (
                <LED tone={it.tone} size="sm" still={it.tone !== "amber"} />
              ) : (
                <span style={{ width: "6px" }} />
              )}
              <span
                style={{
                  "font-family": "var(--font-display)",
                  "font-size": "12px",
                  color:
                    projects.filter() === it.id
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                }}
              >
                {it.label}
              </span>
              <span
                class="mono tabnum"
                style={{ "font-size": "10px", color: "var(--text-muted)" }}
              >
                {it.count()}
              </span>
            </div>
          )}
        </For>
      </div>

      <div
        style={{
          padding: "12px",
          "border-top": "1px solid var(--border-hairline)",
        }}
      >
        <div class="rail-title">Quick actions</div>
        <div
          style={{
            "margin-top": "8px",
            display: "flex",
            "flex-direction": "column",
            gap: "4px",
          }}
        >
          <button
            class="btn ghost sm"
            style={{ "justify-content": "flex-start" }}
            onClick={props.onNewProject}
          >
            + New project <Kbd>⌘N</Kbd>
          </button>
          <button
            class="btn ghost sm"
            style={{ "justify-content": "flex-start" }}
            aria-disabled="true"
          >
            Import RSS feed{" "}
            <span
              class="mono muted"
              style={{ "margin-left": "auto", "font-size": "9px" }}
            >
              soon
            </span>
          </button>
          <button
            class="btn ghost sm"
            style={{ "justify-content": "flex-start" }}
            aria-disabled="true"
          >
            Schedule run{" "}
            <span
              class="mono muted"
              style={{ "margin-left": "auto", "font-size": "9px" }}
            >
              soon
            </span>
          </button>
        </div>
      </div>

      <div
        style={{
          "margin-top": "auto",
          padding: "12px",
          "border-top": "1px solid var(--border-hairline)",
        }}
      >
        <div class="rail-title">Today's burn</div>
        <div
          class="display"
          style={{ "font-size": "18px", "margin-top": "6px" }}
        >
          ${today.burnUSD().toFixed(2)}
        </div>
        <div
          style={{
            "margin-top": "4px",
            height: "3px",
            background: "var(--bg-elevated)",
            "border-radius": "1.5px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${today.burnPercent()}%`,
              height: "100%",
              background: burnTone(),
            }}
          />
        </div>
        <div
          class="mono muted"
          style={{ "font-size": "10px", "margin-top": "4px" }}
        >
          {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} daily cap
        </div>
      </div>
    </aside>
  );
}
