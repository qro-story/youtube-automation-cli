import type { JSX } from "solid-js";

interface Props {
  stage: string;
  title: string;
  meta?: JSX.Element;
  actions?: JSX.Element;
}

export function StageHeader(props: Props) {
  return (
    <div class="stage-header">
      <div>
        <div class="mono muted" style={{ "font-size": "11px" }}>
          {props.stage}
        </div>
        <h1 class="display">{props.title}</h1>
        {props.meta && <div class="stage-header-meta">{props.meta}</div>}
      </div>
      {props.actions && <div class="stage-header-actions">{props.actions}</div>}
    </div>
  );
}
