import type { JSX } from "solid-js";

interface Props {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  onInput?: (v: string) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  warning?: boolean;
  autofocus?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
  ariaLabel?: string;
}

export function Input(props: Props) {
  return (
    <input
      class={`input ${props.warning ? "warning" : ""} ${props.class ?? ""}`}
      style={props.style}
      placeholder={props.placeholder}
      value={props.value ?? props.defaultValue ?? ""}
      autofocus={props.autofocus}
      aria-label={props.ariaLabel}
      onInput={(e) => props.onInput?.(e.currentTarget.value)}
      onKeyDown={(e) => props.onKeyDown?.(e)}
    />
  );
}
