import { Show, type JSX } from "solid-js";
import { LED, type LedTone } from "./LED";

export type BadgeStatus =
  | "running"
  | "success"
  | "warning"
  | "error"
  | "queued"
  | "cached"
  | "idle";

interface Props {
  status: BadgeStatus;
  children?: JSX.Element;
  class?: string;
}

const TONE: Record<BadgeStatus, LedTone | null> = {
  running: "amber",
  success: "success",
  warning: "warning",
  error: "error",
  queued: "queued",
  cached: "muted",
  idle: null,
};

export function StatusBadge(props: Props) {
  const tone = () => TONE[props.status];
  return (
    <span class={`badge ${props.status} ${props.class ?? ""}`}>
      <Show when={tone()}>
        <LED tone={tone()!} size="sm" still={props.status !== "running"} />
      </Show>
      {props.children ?? props.status}
    </span>
  );
}
