import type { JSX } from "solid-js";
interface Props {
  checked: boolean;
  onChange?: (v: boolean) => void;
  children: JSX.Element;
  class?: string;
}
export function Checkbox(props: Props) {
  return (
    <label
      class={`checkbox ${props.checked ? "on" : ""} ${props.class ?? ""}`}
      onClick={() => props.onChange?.(!props.checked)}
    >
      <span class="box" aria-hidden="true" />
      <span>{props.children}</span>
    </label>
  );
}
