import type { JSX } from "solid-js";

type Kind =
  | "scraper"
  | "brief"
  | "script"
  | "wave"
  | "board"
  | "img"
  | "video"
  | "thumb";

const BASE: JSX.CSSProperties = {
  width: "24px",
  height: "24px",
  "border-radius": "var(--r-xs)",
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-hairline)",
  overflow: "hidden",
  position: "relative",
};

export function StageThumb(props: { kind: Kind }) {
  switch (props.kind) {
    case "scraper":
      return (
        <div
          style={{
            ...BASE,
            background: "#1a2330",
            "border-color": "var(--data-blueprint)",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: "3px",
              border: "1px solid #2d4256",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: "4px",
              left: "5px",
              right: "5px",
              height: "1px",
              background: "var(--data-blueprint)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: "8px",
              left: "5px",
              width: "8px",
              height: "1px",
              background: "var(--data-blueprint)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: "12px",
              left: "5px",
              right: "7px",
              height: "1px",
              background: "var(--text-muted)",
            }}
          />
        </div>
      );
    case "brief":
      return (
        <div style={BASE}>
          <div style={{ padding: "3px" }}>
            <div
              style={{
                height: "2px",
                background: "var(--text-muted)",
                "margin-bottom": "2px",
              }}
            />
            <div
              style={{
                height: "1px",
                background: "var(--text-muted)",
                opacity: 0.6,
                "margin-bottom": "1px",
              }}
            />
            <div
              style={{
                height: "1px",
                background: "var(--text-muted)",
                opacity: 0.6,
                "margin-bottom": "1px",
              }}
            />
            <div
              style={{
                height: "1px",
                background: "var(--text-muted)",
                opacity: 0.4,
                width: "60%",
              }}
            />
          </div>
        </div>
      );
    case "script":
      return (
        <div style={BASE}>
          <div
            style={{
              padding: "2px 3px",
              "font-family": "var(--font-mono)",
              "font-size": "7px",
              color: "var(--text-muted)",
              "line-height": "8px",
            }}
          >
            ##
            <br />
            ##
            <br />
            ##
          </div>
        </div>
      );
    case "wave":
      return (
        <div style={BASE}>
          <div
            style={{
              display: "flex",
              "align-items": "center",
              "justify-content": "space-around",
              height: "100%",
              padding: "0 3px",
            }}
          >
            {[3, 7, 5, 9, 4, 6, 3].map((h) => (
              <div
                style={{
                  width: "1.5px",
                  height: `${h}px`,
                  background: "var(--data-blueprint)",
                }}
              />
            ))}
          </div>
        </div>
      );
    case "board":
      return (
        <div style={BASE}>
          <div
            style={{
              display: "grid",
              "grid-template-columns": "1fr 1fr",
              "grid-template-rows": "1fr 1fr",
              gap: "1px",
              padding: "2px",
              height: "100%",
            }}
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                style={{
                  background: i < 2 ? "#2a3340" : "#1f2229",
                  "border-radius": "1px",
                }}
              />
            ))}
          </div>
        </div>
      );
    case "img":
      return (
        <div
          style={{
            ...BASE,
            background: "linear-gradient(135deg, #2a3a52, #4a3625)",
          }}
        >
          <div
            style={{
              position: "absolute",
              bottom: "2px",
              right: "2px",
              width: "6px",
              height: "6px",
              "border-radius": "50%",
              background: "var(--accent-amber)",
              opacity: 0.6,
            }}
          />
        </div>
      );
    case "video":
      return (
        <div style={BASE}>
          <div
            style={{
              position: "absolute",
              inset: "2px",
              background: "#1a2230",
              display: "flex",
              "align-items": "center",
              "justify-content": "center",
            }}
          >
            <div
              style={{
                width: 0,
                height: 0,
                "border-left": "5px solid var(--text-secondary)",
                "border-top": "3px solid transparent",
                "border-bottom": "3px solid transparent",
                "margin-left": "1px",
              }}
            />
          </div>
        </div>
      );
    case "thumb":
      return (
        <div style={{ ...BASE, background: "#3a1f1c" }}>
          <div
            style={{
              padding: "2px",
              "font-family": "var(--font-display)",
              "font-weight": 700,
              "font-size": "10px",
              color: "var(--accent-amber)",
              "text-align": "center",
              "line-height": "20px",
            }}
          >
            99%
          </div>
        </div>
      );
  }
}
