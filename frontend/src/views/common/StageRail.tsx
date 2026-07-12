import { For } from "solid-js";

import { LED } from "@/components/atoms/LED";
import { Kbd } from "@/components/atoms/Kbd";
import { useApp } from "@/router";
import { STAGE_LABELS } from "./stageUtils";

interface Props {
  projectId: number;
}

export function StageRail(props: Props) {
  const app = useApp();
  const active = () => {
    const page = app.page();
    return page.kind === "stage" ? page.stage : -1;
  };
  return (
    <aside class="rail">
      <div class="rail-header">
        <div class="rail-title">Pipeline</div>
        <button class="btn ghost sm" onClick={app.goDashboard}>
          Home
        </button>
      </div>
      <div class="rail-list">
        <For each={STAGE_LABELS}>
          {(label, idx) => (
            <div
              class={`rail-item ${active() === idx() ? "active" : ""}`}
              onClick={() => app.goStage(props.projectId, idx())}
            >
              <LED
                tone={active() === idx() ? "amber" : "dim"}
                size="sm"
                still={active() !== idx()}
              />
              <span class="display" style={{ "font-size": "12px" }}>
                {idx()} · {label}
              </span>
              <Kbd>⌘{idx()}</Kbd>
            </div>
          )}
        </For>
      </div>
    </aside>
  );
}
