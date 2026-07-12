import { Card } from "@/components/shell/Card";

export interface Insight {
  video_id: string;
  title: string;
  why_it_worked: string;
  outlier_score?: number;
}

interface Props {
  ins: Insight;
}

export function InsightCard(props: Props) {
  return (
    <Card style={{ padding: "12px" }}>
      <div style={{ display: "flex", gap: "10px" }}>
        <div
          style={{
            width: "56px",
            height: "32px",
            background: "linear-gradient(135deg, #2a3340, #1a2230)",
            border: "1px solid var(--border-hairline)",
            "border-radius": "2px",
            "flex-shrink": 0,
          }}
        />
        <div style={{ flex: 1, "min-width": 0 }}>
          <div
            style={{
              display: "flex",
              "justify-content": "space-between",
              "align-items": "baseline",
              gap: "8px",
            }}
          >
            <span class="mono amber" style={{ "font-size": "10px" }}>
              {props.ins.video_id}
            </span>
            {props.ins.outlier_score != null && (
              <span
                style={{ display: "flex", "align-items": "center", gap: "4px" }}
              >
                <span
                  style={{
                    "font-size": "9px",
                    color: "var(--text-muted)",
                    "text-transform": "uppercase",
                    "letter-spacing": "1px",
                  }}
                >
                  outlier
                </span>
                <span
                  class="display-bold tabnum amber"
                  style={{ "font-size": "16px" }}
                >
                  {props.ins.outlier_score.toFixed(1)}
                </span>
              </span>
            )}
          </div>
          <div
            class="display"
            style={{
              "font-size": "12px",
              "line-height": "16px",
              color: "var(--text-primary)",
              "margin-top": "4px",
              display: "-webkit-box",
              "-webkit-line-clamp": 2,
              "-webkit-box-orient": "vertical",
              overflow: "hidden",
            }}
          >
            {props.ins.title}
          </div>
        </div>
      </div>
      <div
        style={{
          "font-size": "11px",
          color: "var(--text-muted)",
          "margin-top": "10px",
          "margin-bottom": "4px",
        }}
      >
        Why it worked
      </div>
      <div
        class="text-pretty"
        style={{
          "font-size": "12px",
          color: "var(--text-secondary)",
          "line-height": "17px",
        }}
      >
        {props.ins.why_it_worked}
      </div>
    </Card>
  );
}
