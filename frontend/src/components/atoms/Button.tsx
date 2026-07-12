import type { JSX } from "solid-js";

type Variant = "primary" | "ghost" | "destructive" | "icon";
type Size = "sm" | "md" | "lg";

interface Props {
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  onClick?: (e: MouseEvent) => void;
  type?: "button" | "submit";
  class?: string;
  children: JSX.Element;
  ariaLabel?: string;
  title?: string;
}

export function Button(props: Props) {
  const v = () => props.variant ?? "ghost";
  const s = () => props.size ?? "md";
  const cls = () =>
    [
      "btn",
      v(),
      s() === "sm" ? "sm" : s() === "lg" ? "lg" : "",
      props.class ?? "",
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <button
      type={props.type ?? "button"}
      class={cls()}
      aria-disabled={props.disabled}
      aria-label={props.ariaLabel}
      title={props.title}
      onClick={(e) => {
        if (props.disabled) return;
        props.onClick?.(e);
      }}
    >
      {props.children}
    </button>
  );
}
