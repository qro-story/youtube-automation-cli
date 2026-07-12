import { For, Show } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { useApp } from "@/router";

function tsLabel(ms: number): string {
  const d = new Date(ms);
  return d.toTimeString().slice(0, 8);
}

interface Props {
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function ActivityFeed(props: Props) {
  const { runs } = useApp();

  return (
    <aside class="feed">
      <div class="feed-header">
        <div>
          <span class="feed-title">실행 로그</span>
          <div class="feed-subtitle">최근 stage 이벤트</div>
        </div>
        <button
          class="btn ghost sm"
          aria-label="refresh activity"
          disabled={props.refreshing}
          onClick={props.onRefresh}
        >
          {props.refreshing ? "..." : "Refresh"}
        </button>
      </div>
      <div class="feed-list">
        <Show
          when={runs.activity().length > 0}
          fallback={
            <div class="feed-empty">아직 수신된 실행 이벤트가 없습니다.</div>
          }
        >
          <For each={runs.activity()}>
            {(e) => (
              <div class="feed-entry">
                <span class="ts">{tsLabel(e.ts)}</span>
                <div>
                  <div class="body">
                    <strong>stage {e.stage}</strong> · {e.status}
                    {e.status === "running" && (
                      <>
                        {" "}
                        <LED tone="amber" size="sm" />
                      </>
                    )}
                  </div>
                  <div class="meta">
                    <span class="mono muted" style={{ "font-size": "10px" }}>
                      {e.source}
                    </span>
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
