import { For, Show } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { useApp } from "@/router";

function timeLabel(ts: number) {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ActivityFeed() {
  const { runs } = useApp();
  return (
    <aside class="activity-feed">
      <div class="panel-header">
        <div>
          <div class="panel-title">Activity</div>
          <div class="panel-meta">stage events</div>
        </div>
      </div>
      <div class="activity-list">
        <Show
          when={runs.activity().length > 0}
          fallback={<div class="stage-empty-mini">No events yet</div>}
        >
          <For each={runs.activity()}>
            {(entry) => (
              <div class="activity-row">
                <LED
                  tone={
                    entry.status === "failed"
                      ? "error"
                      : entry.status === "completed"
                        ? "success"
                        : "amber"
                  }
                  size="sm"
                  still={entry.status !== "running"}
                />
                <div>
                  <div class="display" style={{ "font-size": "12px" }}>
                    {entry.stage}
                  </div>
                  <div class="mono muted" style={{ "font-size": "10px" }}>
                    {entry.status} · {timeLabel(entry.ts)}
                  </div>
                </div>
              </div>
            )}
          </For>
        </Show>
      </div>
    </aside>
  );
}
