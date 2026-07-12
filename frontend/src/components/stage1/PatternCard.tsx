import { Card } from "@/components/shell/Card";

export interface Pattern {
  pattern: string;
  evidence: string[]; // video_id list
}

interface Props {
  p: Pattern;
  idx: number;
}

export function PatternCard(props: Props) {
  return (
    <Card
      style={{ padding: "12px", "padding-left": "16px", position: "relative" }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: "8px",
          bottom: "8px",
          width: "3px",
          background: "var(--accent-amber)",
          "border-radius": "1px",
        }}
      />
      <div
        style={{
          display: "flex",
          "justify-content": "space-between",
          "align-items": "baseline",
          "margin-bottom": "6px",
        }}
      >
        <span
          class="display-bold"
          style={{
            "font-size": "11px",
            color: "var(--accent-amber)",
            "letter-spacing": "0.05em",
          }}
        >
          PATTERN #{props.idx + 1}
        </span>
        <span class="mono muted" style={{ "font-size": "10px" }}>
          evidence · {props.p.evidence.length}
        </span>
      </div>
      <div
        class="display text-pretty"
        style={{
          "font-size": "13px",
          "line-height": "18px",
          color: "var(--text-primary)",
          display: "-webkit-box",
          "-webkit-line-clamp": 3,
          "-webkit-box-orient": "vertical",
          overflow: "hidden",
        }}
      >
        {props.p.pattern}
      </div>
      <div style={{ display: "flex", gap: "4px", "margin-top": "8px" }}>
        {props.p.evidence.map((vid, i) => (
          <div
            title={vid}
            style={{
              width: "38px",
              height: "22px",
              "border-radius": "2px",
              background: `linear-gradient(135deg, hsl(${(props.idx * 47 + i * 31) % 360}, 18%, 18%), hsl(${(props.idx * 47 + i * 31 + 40) % 360}, 14%, 12%))`,
              border: "1px solid var(--border-hairline)",
            }}
          />
        ))}
      </div>
    </Card>
  );
}
