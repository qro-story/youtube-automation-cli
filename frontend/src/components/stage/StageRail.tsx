import { For, Show } from "solid-js";

import { LED, type LedTone } from "@/components/atoms/LED";
import { StageThumb } from "./StageThumb";
import { STAGE_NAMES, STAGE_PACKAGES } from "@/api/types";
import { useApp } from "@/router";

const STAGE_THUMBS = [
  "scraper",
  "brief",
  "script",
  "wave",
  "board",
  "img",
  "video",
  "thumb",
] as const;

interface Props {
  /** 활성 stage 0~7 */
  activeStage: number;
  onSelect: (stage: number) => void;
  /** stage_runs 에서 derived: stage idx -> 'running' | 'completed' | 'failed' | 'idle' */
  statuses: Record<number, string>;
  refreshing?: boolean;
  onRefresh?: () => void;
}

const TONE_OF: Record<string, LedTone> = {
  running: "amber",
  completed: "success",
  failed: "error",
  queued: "queued",
  cached: "muted",
  idle: "dim",
};

export function StageRail(props: Props) {
  const { goDashboard, today } = useApp();

  return (
    <aside class="rail">
      <div class="rail-header">
        <span class="rail-title">Pipeline</span>
        <div class="rail-header-actions">
          <button
            class="btn ghost sm"
            disabled={props.refreshing}
            onClick={props.onRefresh}
          >
            {props.refreshing ? "Refreshing" : "Refresh"}
          </button>
          <button class="btn ghost sm" onClick={goDashboard}>
            Home
          </button>
        </div>
      </div>
      <div class="rail-list">
        <For each={STAGE_NAMES}>
          {(name, i) => {
            const status = () => props.statuses[i()] ?? "idle";
            const tone = () => TONE_OF[status()] ?? "dim";
            const active = () => props.activeStage === i();
            return (
              <div
                class={`rail-item ${active() ? "active" : ""}`}
                onClick={() => props.onSelect(i())}
              >
                <span
                  class="mono"
                  style={{
                    "font-size": "10px",
                    color: active()
                      ? "var(--accent-amber)"
                      : "var(--text-muted)",
                  }}
                >
                  0{i()}
                </span>
                <div
                  class="display"
                  style={{
                    "font-weight": 500,
                    "font-size": "var(--text-sm)",
                    color: active()
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      "align-items": "center",
                      gap: "8px",
                    }}
                  >
                    <span>{name}</span>
                    <Show when={status() !== "idle"}>
                      <LED
                        tone={tone()}
                        size="sm"
                        still={status() !== "running"}
                      />
                    </Show>
                  </div>
                  <span
                    class="mono muted"
                    style={{
                      display: "block",
                      "font-size": "10px",
                      "margin-top": "1px",
                    }}
                  >
                    {STAGE_PACKAGES[i()]}
                  </span>
                </div>
                <StageThumb kind={STAGE_THUMBS[i()]} />
              </div>
            );
          }}
        </For>
      </div>
      <div class="rail-footer">
        <div style={{ display: "flex", "justify-content": "space-between" }}>
          <span>Today's burn</span>
          <span class="mono secondary">${today.burnUSD().toFixed(2)}</span>
        </div>
        <div
          style={{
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
              background: "var(--accent-amber)",
            }}
          />
        </div>
        <div class="mono muted" style={{ "font-size": "10px" }}>
          {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} daily cap
        </div>
      </div>
    </aside>
  );
}
