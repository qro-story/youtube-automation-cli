import type { JSX } from "solid-js";

interface Props {
  width?: string;
  height?: string;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Skeleton(props: Props) {
  return (
    <div
      class={`skel ${props.class ?? ""}`}
      style={{
        width: props.width ?? "100%",
        height: props.height ?? "12px",
        ...props.style,
      }}
    />
  );
}
