import type { JSX } from "solid-js";
interface Props {
  checked: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  children: JSX.Element;
  class?: string;
}
export function Radio(props: Props) {
  return (
    <label
      class={`radio ${props.checked ? "on" : ""} ${props.disabled ? "disabled" : ""} ${props.class ?? ""}`}
      onClick={() => !props.disabled && props.onSelect?.()}
    >
      <span class="dot" aria-hidden="true" />
      <span>{props.children}</span>
    </label>
  );
}
