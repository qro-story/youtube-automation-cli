import { Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";

interface Props {
  isFiltered: boolean;
  onNewProject: () => void;
  onClearFilter: () => void;
}

export function EmptyState(props: Props) {
  return (
    <div
      style={{
        padding: "80px",
        "text-align": "center",
        color: "var(--text-muted)",
      }}
    >
      <Show
        when={props.isFiltered}
        fallback={
          <>
            <div
              class="display"
              style={{ "font-size": "18px", color: "var(--text-secondary)" }}
            >
              No projects yet
            </div>
            <div style={{ "margin-top": "8px", "font-size": "13px" }}>
              Press <Kbd>⌘N</Kbd> or run <span class="mono">yt-auto new</span>{" "}
              to start.
            </div>
            <Button variant="primary" class="" onClick={props.onNewProject}>
              + New project <Kbd>⌘N</Kbd>
            </Button>
          </>
        }
      >
        <div
          class="display"
          style={{ "font-size": "16px", color: "var(--text-secondary)" }}
        >
          No matching projects.
        </div>
        <Button variant="ghost" size="sm" onClick={props.onClearFilter}>
          Clear filter
        </Button>
      </Show>
    </div>
  );
}
