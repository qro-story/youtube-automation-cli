import { For } from "solid-js";

export interface VersionEntry {
  id: number;
  label: string;
  createdAt: number;
  isActive: boolean;
}

interface Props {
  versions: VersionEntry[];
  onSelect: (id: number) => void;
}

export function VersionRail(props: Props) {
  const sorted = () =>
    [...props.versions].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        "align-items": "stretch",
        gap: "4px",
        padding: "12px 8px",
        "border-right": "1px solid var(--border-hairline)",
        "min-height": 0,
      }}
    >
      <For each={sorted()}>
        {(v) => (
          <button
            type="button"
            role="button"
            aria-label={v.label}
            data-active={v.isActive ? "true" : "false"}
            onClick={() => props.onSelect(v.id)}
            style={{
              "font-family": "var(--font-mono)",
              "font-size": "11px",
              padding: "8px 6px",
              background: v.isActive ? "var(--bg-elevated)" : "transparent",
              color: v.isActive ? "var(--text-primary)" : "var(--text-secondary)",
              "border-bottom": v.isActive
                ? "2px solid var(--accent-amber)"
                : "2px solid transparent",
              border: "none",
              cursor: "pointer",
              "text-align": "center",
            }}
          >
            {v.label}
          </button>
        )}
      </For>
    </div>
  );
}
