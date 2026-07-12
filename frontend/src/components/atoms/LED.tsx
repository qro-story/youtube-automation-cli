import type { JSX } from "solid-js";

export type LedTone =
  | "amber"
  | "success"
  | "warning"
  | "error"
  | "queued"
  | "cached"
  | "muted"
  | "blueprint"
  | "dim";

interface Props {
  tone?: LedTone;
  size?: "sm" | "md";
  still?: boolean; // amber 만 펄스 — still 이면 정적 amber 표시
  class?: string;
  style?: JSX.CSSProperties;
}

export function LED(props: Props) {
  const tone = () => props.tone ?? "amber";
  const cls = () => {
    const t = tone();
    const baseTone = t === "amber" && props.still ? "amber-still" : t;
    return ["led", baseTone, props.size === "sm" ? "sm" : "", props.class ?? ""]
      .filter(Boolean)
      .join(" ");
  };
  return <span class={cls()} style={props.style} />;
}
