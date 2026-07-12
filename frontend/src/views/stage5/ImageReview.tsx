import { For } from "solid-js";

import { api } from "@/api/commands";
import { Button } from "@/components/atoms/Button";
import { StageHeader } from "@/views/common/StageHeader";
import { CacheBadge, StageCostChip } from "@/views/common/StagePrimitives";
import type { ImageManifest } from "./lib/parseImageManifest";
import { ImageSceneCard } from "./components/ImageSceneCard";

interface Props {
  manifest: ImageManifest | null;
  manifestPath: string;
  onRegenerate: () => void;
  onSendToStage6: () => void;
}

export function ImageReview(props: Props) {
  const scenes = () => props.manifest?.scenes ?? [];
  const expectedSceneCount = () =>
    props.manifest?.scene_count ?? scenes().length;
  const isComplete = () =>
    props.manifest != null && scenes().length === expectedSceneCount();
  const cached = () => scenes().filter((scene) => scene.cache_hit).length;
  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 5 · Imager"
        title="Image Pack Review"
        meta={
          <span>
            {scenes().length}/{expectedSceneCount()} scenes ·{" "}
            {props.manifest?.quality ?? "medium"} ·{" "}
            {props.manifest?.aspect_ratio ?? "9:16"}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Regenerate
            </Button>
            <Button
              variant="ghost"
              disabled={!props.manifestPath}
              onClick={() => {
                if (!props.manifestPath) return;
                void api.revealInFinder(props.manifestPath).catch(() => {
                  /* 토스트는 후속 */
                });
              }}
              title="이 image pack 의 폴더를 Finder 에서 열기"
            >
              Open in Finder
            </Button>
            <Button
              variant="primary"
              disabled={!isComplete()}
              onClick={props.onSendToStage6}
            >
              Send to Stage 6
            </Button>
          </>
        }
      />
      <div class="stage-status-row">
        {cached() > 0 && (
          <CacheBadge
            scope="partial"
            label={`${cached()}/${scenes().length} served from cache`}
          />
        )}
        <StageCostChip amountUsd={0.6} />
      </div>
      {!isComplete() && (
        <div class="stage-warning">
          Image pack is incomplete. Generate all {expectedSceneCount()} scenes
          before sending it to Stage 6.
        </div>
      )}
      <div class="image-grid">
        <For each={scenes()}>
          {(scene) => (
            <ImageSceneCard
              scene={scene}
              manifestPath={props.manifestPath}
              aspect={props.manifest?.aspect_ratio}
            />
          )}
        </For>
      </div>
    </div>
  );
}
