import { api } from "@/api/commands";
import { Button } from "@/components/atoms/Button";
import { AsyncVideoPreview } from "@/views/common/AsyncVideoPreview";
import { StageHeader } from "@/views/common/StageHeader";
import { CacheBadge } from "@/views/common/StagePrimitives";
import { SceneTimeline } from "./components/SceneTimeline";

interface Props {
  title: string;
  videoPath: string;
  aspect?: string;
  draft?: boolean;
  onRegenerate: () => void;
  onSendToStage7: () => void;
}

export function VideoReview(props: Props) {
  const aspectStyle = () => {
    const a = props.aspect ?? "16:9";
    const [w, h] = a.split(":").map((n) => Number(n) || 0);
    return w > 0 && h > 0 ? `${w} / ${h}` : "16 / 9";
  };
  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 6 · Editor"
        title={props.title}
        meta={
          <span>
            <span>final.mp4</span> · {props.aspect ?? "16:9"}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Re-render
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                void api.revealInFinder(props.videoPath).catch(() => {
                  /* ignore — UI 토스트는 후속 */
                });
              }}
              title="output 폴더를 Finder 에서 열어 final.mp4 / audio.mp3 / subtitles.srt / final_no_subs.mp4 (export-stems 일 때) 를 직접 cp"
            >
              Open in Finder
            </Button>
            <Button variant="primary" onClick={props.onSendToStage7}>
              Send to Stage 7
            </Button>
          </>
        }
      />
      {props.draft && (
        <div class="stage-warning">
          draft 720p · Re-render as final before publishing.
        </div>
      )}
      <AsyncVideoPreview
        class="video-player-box"
        style={{ "aspect-ratio": aspectStyle() }}
        path={props.videoPath}
        readFile={api.readVideoFile}
      />
      <SceneTimeline
        scenes={[
          { label: "Hook", duration_s: 8 },
          { label: "Body", duration_s: 120 },
          { label: "Close", duration_s: 40 },
        ]}
      />
      <div class="stage-status-row">
        <CacheBadge label="video ready" />
      </div>
    </div>
  );
}
