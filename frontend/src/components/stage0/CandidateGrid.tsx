import { For, Show } from "solid-js";

import { CandidateCard } from "./CandidateCard";
import type { Candidate } from "./CandidateCard";
import { Skeleton } from "@/components/atoms/Skeleton";

export type GridState =
  | "loading"
  | "results"
  | "cache"
  | "empty"
  | "error"
  | "stale";

interface Props {
  candidates: Candidate[];
  state: GridState;
  selected: Set<number>;
  onToggle: (rank: number) => void;
  onOpen?: (videoId: string) => void;
}

export function CandidateGrid(props: Props) {
  return (
    <div
      style={{ flex: 1, padding: "20px", overflow: "auto", "min-height": 0 }}
    >
      <Show when={props.state === "loading"}>
        <div
          style={{
            display: "grid",
            "grid-template-columns": "repeat(4, 1fr)",
            gap: "16px",
          }}
        >
          {Array.from({ length: 8 }).map(() => (
            <div class="card scanline" style={{ padding: "6px" }}>
              <Skeleton height="100%" style={{ "aspect-ratio": "16/9" }} />
              <div
                style={{
                  padding: "4px 6px",
                  display: "flex",
                  "flex-direction": "column",
                  gap: "6px",
                }}
              >
                <Skeleton height="14px" width="90%" />
                <Skeleton height="10px" width="60%" />
                <Skeleton
                  height="24px"
                  width="50%"
                  style={{ "margin-top": "8px" }}
                />
              </div>
            </div>
          ))}
        </div>
      </Show>

      <Show
        when={
          props.state === "results" ||
          props.state === "cache" ||
          props.state === "stale"
        }
      >
        <div
          style={{
            display: "grid",
            "grid-template-columns": "repeat(4, 1fr)",
            gap: "16px",
          }}
        >
          <For each={props.candidates}>
            {(c) => (
              <CandidateCard
                c={c}
                selected={props.selected.has(c.rank)}
                onToggle={() => props.onToggle(c.rank)}
                onOpen={props.onOpen}
              />
            )}
          </For>
        </div>
      </Show>

      <Show when={props.state === "empty"}>
        <div
          style={{
            display: "flex",
            "flex-direction": "column",
            "align-items": "center",
            "justify-content": "center",
            height: "100%",
            gap: "16px",
            padding: "40px",
          }}
        >
          <div
            class="display"
            style={{
              "font-size": "28px",
              color: "var(--text-secondary)",
              "text-align": "center",
              "max-width": "480px",
            }}
          >
            No outliers above the threshold.
          </div>
          <div
            style={{
              "font-size": "13px",
              color: "var(--text-muted)",
              "max-width": "420px",
              "text-align": "center",
              "line-height": 1.5,
            }}
          >
            현재 임계값으로는 후보 영상이 0건입니다. min-views / min-likes 를
            낮추거나 lookback 을 늘려 다시 시도해 보세요.
          </div>
        </div>
      </Show>

      <Show when={props.state === "error"}>
        <div
          style={{
            display: "flex",
            "justify-content": "center",
            "padding-top": "40px",
          }}
        >
          <div
            class="card"
            style={{
              "max-width": "540px",
              "border-color": "var(--status-error)",
              background: "var(--status-error-soft)",
              padding: "20px",
            }}
          >
            <div
              class="display"
              style={{ "font-size": "16px", "margin-bottom": "6px" }}
            >
              YouTube API unreachable
            </div>
            <div
              style={{
                "font-size": "12px",
                color: "var(--text-secondary)",
                "line-height": 1.6,
              }}
            >
              CLI 도 같은 에러를 받습니다. 네트워크 또는 GCP 상태를 확인하세요.
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
