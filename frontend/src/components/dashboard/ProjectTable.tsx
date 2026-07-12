import { For, Show } from "solid-js";

import { ProjectRow, PROJECT_ROW_COLUMNS } from "./ProjectRow";
import { EmptyState } from "./EmptyState";
import { useApp } from "@/router";

interface Props {
  onOpen: (id: number) => void;
  onNewProject: () => void;
}

export function ProjectTable(props: Props) {
  const { projects } = useApp();

  return (
    <>
      <div
        role="row"
        style={{
          display: "grid",
          "grid-template-columns": PROJECT_ROW_COLUMNS,
          gap: "14px",
          padding: "8px 16px",
          "border-bottom": "1px solid var(--border-hairline)",
          background: "var(--bg-surface)",
          "font-family": "var(--font-mono)",
          "font-size": "10px",
          color: "var(--text-muted)",
          "text-transform": "uppercase",
          "letter-spacing": "0.08em",
        }}
      >
        <span />
        <span>project</span>
        <span>stage · progress</span>
        <span>channel</span>
        <span>status</span>
        <span style={{ "text-align": "right" }}>cost</span>
        <span style={{ "text-align": "right" }}>runs</span>
        <span>updated</span>
        <span />
      </div>

      <div style={{ flex: 1, overflow: "auto" }} role="rowgroup">
        <Show
          when={projects.filtered().length > 0}
          fallback={
            <EmptyState
              isFiltered={projects.projects().length > 0}
              onNewProject={props.onNewProject}
              onClearFilter={() => projects.setFilter("all")}
            />
          }
        >
          <For each={projects.filtered()}>
            {(p, i) => (
              <ProjectRow
                p={p}
                focused={i() === projects.focusIndex()}
                onOpen={props.onOpen}
                onContextAction={(action, id) => {
                  if (action === "pin") projects.pin(id, true);
                  if (action === "unpin") projects.pin(id, false);
                  if (action === "archive") projects.archive(id, true);
                  if (action === "unarchive") projects.archive(id, false);
                }}
              />
            )}
          </For>
        </Show>
      </div>
    </>
  );
}
