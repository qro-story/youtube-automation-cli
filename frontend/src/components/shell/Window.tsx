import { Show, type JSX } from "solid-js";

import { LED } from "@/components/atoms/LED";

interface Props {
  projectName?: string;
  runningLabel?: string;
  runningPct?: number;
  children: JSX.Element;
  onSettings?: () => void;
}

export function Window(props: Props) {
  return (
    <div class="window">
      <div class="titlebar">
        <div class="traffic-lights" aria-hidden="true">
          <span class="tl red" />
          <span class="tl yellow" />
          <span class="tl green" />
        </div>
        <div class="titlebar-center">
          <span class="titlebar-app">yt-automation</span>
          <span class="titlebar-sep">·</span>
          <span class="mono" style={{ "font-size": "11px" }}>
            {props.projectName ?? "~/projects"}
          </span>
          <Show when={props.runningLabel}>
            <span class="titlebar-sep">·</span>
            <span class="menubar-status">
              <LED tone="amber" size="sm" />
              <span>{props.runningLabel}</span>
              <Show when={props.runningPct != null}>
                <span class="muted">· {props.runningPct}%</span>
              </Show>
            </span>
          </Show>
        </div>
        <div class="titlebar-right">
          <span class="cmdk-hint">
            <span style={{ "font-size": "11px" }}>⌘</span>K
          </span>
          <button
            class="btn icon"
            aria-label="settings"
            onClick={props.onSettings}
          >
            ⚙
          </button>
        </div>
      </div>
      <div class="menubar">
        <span class="menubar-item">File</span>
        <span class="menubar-item">Edit</span>
        <span class="menubar-item">Stage</span>
        <span class="menubar-item">Run</span>
        <span class="menubar-item">View</span>
        <span class="menubar-item">Window</span>
        <span class="menubar-item">Help</span>
        <span class="menubar-spacer" />
        <span
          class="mono"
          style={{ "font-size": "10px", color: "var(--text-muted)" }}
        >
          sqlite · ~/Library/Application Support/youtube-automation/db/app.db
        </span>
      </div>
      {props.children}
    </div>
  );
}
