import { Show } from "solid-js";

import { Card } from "@/components/shell/Card";
import { Checkbox } from "@/components/atoms/Checkbox";
import { LED } from "@/components/atoms/LED";
import { VideoThumb } from "./VideoThumb";

export interface Candidate {
  rank: number;
  video_id: string;
  title: string;
  channel_title: string;
  subscriber_count: number;
  duration_seconds: number;
  type: "long" | "short";
  region: string;
  stats: { views: number; likes: number; comments: number };
  scores: {
    outlier_score: number;
    score_method: string; // 'fallback_performance_index' | 'channel_recent_avg'
    engagement_rate: number;
  };
  url?: string;
  thumbnail_url?: string;
}

interface Props {
  c: Candidate;
  selected: boolean;
  onToggle: () => void;
  onOpen?: (videoId: string) => void;
}

function abbrev(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function durationLabel(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CandidateCard(props: Props) {
  const fallback = () =>
    props.c.scores.score_method === "fallback_performance_index";
  const open = () => props.onOpen?.(props.c.video_id);

  return (
    <div onDblClick={open}>
      <Card
        class={props.selected ? "selected" : ""}
        style={{
          padding: 0,
          "border-color": props.selected
            ? "var(--accent-amber)"
            : "var(--border-hairline)",
          "box-shadow": props.selected
            ? "0 0 0 1px var(--accent-amber-soft)"
            : "none",
          display: "flex",
          "flex-direction": "column",
        }}
      >
        <div style={{ padding: "6px" }}>
          <VideoThumb
            rank={props.c.rank}
            duration={durationLabel(props.c.duration_seconds)}
            region={props.c.region}
            type={props.c.type}
            videoId={props.c.video_id}
            thumbnailUrl={props.c.thumbnail_url}
          />
        </div>
        <div
          style={{
            padding: "4px 12px 12px",
            display: "flex",
            "flex-direction": "column",
            gap: "8px",
            flex: 1,
          }}
        >
          <div
            style={{
              display: "grid",
              "grid-template-columns": "1fr 28px",
              gap: "8px",
              "align-items": "start",
            }}
          >
            <div
              class="display text-pretty"
              style={{
                "font-size": "14px",
                "line-height": "18px",
                color: "var(--text-primary)",
                display: "-webkit-box",
                "-webkit-line-clamp": 2,
                "-webkit-box-orient": "vertical",
                overflow: "hidden",
                "min-height": "36px",
              }}
            >
              {props.c.title}
            </div>
            <Show when={props.onOpen}>
              <button
                class="btn icon"
                aria-label="Open on YouTube"
                title={props.c.url ?? "Open on YouTube"}
                onClick={(e) => {
                  e.stopPropagation();
                  open();
                }}
                style={{ width: "28px", height: "28px" }}
              >
                ↗
              </button>
            </Show>
          </div>

          <div style={{ "font-size": "11px", color: "var(--text-secondary)" }}>
            {props.c.channel_title}
            <span class="muted"> · </span>
            <span class="mono tabnum">{abbrev(props.c.subscriber_count)}</span>
            <span class="muted"> subs</span>
          </div>

          <div
            style={{
              display: "grid",
              "grid-template-columns": "1fr 1fr",
              "border-top": "1px solid var(--border-hairline)",
              "padding-top": "8px",
              "margin-top": "auto",
            }}
          >
            <div>
              <div
                class="mono tabnum"
                style={{ "font-size": "13px", color: "var(--text-primary)" }}
              >
                {abbrev(props.c.stats.views)}
              </div>
              <div
                style={{
                  "font-size": "9px",
                  color: "var(--text-muted)",
                  "text-transform": "uppercase",
                  "letter-spacing": "1px",
                }}
              >
                views
              </div>
            </div>
            <div>
              <div
                class="mono tabnum"
                style={{ "font-size": "13px", color: "var(--text-secondary)" }}
              >
                {abbrev(props.c.stats.likes)}
              </div>
              <div
                style={{
                  "font-size": "9px",
                  color: "var(--text-muted)",
                  "text-transform": "uppercase",
                  "letter-spacing": "1px",
                }}
              >
                likes
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              "align-items": "center",
              gap: "8px",
              "padding-top": "4px",
            }}
          >
            <LED tone={fallback() ? "blueprint" : "amber"} size="sm" still />
            <div
              class="display-bold tabnum"
              style={{
                "font-size": "22px",
                color: fallback()
                  ? "var(--data-blueprint)"
                  : "var(--accent-amber)",
                "line-height": 1,
              }}
            >
              {props.c.scores.outlier_score.toFixed(1)}
            </div>
            <div
              style={{
                "font-size": "10px",
                color: "var(--text-muted)",
                "text-transform": "uppercase",
                "letter-spacing": "1px",
              }}
            >
              outlier
            </div>
            <div style={{ flex: 1 }} />
            <div
              class="mono tabnum"
              style={{ "font-size": "11px", color: "var(--text-secondary)" }}
            >
              {(props.c.scores.engagement_rate * 100).toFixed(1)}%
            </div>
          </div>

          <Show when={fallback()}>
            <div
              class="mono blueprint-c"
              style={{ "font-size": "10px", "margin-top": "-4px" }}
            >
              via fallback_performance_index
            </div>
          </Show>

          <div
            style={{
              "border-top": "1px solid var(--border-hairline)",
              "padding-top": "6px",
            }}
          >
            <Checkbox
              checked={props.selected}
              onChange={() => props.onToggle()}
            >
              <span style={{ "font-size": "11px" }}>Select for Stage 1</span>
            </Checkbox>
          </div>
        </div>
      </Card>
    </div>
  );
}
