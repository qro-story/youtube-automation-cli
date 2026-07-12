import { createEffect, createMemo, createSignal, Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Radio } from "@/components/atoms/Radio";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { StageCostChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  briefs: RecentStageAsset[];
  scripts: RecentStageAsset[];
  initialBrief?: RecentStageAsset;
  initialScript?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (
    brief: RecentStageAsset,
    script: RecentStageAsset,
    args: string[],
  ) => void;
}

export function NewRunSheet(props: Props) {
  const [brief, setBrief] = createSignal<RecentStageAsset | null>(
    props.initialBrief ?? null,
  );
  const [script, setScript] = createSignal<RecentStageAsset | null>(
    props.initialScript ?? null,
  );
  const [variants, setVariants] = createSignal("3");
  const [quality, setQuality] = createSignal("medium");
  const [cacheMode, setCacheMode] = createSignal("use");
  const mismatch = createMemo(
    () =>
      brief()?.brief_id &&
      script()?.brief_id &&
      brief()?.brief_id !== script()?.brief_id,
  );

  createEffect(() => {
    if (!brief() && props.briefs.length > 0)
      setBrief(props.initialBrief ?? props.briefs[0]);
    if (!script() && props.scripts.length > 0) {
      const match = props.scripts.find((s) => s.brief_id === brief()?.brief_id);
      setScript(props.initialScript ?? match ?? props.scripts[0]);
    }
  });

  function run() {
    const b = brief();
    const s = script();
    if (!b || !s) return;
    const args = [
      b.file_path,
      s.file_path,
      "--variants",
      variants(),
      "--quality",
      quality(),
    ];
    if (cacheMode() === "all") args.push("--no-cache");
    if (cacheMode() === "images") args.push("--regenerate-images");
    props.onRun(b, s, args);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 썸네일 생성"
      crumb="Stage 7 · 썸네일"
      primaryLabel="실행"
      primaryDisabled={!brief() || !script() || props.disabled}
      onPrimary={run}
      footer={
        <StageCostChip amountUsd={Number(variants()) * 0.1} variant="footer" />
      }
    >
      <SourcePicker
        label="Brief"
        stageType="brief"
        sources={props.briefs}
        selectedId={brief()?.id ?? null}
        onSelect={setBrief}
      />
      <SourcePicker
        label="Script"
        stageType="script"
        sources={props.scripts}
        selectedId={script()?.id ?? null}
        onSelect={setScript}
      />
      <Show when={mismatch()}>
        <div class="stage-warning">
          brief_id mismatch. Continue only for intentional remix.
        </div>
      </Show>
      <div class="stage-option-note">
        <div class="display">썸네일 패키지 생성</div>
        <div class="secondary">
          brief의 영상 각도와 script의 본문을 함께 사용해 문구 후보와 16:9
          이미지 후보를 만듭니다.
        </div>
      </div>
      <div class="stage-form-grid">
        <div>
          <label class="field-label">
            후보 개수 <span class="hint">1~8장 생성 가능</span>
          </label>
          <Input value={variants()} onInput={setVariants} />
        </div>
        <div>
          <label class="field-label">
            이미지 품질 <span class="hint">비용과 선명도 조정</span>
          </label>
          <div class="stage-radio-row">
            {["low", "medium", "high", "auto"].map((q) => (
              <Radio checked={quality() === q} onSelect={() => setQuality(q)}>
                {q}
              </Radio>
            ))}
          </div>
        </div>
      </div>
      <div>
        <label class="field-label">
          재생성 범위 <span class="hint">문구와 이미지 캐시 처리</span>
        </label>
        <div class="stage-radio-row">
          <Radio
            checked={cacheMode() === "use"}
            onSelect={() => setCacheMode("use")}
          >
            캐시 사용
          </Radio>
          <Radio
            checked={cacheMode() === "images"}
            onSelect={() => setCacheMode("images")}
          >
            이미지만 새로
          </Radio>
          <Radio
            checked={cacheMode() === "all"}
            onSelect={() => setCacheMode("all")}
          >
            문구와 이미지 모두 새로
          </Radio>
        </div>
      </div>
      <Button
        variant="ghost"
        disabled={!brief() || !script() || props.disabled}
        onClick={run}
      >
        썸네일 생성
      </Button>
    </Sheet>
  );
}
