import { For, Show } from "solid-js";

import type { ScraperSummary } from "./scraperSummary";

interface Props {
  summary: ScraperSummary | null;
}

function countLabel(value: number | null): string {
  return value == null ? "n/a" : value.toLocaleString();
}

export function ScraperRunSummary(props: Props) {
  const metrics = () => {
    const counts = props.summary?.counts;
    return [
      { label: "searched", value: countLabel(counts?.searched ?? null) },
      { label: "enriched", value: countLabel(counts?.enriched ?? null) },
      { label: "passed", value: countLabel(counts?.passed ?? null) },
      { label: "saved", value: countLabel(counts?.saved ?? 0) },
    ];
  };

  return (
    <Show when={props.summary}>
      {(summary) => (
        <section
          style={{
            padding: "12px 20px",
            border: "0 solid var(--border-hairline)",
            "border-bottom-width": "1px",
            background: "var(--bg-panel)",
            display: "grid",
            "grid-template-columns":
              "minmax(220px, 1.4fr) repeat(5, minmax(72px, auto))",
            gap: "12px",
            "align-items": "center",
          }}
        >
          <div style={{ "min-width": 0 }}>
            <div
              class="mono"
              style={{
                "font-size": "11px",
                color: "var(--text-muted)",
                overflow: "hidden",
                "text-overflow": "ellipsis",
                "white-space": "nowrap",
              }}
            >
              {summary().filePath ?? "output pending"}
            </div>
            <div
              style={{
                "font-size": "12px",
                color: "var(--text-secondary)",
                overflow: "hidden",
                "text-overflow": "ellipsis",
                "white-space": "nowrap",
              }}
            >
              {summary().paramsLabel}
            </div>
          </div>

          <For each={metrics()}>
            {(item) => (
              <div>
                <div
                  class="mono tabnum"
                  style={{ "font-size": "14px", color: "var(--text-primary)" }}
                >
                  {item.value}
                </div>
                <div
                  style={{
                    "font-size": "9px",
                    color: "var(--text-muted)",
                    "text-transform": "uppercase",
                    "letter-spacing": "1px",
                  }}
                >
                  {item.label}
                </div>
              </div>
            )}
          </For>

          <div>
            <div
              class="mono tabnum"
              style={{ "font-size": "14px", color: "var(--accent-amber)" }}
            >
              {summary().quotaUsed.toLocaleString()}
            </div>
            <div
              style={{
                "font-size": "9px",
                color: "var(--text-muted)",
                "text-transform": "uppercase",
                "letter-spacing": "1px",
              }}
            >
              quota
            </div>
          </div>
        </section>
      )}
    </Show>
  );
}
