import { Show, type JSX } from "solid-js";

interface Props {
  children: JSX.Element;
  cli?: string; // "--days" 같은 플래그 — DESIGN.md §9.7
  hint?: string;
  class?: string;
}

export function FieldLabel(props: Props) {
  const help = () => props.hint ?? props.cli;

  return (
    <label class={`field-label ${props.class ?? ""}`}>
      {props.children}
      <Show when={help()}>
        <span class={props.hint ? "hint" : "cli"}>{help()}</span>
      </Show>
    </label>
  );
}
