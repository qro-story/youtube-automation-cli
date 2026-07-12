import type { JSX } from "solid-js";
import { For, Show } from "solid-js";

import { Skeleton } from "@/components/atoms/Skeleton";
import { EditableText } from "@/views/common/EditableText";

export interface Brief {
  brief_id?: string;
  source_query?: string;
  source_candidates?: number;
  metadata?: {
    captions_available?: number;
    comments_analyzed?: number;
    analyzed_videos?: number;
    transcript_evidence_packs?: number;
    transcript_llm_digests?: number;
    model_used?: string;
    tokens_estimated?: number | null;
  };
  video_proposal: {
    title_primary: string;
    title_alternatives: string[];
    hook_first_5s: string;
    topic_angle?: string;
    target_length_seconds: number;
    target_type: "long" | "short";
    style_tone?: string;
    thumbnail_concept?: string;
    cta?: string;
  };
  structure: Array<{ section: string; duration_s: number; content: string }>;
  key_talking_points: string[];
  analysis?: {
    patterns_observed?: string[];
    top_outlier_insights?: Array<{
      video_id: string;
      title: string;
      why_it_worked: string;
    }>;
    what_to_avoid?: string[];
  };
}

interface Props {
  loading: boolean;
  error: string | null;
  brief: Brief | null;
  hasPatterns: boolean;
  /** 좌측 rail (BriefVersionRail). null/undefined 이면 그리드를 1-col 로 렌더 */
  railSlot?: JSX.Element | null;
  /** 텍스트 필드 변경 시 호출 — undefined 이면 read-only */
  onEditField?: (fieldPath: string, value: string) => void;
}

