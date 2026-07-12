interface Props {
  rank: number;
  duration: string; // "0:34"
  region: string;
  type: "long" | "short";
  videoId: string;
  thumbnailUrl?: string; // YouTube 원본. 없으면 fallback gradient.
  ratio?: string;
}

const PALETTES = [
  ["#3a2f25", "#1f1816"],
  ["#1c2733", "#0f1820"],
  ["#2a3326", "#1a1f17"],
  ["#332229", "#1f161c"],
  ["#2d2a35", "#1c1922"],
  ["#332e1c", "#1f1c10"],
];

export function VideoThumb(props: Props) {
  const fallback = () => {
    const [c1, c2] = PALETTES[(props.rank - 1) % PALETTES.length];
    return `linear-gradient(135deg, ${c1}, ${c2})`;
  };

  return (
    <div
      style={{
        "aspect-ratio": props.ratio ?? "16/9",
        background: props.thumbnailUrl
          ? `url(${props.thumbnailUrl}) center/cover`
          : fallback(),
        "border-radius": "2px",
        position: "relative",
        overflow: "hidden",
        border: "1px solid var(--border-hairline)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          "background-image":
            "repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 4px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: "6px",
          left: "6px",
          "font-family": "var(--font-display)",
          "font-weight": 700,
          "font-size": "18px",
          color: "var(--accent-amber)",
          "text-shadow": "0 1px 4px rgba(0,0,0,0.6)",
          "line-height": 1,
        }}
      >
        #{props.rank}
      </div>
      <div
        style={{
          position: "absolute",
          top: "6px",
          right: "6px",
          "font-family": "var(--font-mono)",
          "font-size": "9px",
          color: "rgba(255,255,255,0.6)",
          background: "rgba(0,0,0,0.4)",
          padding: "1px 5px",
          "border-radius": "2px",
        }}
      >
        {props.type}
      </div>
      <div
        style={{
          position: "absolute",
          bottom: "5px",
          right: "6px",
          "font-family": "var(--font-mono)",
          "font-size": "10px",
          color: "rgba(255,255,255,0.85)",
          background: "rgba(0,0,0,0.55)",
          padding: "1px 5px",
          "border-radius": "2px",
        }}
      >
        {props.duration} · {props.region}
      </div>
    </div>
  );
}
