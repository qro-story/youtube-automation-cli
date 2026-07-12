import { For, Show } from "solid-js";

import { PatternCard, type Pattern } from "./PatternCard";
import { InsightCard, type Insight } from "./InsightCard";
import { Skeleton } from "@/components/atoms/Skeleton";

interface Props {
  loading: boolean;
  patterns: Pattern[];
  insights: Insight[];
  avoid: string[];
  evidence?: {
    sourceLabel: string;
    candidateCount: number;
    captionsAvailable: number;
    analyzedVideos: number;
    evidencePacks: number;
    llmDigests: number;
    commentsAnalyzed: number;
    sourceMode?: string;
  } | null;
}

export function PatternsPanel(props: Props) {
  return (
    <section
      style={{
        overflow: "auto",
        padding: "16px",
        "border-right": "1px solid var(--border-hairline)",
        display: "flex",
        "flex-direction": "column",
        gap: "10px",
      }}
    >
      <Show when={props.evidence}>
        {(evidence) => (
          <div
            class="card"
            style={{
              padding: "14px",
              background: "linear-gradient(180deg, rgba(212,148,67,0.10), rgba(212,148,67,0.035))",
              "border-color": "rgba(212,148,67,0.24)",
            }}
          >
            <div
              class="display-bold"
              style={{
                "font-size": "11px",
                color: "var(--text-muted)",
                "letter-spacing": "0.16em",
                "text-transform": "uppercase",
                "margin-bottom": "10px",
              }}
            >
              Evidence Pack
            </div>
            <div
              class="text-pretty"
              style={{
                "font-size": "13px",
                color: "var(--text-primary)",
                "line-height": "18px",
                "margin-bottom": "12px",
              }}
            >
              {evidence().sourceLabel}
            </div>
            <div
              style={{
                display: "grid",
                "grid-template-columns": "1fr 1fr",
                gap: "8px",
              }}
            >
              <EvidenceMetric label="videos" value={evidence().candidateCount} />
              <EvidenceMetric
                label="captions"
                value={`${evidence().captionsAvailable}/${evidence().analyzedVideos || evidence().candidateCount}`}
              />
              <EvidenceMetric label="packs" value={evidence().evidencePacks} />
              <EvidenceMetric label="digests" value={evidence().llmDigests} />
            </div>
            <div
              style={{
                display: "flex",
                "justify-content": "space-between",
                gap: "8px",
                "margin-top": "10px",
                "font-size": "11px",
                color: "var(--text-muted)",
              }}
            >
              <span class="mono">
                {evidence().sourceMode ?? "stage0"}
              </span>
              <span class="mono">
                comments {evidence().commentsAnalyzed}
              </span>
            </div>
          </div>
        )}
      </Show>

      <div
        class="display-bold"
        style={{
          "font-size": "11px",
          color: "var(--text-muted)",
          "letter-spacing": "0.18em",
          "text-transform": "uppercase",
          "margin-bottom": "4px",
        }}
      >
        Patterns observed
        <span
          class="mono"
          style={{ "margin-left": "6px", color: "var(--text-secondary)" }}
        >
          ({props.patterns.length})
        </span>
      </div>

      <Show
        when={!props.loading}
        fallback={
          <For each={[1, 2, 3, 4]}>
            {() => (
              <div
                class="card scanline"
                style={{
                  padding: "12px",
                  "padding-left": "16px",
                  position: "relative",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: "8px",
                    bottom: "8px",
                    width: "3px",
                    background: "var(--accent-amber-dim)",
                    "border-radius": "1px",
                  }}
                />
                <Skeleton
                  height="10px"
                  width="40%"
                  style={{ "margin-bottom": "8px" }}
                />
                <Skeleton height="12px" style={{ "margin-bottom": "4px" }} />
                <Skeleton height="12px" width="70%" />
              </div>
            )}
          </For>
        }
      >
        <For each={props.patterns}>
          {(p, i) => <PatternCard p={p} idx={i()} />}
        </For>
      </Show>

      <Show when={!props.loading && props.insights.length > 0}>
        <div
          class="display-bold"
          style={{
            "font-size": "11px",
            color: "var(--text-muted)",
            "letter-spacing": "0.18em",
            "text-transform": "uppercase",
            "margin-top": "12px",
            "margin-bottom": "4px",
          }}
        >
          Top outlier insights
          <span
            class="mono"
            style={{ "margin-left": "6px", color: "var(--text-secondary)" }}
          >
            ({props.insights.length})
          </span>
        </div>
        <For each={props.insights}>{(ins) => <InsightCard ins={ins} />}</For>
      </Show>

      <Show when={!props.loading && props.avoid.length > 0}>
        <div
          class="display-bold"
          style={{
            "font-size": "11px",
            color: "var(--text-muted)",
            "letter-spacing": "0.18em",
            "text-transform": "uppercase",
            "margin-top": "12px",
            "margin-bottom": "4px",
          }}
        >
          What to avoid
          <span
            class="mono"
            style={{ "margin-left": "6px", color: "var(--text-secondary)" }}
          >
            ({props.avoid.length})
          </span>
        </div>
        <For each={props.avoid}>
          {(item, i) => (
            <div
              class="card"
              style={{
                padding: "12px",
                "padding-left": "16px",
                position: "relative",
                background: "rgba(212,148,67,0.07)",
                "border-color": "rgba(212,148,67,0.22)",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: "8px",
                  bottom: "8px",
                  width: "3px",
                  background: "var(--status-warning)",
                  "border-radius": "1px",
                }}
              />
              <div
                class="display-bold warning-c"
                style={{
                  "font-size": "11px",
                  "letter-spacing": "0.05em",
                  "margin-bottom": "6px",
                }}
              >
                AVOID #{i() + 1}
              </div>
              <div
                class="text-pretty"
                style={{
                  "font-size": "12px",
                  color: "var(--text-secondary)",
                  "line-height": "17px",
                }}
              >
                {item}
              </div>
            </div>
          )}
        </For>
      </Show>
    </section>
  );
}

function EvidenceMetric(props: { label: string; value: string | number }) {
  return (
    <div
      style={{
        padding: "8px",
        background: "rgba(0,0,0,0.16)",
        border: "1px solid var(--border-hairline)",
        "border-radius": "var(--r-sm)",
        "min-width": 0,
      }}
    >
      <div
        class="mono"
        style={{
          "font-size": "10px",
          color: "var(--text-muted)",
          "text-transform": "uppercase",
          "margin-bottom": "3px",
        }}
      >
        {props.label}
      </div>
      <div
        class="display-bold"
        style={{
          "font-size": "16px",
          color: "var(--accent-amber)",
          "line-height": "18px",
        }}
      >
        {props.value}
      </div>
    </div>
  );
}
