import { Show } from "solid-js";

import { StageProgressBar } from "./StageProgressBar";
import { StatusDot } from "./StatusDot";
import { Button } from "@/components/atoms/Button";
import { STAGE_NAMES } from "@/api/types";
import type { Project } from "@/api/types";
import { stageIndexFromSlug } from "@/views/common/stageUtils";

interface Props {
  p: Project;
  focused: boolean;
  onOpen: (id: number) => void;
  onContextAction?: (
    action: "pin" | "unpin" | "archive" | "unarchive" | "open" | "rename",
    id: number,
  ) => void;
}

const COLUMNS = "24px 1.45fr 1.05fr 1.15fr 110px 80px 60px 110px 90px";

function timeAgo(epochSec: number): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, now - epochSec);
  if (diff < 60) return "방금";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h 전`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}일 전`;
  return `${Math.floor(diff / 86400 / 7)}주 전`;
}

export function ProjectRow(props: Props) {
  const stageIdx = () => stageIndexFromSlug(props.p.current_stage);
  const status = () => props.p.current_status ?? "idle";

  return (
    <div
      role="row"
      aria-selected={props.focused}
      style={{
        display: "grid",
        "grid-template-columns": COLUMNS,
        gap: "14px",
        "align-items": "center",
        padding: "12px 16px",
        "border-bottom": "1px solid var(--border-hairline)",
        background: props.focused ? "var(--accent-amber-soft)" : "transparent",
        "border-left": props.focused
          ? "2px solid var(--accent-amber)"
          : "2px solid transparent",
        cursor: "default",
        opacity: props.p.archived ? 0.55 : 1,
      }}
      onDblClick={() => props.onOpen(props.p.id)}
    >
      <span
        style={{
          color: props.p.pinned ? "var(--accent-amber)" : "var(--text-muted)",
          "font-size": "11px",
        }}
      >
        {props.p.pinned ? "★" : ""}
      </span>

      <div style={{ "min-width": 0 }}>
        <div
          class="display"
          style={{
            "font-weight": 500,
            "font-size": "13px",
            color: "var(--text-primary)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {props.p.title}
        </div>
        <div
          class="mono"
          style={{
            "font-size": "10px",
            color: "var(--text-muted)",
            "margin-top": "2px",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          ~/projects/{props.p.slug}
        </div>
      </div>

      <div style={{ "min-width": 0 }}>
        <div
          style={{
            display: "flex",
            gap: "6px",
            "align-items": "center",
            "margin-bottom": "6px",
          }}
        >
          <span
            class="mono"
            style={{ "font-size": "10px", color: "var(--text-muted)" }}
          >
            {String(stageIdx()).padStart(2, "0")}
          </span>
          <span
            class="display"
            style={{ "font-size": "12px", color: "var(--text-secondary)" }}
          >
            {STAGE_NAMES[stageIdx()]}
          </span>
        </div>
        <StageProgressBar stage={stageIdx()} status={status()} />
        <Show when={props.p.current_status}>
          <div
            style={{
              "font-size": "10px",
              color: "var(--text-muted)",
              "margin-top": "6px",
              overflow: "hidden",
              "text-overflow": "ellipsis",
              "white-space": "nowrap",
            }}
          >
            {props.p.current_stage} · {props.p.current_status}
          </div>
        </Show>
      </div>

      <div style={{ "min-width": 0 }}>
        <div
          class="display"
          style={{
            "font-size": "12px",
            color: "var(--text-secondary)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {props.p.channel_display_name ?? "Default channel"}
        </div>
        <div
          class="mono"
          style={{
            "font-size": "10px",
            color: "var(--text-muted)",
            "margin-top": "3px",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {props.p.channel_slug ?? "maeumchapter"}
        </div>
      </div>

      <StatusDot status={props.p.current_status} archived={props.p.archived} />

      <span
        class="mono tabnum"
        style={{
          "font-size": "12px",
          color: "var(--text-secondary)",
          "text-align": "right",
        }}
      >
        ${(props.p.total_cost_cents / 100).toFixed(2)}
      </span>

      <span
        class="mono tabnum"
        style={{
          "font-size": "11px",
          color: "var(--text-muted)",
          "text-align": "right",
        }}
      >
        {props.p.runs_count}
      </span>

      <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>
        {timeAgo(props.p.updated_at)}
      </span>

      <div
        style={{ display: "flex", gap: "4px", "justify-content": "flex-end" }}
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={() => props.onOpen(props.p.id)}
        >
          Open
        </Button>
        <button
          class="btn icon"
          style={{ width: "22px", height: "22px", "font-size": "11px" }}
          onClick={(e) => {
            e.stopPropagation();
            props.onContextAction?.(
              props.p.pinned ? "unpin" : "pin",
              props.p.id,
            );
          }}
          aria-label="actions"
        >
          ⋯
        </button>
      </div>
    </div>
  );
}

export const PROJECT_ROW_COLUMNS = COLUMNS;
