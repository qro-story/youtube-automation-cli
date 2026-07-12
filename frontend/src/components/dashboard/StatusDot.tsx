import { LED, type LedTone } from "@/components/atoms/LED";

const MAP: Record<string, { tone: LedTone; label: string; still: boolean }> = {
  running: { tone: "amber", label: "running", still: false },
  completed: { tone: "success", label: "ok", still: true },
  failed: { tone: "error", label: "error", still: true },
  queued: { tone: "muted", label: "queued", still: true },
  cached: { tone: "muted", label: "cached", still: true },
  idle: { tone: "dim", label: "idle", still: true },
  archived: { tone: "dim", label: "archived", still: true },
};

interface Props {
  status: string | null;
  archived?: boolean;
}

export function StatusDot(props: Props) {
  const item = () => {
    if (props.archived) return MAP.archived;
    return MAP[props.status ?? "idle"] ?? MAP.idle;
  };
  return (
    <span
      style={{
        display: "inline-flex",
        "align-items": "center",
        gap: "6px",
        "font-family": "var(--font-mono)",
        "font-size": "11px",
        color: "var(--text-secondary)",
      }}
    >
      <LED tone={item().tone} size="sm" still={item().still} />
      {item().label}
    </span>
  );
}
