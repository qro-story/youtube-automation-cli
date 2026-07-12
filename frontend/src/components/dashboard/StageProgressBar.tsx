const STAGE_TOTAL = 8;

interface Props {
  stage: number; // 0..7 (현재 도달한 stage index)
  status: string; // 'running' | 'completed' | 'failed' | ...
}

export function StageProgressBar(props: Props) {
  const tone = () => {
    switch (props.status) {
      case "running":
        return "var(--accent-amber)";
      case "completed":
        return "var(--status-success)";
      case "failed":
        return "var(--status-error)";
      default:
        return "var(--text-muted)";
    }
  };
  return (
    <div style={{ display: "flex", gap: "2px", height: "4px", width: "100%" }}>
      {Array.from({ length: STAGE_TOTAL }).map((_, i) => {
        const filled = i < props.stage;
        const current = i === props.stage && props.status === "running";
        return (
          <div
            style={{
              flex: 1,
              height: "100%",
              "border-radius": "1px",
              background: filled || current ? tone() : "var(--bg-elevated)",
              opacity: current ? 1 : filled ? 1 : 0.4,
              animation: current
                ? "led-pulse 1.4s ease-in-out infinite"
                : "none",
            }}
          />
        );
      })}
    </div>
  );
}
