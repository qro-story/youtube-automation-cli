import type { JSX } from "solid-js";
interface Props {
  on?: boolean;
  add?: boolean;
  onClick?: () => void;
  children: JSX.Element;
  class?: string;
}
export function Chip(props: Props) {
  const cls = () =>
    ["chip", props.on ? "on" : "", props.add ? "add" : "", props.class ?? ""]
      .filter(Boolean)
      .join(" ");
  return (
    <span class={cls()} onClick={props.onClick}>
      {props.children}
    </span>
  );
}
