import { Button } from "@/components/atoms/Button";
import { StageHeader } from "@/views/common/StageHeader";
import type { RenderProgressState } from "./lib/parseRenderEvent";
import { RenderProgressBar } from "./components/RenderProgressBar";
import { SubPhaseChecklist } from "./components/SubPhaseChecklist";
import { RecentLogTail } from "./components/RecentLogTail";

interface Props {
  progress: RenderProgressState;
  onCancel: () => void;
}

export function RenderProgress(props: Props) {
  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 6 · Editor"
        title="Rendering video"
        meta={
          <span>
            {props.progress.percent}% · ETA 37min ·{" "}
            {props.progress.currentPhase}
          </span>
        }
        actions={
          <Button variant="destructive" onClick={props.onCancel}>
            Cancel
          </Button>
        }
      />
      <RenderProgressBar percent={props.progress.percent} />
      <div class="render-grid">
        <SubPhaseChecklist current={props.progress.currentPhase} />
        <RecentLogTail
          lines={[
            props.progress.message || "Waiting for Remotion output",
            "Rendering frames will stream here.",
          ]}
        />
      </div>
    </div>
  );
}
