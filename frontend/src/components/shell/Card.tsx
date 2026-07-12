import type { JSX } from "solid-js";

interface Props {
  children: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Card(props: Props) {
  return (
    <div class={`card ${props.class ?? ""}`} style={props.style}>
      {props.children}
    </div>
  );
}
