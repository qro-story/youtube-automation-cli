import { api } from "@/api/commands";
import { Button } from "@/components/atoms/Button";
import { AsyncImagePreview } from "@/views/common/AsyncImagePreview";
import { RegenLED } from "@/views/common/StagePrimitives";
import { manifestAssetPath } from "@/views/common/stageUtils";
import type { ThumbnailVariant } from "../lib/parseThumbnailPack";

interface Props {
  variant: ThumbnailVariant;
  manifestPath: string;
  selected: boolean;
  onSelect: () => void;
}

export function ThumbnailCard(props: Props) {
  const imagePath = () =>
    props.variant.filename
      ? manifestAssetPath(
          props.manifestPath,
          props.variant.filename,
          "thumbnails",
        )
      : "";
  function reveal() {
    const p = imagePath();
    if (!p) return;
    void api.revealInFinder(p).catch(() => {
      /* 토스트는 후속 */
    });
  }

  return (
    <article
      class={`thumbnail-card ${props.selected ? "selected" : ""}`}
      onClick={props.onSelect}
      onDblClick={(e) => {
        e.stopPropagation();
        reveal();
      }}
      title="더블 클릭 → Finder 에서 열기"
    >
      <AsyncImagePreview
        class="thumbnail-preview"
        path={imagePath()}
        alt={`Thumbnail variant ${props.variant.variant_idx}`}
        fallback={props.variant.error ? "failed" : "16:9"}
        readFile={api.readThumbnailFile}
      />
      <div class="image-card-meta">
        <span class="display">
          #{props.variant.variant_idx} · {props.variant.concept_label}
        </span>
        <RegenLED
          state={props.variant.cache_hit ? "cached" : "elapsed"}
          elapsedS={props.variant.elapsed_s}
        />
      </div>
      <div class="mono muted">{props.variant.image_prompt}</div>
      {props.variant.error && (
        <div class="stage-warning">{props.variant.error}</div>
      )}
      <div class="stage-card-actions">
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            navigator.clipboard?.writeText(props.variant.image_prompt);
          }}
        >
          Copy
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            navigator.clipboard?.writeText(imagePath());
          }}
        >
          Copy path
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
