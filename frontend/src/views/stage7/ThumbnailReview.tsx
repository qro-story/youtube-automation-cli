import { createEffect, createMemo, createSignal, For } from "solid-js";

import { api } from "@/api/commands";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { StageHeader } from "@/views/common/StageHeader";
import { StageCostChip } from "@/views/common/StagePrimitives";
import { manifestAssetPath } from "@/views/common/stageUtils";
import type { ThumbnailPack } from "./lib/parseThumbnailPack";
import { ThumbnailCard } from "./components/ThumbnailCard";
import { TextCandidatePanel } from "./components/TextCandidatePanel";

interface Props {
  pack: ThumbnailPack | null;
  manifestPath: string;
  onRegenerate: () => void;
  onOpenExternal: (path: string) => void;
}

export function ThumbnailReview(props: Props) {
  const [selectedIdx, setSelectedIdx] = createSignal(0);
  const [mainText, setMainText] = createSignal("");
  const [subText, setSubText] = createSignal("");
  let hydratedPack: ThumbnailPack | null = null;
  createEffect(() => {
    const pack = props.pack;
    if (!pack || pack === hydratedPack) return;
    hydratedPack = pack;
    setMainText(pack.main_text?.[0] ?? "");
    setSubText(pack.sub_label?.[0] ?? "");
  });
  const selected = createMemo(
    () => props.pack?.thumbnails[selectedIdx()] ?? null,
  );
  const imagePath = () =>
    selected()?.filename
      ? manifestAssetPath(
          props.manifestPath,
          selected()!.filename!,
          "thumbnails",
        )
      : "";
  const combo = () => `${imagePath()}\n${mainText()}\n${subText()}`;

  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 7 · Thumbnailer"
        title="Thumbnail Review"
        meta={
          <span>
            {props.pack?.thumbnails.length ?? 0} variants · 16:9 · medium
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Regenerate
            </Button>
            <Button
              variant="ghost"
              disabled={!imagePath()}
              onClick={() => {
                const p = imagePath();
                if (p) {
                  void api.revealInFinder(p).catch(() => {
                    /* 토스트는 후속 */
                  });
                }
              }}
              title="현재 선택한 thumbnail 의 폴더를 Finder 에서 열기"
            >
              Open in Finder
            </Button>
            <Button
              variant="primary"
              disabled={!imagePath()}
              onClick={() => props.onOpenExternal(imagePath())}
            >
              Open in Photoshop ↗
            </Button>
          </>
        }
      />
      <div class="stage-status-row">
        <StageCostChip amountUsd={(props.pack?.thumbnails.length ?? 0) * 0.1} />
      </div>
      <div class="thumbnail-review-grid">
        <div class="thumbnail-grid">
          <For each={props.pack?.thumbnails ?? []}>
            {(variant, i) => (
              <ThumbnailCard
                variant={variant}
                manifestPath={props.manifestPath}
                selected={selectedIdx() === i()}
                onSelect={() => setSelectedIdx(i())}
              />
            )}
          </For>
        </div>
        <div>
          <TextCandidatePanel
            mainText={props.pack?.main_text ?? []}
            subLabel={props.pack?.sub_label ?? []}
            selectedMain={mainText()}
            selectedSub={subText()}
            onMain={setMainText}
            onSub={setSubText}
          />
          <div class="quick-combo">
            <label class="field-label">
              메인 문구 <span class="hint">직접 수정해서 조합에 반영</span>
            </label>
            <Input value={mainText()} onInput={setMainText} />
            <label class="field-label">
              보조 라벨 <span class="hint">작은 강조 문구</span>
            </label>
            <Input value={subText()} onInput={setSubText} />
          </div>
          <div class="quick-combo">
            <div class="mono muted">Quick combo</div>
            <pre>{combo()}</pre>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigator.clipboard?.writeText(combo())}
            >
              Copy combo
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
