import { api } from "@/api/commands";
import { Button } from "@/components/atoms/Button";
import { AsyncImagePreview } from "@/views/common/AsyncImagePreview";
import { RegenLED } from "@/views/common/StagePrimitives";
import { formatBytes, manifestAssetPath } from "@/views/common/stageUtils";
import type { ImageScene } from "../lib/parseImageManifest";

interface Props {
  scene: ImageScene;
  manifestPath: string;
  aspect?: string;
}

export function ImageSceneCard(props: Props) {
  const imagePath = () =>
    manifestAssetPath(props.manifestPath, props.scene.filename, "scenes");
  const placeholderClass = () =>
    `image-placeholder${props.aspect === "16:9" ? " aspect-16-9" : ""}`;

  function reveal() {
    const p = imagePath();
    if (!p) return;
    void api.revealInFinder(p).catch(() => {
      /* 토스트는 후속 */
    });
  }

  return (
    <article
      class="image-scene-card"
      onDblClick={(e) => {
        e.stopPropagation();
        reveal();
      }}
      title="더블 클릭 → Finder 에서 열기"
    >
      <AsyncImagePreview
        class={placeholderClass()}
        path={imagePath()}
        alt={`Scene ${props.scene.scene_idx}`}
        fallback="PNG"
        readFile={api.readImageFile}
      />
      <div class="image-card-meta">
        <span class="display">
          #{props.scene.scene_idx} · {props.scene.label}
        </span>
        <RegenLED
          state={props.scene.cache_hit ? "cached" : "elapsed"}
          elapsedS={props.scene.elapsed_s}
        />
      </div>
      <div class="mono muted">
        {formatBytes(props.scene.bytes)} · {props.scene.filename}
      </div>
      <div class="mono muted image-path">{imagePath()}</div>
      <div class="stage-card-actions">
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            navigator.clipboard?.writeText(
              props.scene.image_prompt ?? imagePath(),
            );
          }}
        >
          Copy prompt
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            reveal();
          }}
        >
          Open ↗
        </Button>
      </div>
    </article>
  );
}