export function BriefPanel(props: Props) {
  function field(path: string, value: string, multiline = false) {
    if (!props.onEditField) {
      return <>{value}</>;
    }
    return (
      <EditableText
        value={value}
        multiline={multiline}
        onSave={(v) => props.onEditField!(path, v)}
      />
    );
  }

  return (
    <section
      style={{
        display: "grid",
        "grid-template-columns": props.railSlot ? "70px 1fr" : "1fr",
        "min-height": 0,
        overflow: "hidden",
      }}
    >
      <Show when={props.railSlot}>
        <div style={{ "min-height": 0, "overflow-y": "auto" }}>
          {props.railSlot}
        </div>
      </Show>
      <div
        style={{
          padding: "24px",
          display: "flex",
          "flex-direction": "column",
          gap: "18px",
          "min-height": 0,
          overflow: "auto",
          position: "relative",
        }}
      >
        <Show when={props.loading && !props.error}>
          <div
            class="scanline"
            style={{
              position: "absolute",
              inset: 0,
              "pointer-events": "none",
              "z-index": 1,
            }}
          />
          <Skeleton height="32px" width="85%" />
          <Skeleton height="14px" width="70%" />
          <Skeleton height="14px" width="60%" />
          <Skeleton height="60px" style={{ "margin-top": "6px" }} />
        </Show>

        <Show when={props.error}>
          <div
            class="card"
            style={{
              "border-color": "var(--status-error)",
              background: "var(--status-error-soft)",
              padding: "20px",
            }}
          >
            <div
              class="display"
              style={{ "font-size": "16px", "margin-bottom": "8px" }}
            >
              ClaudeOutputParseError · Pass 2
            </div>
            <div
              class="mono error-c"
              style={{ "font-size": "11px", "margin-bottom": "4px" }}
            >
              {props.error}
            </div>
            <div
              style={{
                "font-size": "12px",
                color: "var(--text-secondary)",
                "line-height": 1.6,
              }}
            >
              <Show
                when={props.hasPatterns}
                fallback={
                  <>
                    Pass 1 도 함께 실패해 patterns.json 이 만들어지지 않았습니다.
                    <br />
                    <strong>+ New Run</strong> 에서{" "}
                    <strong>Run Pass 1 fresh</strong> 로 다시 실행해 주세요.
                  </>
                }
              >
                Pass 1 patterns.json 은 ✓ 보존되어 있습니다. Pass 2 만
                재시도하면 Claude 호출 1회만 추가로 발생합니다.
              </Show>
            </div>
          </div>
        </Show>

        <Show when={!props.loading && !props.error && props.brief}>
          {/* Title primary */}
          <div>
            <div
              class="display-bold"
              style={{
                "font-size": "11px",
                color: "var(--text-muted)",
                "text-transform": "uppercase",
                "letter-spacing": "0.14em",
                "margin-bottom": "8px",
              }}
            >
              Title — primary
            </div>
            <div
              class="display text-pretty"
              style={{
                "font-size": "24px",
                "font-weight": 500,
                "line-height": "32px",
                color: "var(--text-primary)",
                "border-bottom": "2px solid var(--accent-amber)",
                "padding-bottom": "6px",
                display: "inline-block",
              }}
            >
              {field(
                "video_proposal.title_primary",
                props.brief!.video_proposal.title_primary,
              )}
            </div>
          </div>

          {/* Alternatives */}
          <Show when={props.brief!.video_proposal.title_alternatives.length > 0}>
            <div>
              <div
                class="display-bold"
                style={{
                  "font-size": "11px",
                  color: "var(--text-muted)",
                  "text-transform": "uppercase",
                  "letter-spacing": "0.14em",
                  "margin-bottom": "8px",
                }}
              >
                Alternatives{" "}
                <span class="mono" style={{ color: "var(--text-secondary)" }}>
                  ({props.brief!.video_proposal.title_alternatives.length})
                </span>
              </div>
              <ul
                style={{
                  "list-style": "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  "flex-direction": "column",
                  gap: "6px",
                }}
              >
                <For each={props.brief!.video_proposal.title_alternatives}>
                  {(alt, i) => (
                    <li
                      style={{
                        display: "flex",
                        gap: "10px",
                        "align-items": "flex-start",
                        padding: "6px 0",
                      }}
                    >
                      <span
                        class="mono muted"
                        style={{ "font-size": "10px", "margin-top": "2px" }}
                      >
                        0{i() + 2}
                      </span>
                      <span
                        class="text-pretty"
                        style={{
                          flex: 1,
                          "font-size": "14px",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {field(
                          `video_proposal.title_alternatives[${i()}]`,
                          alt,
                        )}
                      </span>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </Show>

          {/* Hook */}
          <div
            style={{
              position: "relative",
              background: "var(--bg-elevated)",
              padding: "14px 14px 14px 20px",
              "border-radius": "var(--r-sm)",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "6px",
                bottom: "6px",
                width: "4px",
                background: "var(--accent-amber)",
                "border-radius": "1px",
              }}
            />
            <div
              class="display-bold"
              style={{
                "font-size": "10px",
                color: "var(--text-muted)",
                "text-transform": "uppercase",
                "letter-spacing": "0.14em",
                "margin-bottom": "6px",
              }}
            >
              Hook · first 5s
            </div>
            <div
              style={{
                "font-size": "15px",
                color: "var(--text-primary)",
                "font-style": "italic",
                "line-height": 1.5,
              }}
            >
              "
              {field(
                "video_proposal.hook_first_5s",
                props.brief!.video_proposal.hook_first_5s,
                true,
              )}
              "
            </div>
          </div>

          {/* Target spec */}
          <div
            style={{
              display: "flex",
              gap: "10px",
              "align-items": "center",
              "flex-wrap": "wrap",
            }}
          >
            <span class="cost-chip">
              <span class="label">length</span>
              <span>{props.brief!.video_proposal.target_length_seconds}s</span>
            </span>
            <span class="cost-chip">
              <span class="label">type</span>
              <span>{props.brief!.video_proposal.target_type}</span>
            </span>
          </div>

          {/* Structure */}
          <Show when={props.brief!.structure.length > 0}>
            <div>
              <div
                class="display-bold"
                style={{
                  "font-size": "11px",
                  color: "var(--text-muted)",
                  "text-transform": "uppercase",
                  "letter-spacing": "0.14em",
                  "margin-bottom": "8px",
                }}
              >
                Structure
              </div>
              <div style={{ display: "flex", "flex-direction": "column" }}>
                <For each={props.brief!.structure}>
                  {(s, i) => (
                    <div
                      style={{
                        display: "grid",
                        "grid-template-columns": "4px 24px 180px 1fr",
                        gap: "12px",
                        padding: "8px 0",
                        "border-bottom": "1px solid var(--border-hairline)",
                        "align-items": "baseline",
                      }}
                    >
                      <div
                        style={{
                          width: "3px",
                          background: "var(--accent-amber-dim)",
                          "align-self": "stretch",
                          "border-radius": "1px",
                        }}
                      />
                      <span class="mono muted" style={{ "font-size": "10px" }}>
                        0{i() + 1}
                      </span>
                      <span
                        style={{
                          "font-size": "13px",
                          color: "var(--text-primary)",
                        }}
                      >
                        {field(`structure[${i()}].section`, s.section)}
                      </span>
                      <div
                        style={{
                          display: "flex",
                          gap: "12px",
                          "align-items": "baseline",
                        }}
                      >
                        <span
                          class="mono tabnum amber"
                          style={{ "font-size": "12px" }}
                        >
                          {s.duration_s}s
                        </span>
                        <span
                          style={{
                            "font-size": "12px",
                            color: "var(--text-secondary)",
                            flex: 1,
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                            "white-space": "nowrap",
                          }}
                        >
                          {field(`structure[${i()}].content`, s.content, true)}
                        </span>
                      </div>
                    </div>
                  )}
                </For>
                {/* Total vs target */}
                {(() => {
                  const total = props.brief!.structure.reduce(
                    (s, x) => s + x.duration_s,
                    0,
                  );
                  const target =
                    props.brief!.video_proposal.target_length_seconds;
                  const matches = total === target;
                  return (
                    <div
                      style={{
                        display: "flex",
                        "justify-content": "flex-end",
                        padding: "8px 0",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          "font-size": "11px",
                          color: "var(--text-muted)",
                        }}
                      >
                        total
                      </span>
                      <span
                        class={`mono tabnum ${matches ? "amber" : "warning-c"}`}
                        style={{ "font-size": "13px" }}
                      >
                        {total}s
                      </span>
                      <span
                        style={{
                          "font-size": "11px",
                          color: matches
                            ? "var(--text-muted)"
                            : "var(--status-warning)",
                        }}
                      >
                        {matches ? `= target ${target}s` : `≠ target ${target}s`}
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>
          </Show>

          {/* Key talking points */}
          <Show when={props.brief!.key_talking_points.length > 0}>
            <div>
              <div
                class="display-bold"
                style={{
                  "font-size": "11px",
                  color: "var(--text-muted)",
                  "text-transform": "uppercase",
                  "letter-spacing": "0.14em",
                  "margin-bottom": "8px",
                }}
              >
                Key talking points{" "}
                <span class="mono" style={{ color: "var(--text-secondary)" }}>
                  ({props.brief!.key_talking_points.length})
                </span>
              </div>
              <ol
                style={{
                  "list-style": "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  "flex-direction": "column",
                  gap: "6px",
                }}
              >
                <For each={props.brief!.key_talking_points}>
                  {(tp, i) => (
                    <li
                      style={{
                        display: "flex",
                        gap: "10px",
                        "align-items": "flex-start",
                      }}
                    >
                      <span
                        class="mono muted"
                        style={{ "font-size": "10px", "margin-top": "4px" }}
                      >
                        0{i() + 1}
                      </span>
                      <span
                        style={{
                          flex: 1,
                          "font-size": "13px",
                          color: "var(--text-secondary)",
                          "line-height": 1.6,
                        }}
                      >
                        {field(`key_talking_points[${i()}]`, tp, true)}
                      </span>
                    </li>
                  )}
                </For>
              </ol>
            </div>
          </Show>
        </Show>
      </div>
    </section>
  );
}
