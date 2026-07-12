import { For, Show, type JSX } from "solid-js";

import { LED } from "@/components/atoms/LED";

interface StageCostChipProps {
  amountUsd: number;
  variant?: "footer" | "inline";
  breakdown?: { label: string; amountUsd: number }[];
}

export function StageCostChip(props: StageCostChipProps) {
  const label = () => (props.variant === "footer" ? "Estimated" : "$");
  return (
    <span class={`stage-cost-chip ${props.variant ?? "inline"}`}>
      <span class="muted">{label()}</span>
      <Show
        when={props.breakdown && props.breakdown.length > 0}
        fallback={
          <span class="mono tabnum">${props.amountUsd.toFixed(2)}</span>
        }
      >
        <For each={props.breakdown}>
          {(item) => (
            <span class="mono tabnum">
              {item.label} ${item.amountUsd.toFixed(3)}
            </span>
          )}
        </For>
      </Show>
    </span>
  );
}

interface TimeEstimateChipProps {
  label?: string;
  seconds: number;
}

export function TimeEstimateChip(props: TimeEstimateChipProps) {
  const text = () => {
    if (props.seconds < 60) return `~${props.seconds}s`;
    return `~${Math.round(props.seconds / 60)}min`;
  };
  return (
    <span class="stage-cost-chip footer">
      <span class="muted">{props.label ?? "Estimated"}</span>
      <span class="mono tabnum">{text()}</span>
    </span>
  );
}

interface CacheBadgeProps {
  cachedAt?: number;
  scope?: "all" | "partial";
  label?: string;
}

export function CacheBadge(props: CacheBadgeProps) {
  return (
    <span class="cache-badge">
      <LED tone="cached" size="sm" still />
      <span>
        {props.label ??
          (props.scope === "partial" ? "partial cache" : "served from cache")}
      </span>
    </span>
  );
}

interface RegenLEDProps {
  state: "cached" | "elapsed";
  elapsedS?: number;
}

export function RegenLED(props: RegenLEDProps) {
  return (
    <span class="regen-led">
      <LED
        tone={props.state === "cached" ? "cached" : "amber"}
        size="sm"
        still={props.state === "cached"}
      />
      <span class="mono tabnum">
        {props.state === "cached"
          ? "cached"
          : `${(props.elapsedS ?? 0).toFixed(1)}s`}
      </span>
    </span>
  );
}

interface EmptyBrickProps {
  title: string;
  children: JSX.Element;
}

export function EmptyBrick(props: EmptyBrickProps) {
  return (
    <div class="stage-empty-brick">
      <div class="display">{props.title}</div>
      <div class="secondary">{props.children}</div>
    </div>
  );
}

interface StageRunNoticeProps {
  stage: string;
  title: string;
  message: string;
  percent?: number | null;
  detail?: string;
  actions?: JSX.Element;
}

export function StageRunNotice(props: StageRunNoticeProps) {
  const percent = () =>
    props.percent == null
      ? null
      : Math.max(0, Math.min(100, Math.round(props.percent)));

  return (
    <div class="stage-run-notice">
      <div class="stage-run-copy">
        <div class="mono muted" style={{ "font-size": "11px" }}>
          {props.stage}
        </div>
        <div class="stage-run-title">
          <LED tone="amber" size="md" />
          <span class="display">{props.title}</span>
        </div>
        <p>{props.message}</p>
        <Show when={props.detail}>
          <div class="mono muted">{props.detail}</div>
        </Show>
      </div>
      <div class="stage-run-progress">
        <div
          class={`stage-progress-meter ${percent() == null ? "indeterminate" : ""}`}
        >
          <div style={{ width: percent() == null ? "36%" : `${percent()}%` }} />
        </div>
        <span class="mono tabnum">
          {percent() == null ? "running" : `${percent()}%`}
        </span>
      </div>
      <Show when={props.actions}>
        <div class="stage-run-actions">{props.actions}</div>
      </Show>
    </div>
  );
}
