import { Show, type JSX } from "solid-js";

interface Props {
  rail: JSX.Element;
  main: JSX.Element;
  feed?: JSX.Element;
}

export function Layout(props: Props) {
  return (
    <div class={`shell ${props.feed ? "" : "no-feed"}`}>
      {props.rail}
      {props.main}
      <Show when={props.feed}>{props.feed}</Show>
    </div>
  );
}
