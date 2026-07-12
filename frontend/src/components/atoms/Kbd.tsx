import type { JSX } from "solid-js";
interface Props {
  children: JSX.Element;
  class?: string;
}
export function Kbd(props: Props) {
  return <span class={`kbd ${props.class ?? ""}`}>{props.children}</span>;
}
