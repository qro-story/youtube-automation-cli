import type { JSX } from "solid-js";

interface Props {
  title: JSX.Element;
  meta?: JSX.Element;
  actions?: JSX.Element;
  class?: string;
}

export function PanelHeader(props: Props) {
  return (
    <div class={`panel-header ${props.class ?? ""}`}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
        <div class="panel-title">{props.title}</div>
        {props.meta && <div class="panel-meta">{props.meta}</div>}
      </div>
      {props.actions && (
        <div style={{ display: "flex", gap: "8px" }}>{props.actions}</div>
      )}
    </div>
  );
}
