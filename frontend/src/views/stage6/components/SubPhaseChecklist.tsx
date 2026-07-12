import { For } from "solid-js";

import { LED } from "@/components/atoms/LED";

const PHASES = [
  "npm_install",
  "prepare_props",
  "chrome_warmup",
  "rendering_frames",
  "encoding_mp4",
  "finalize",
];

interface Props {
  current: string;
}

export function SubPhaseChecklist(props: Props) {
  const state = (phase: string) => {
    const currentIndex = PHASES.indexOf(props.current);
    const index = PHASES.indexOf(phase);
    if (index < currentIndex) return "done";
    if (index === currentIndex) return "active";
    return "queued";
  };
  return (
    <div class="subphase-list">
      <For each={PHASES}>
        {(phase) => (
          <div class={`subphase-row ${state(phase)}`}>
            <LED
              tone={
                state(phase) === "done"
                  ? "success"
                  : state(phase) === "active"
                    ? "amber"
                    : "dim"
              }
              size="sm"
              still={state(phase) !== "active"}
            />
            <span class="mono">{phase}</span>
            <span class="muted">{state(phase)}</span>
          </div>
        )}
      </For>
    </div>
  );
}
