import { createEffect, createMemo, createSignal, Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Radio } from "@/components/atoms/Radio";
import { Sheet } from "@/components/shell/Sheet";
import type { DependencyStatus, RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { TimeEstimateChip } from "@/views/common/StagePrimitives";
import {
  audioMetaPath,
  imageManifestPath,
  parentDir,
} from "@/views/common/stageUtils";
import { DependencyCheck } from "./components/DependencyCheck";

interface Props {
  open: boolean;
  imagePacks: RecentStageAsset[];
  audioPacks: RecentStageAsset[];
  initialImagePack?: RecentStageAsset;
  initialAudioPack?: RecentStageAsset;
  dependencies: DependencyStatus | null;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (
    imagePack: RecentStageAsset,
    audioPack: RecentStageAsset,
    args: string[],
  ) => void;
}

export function NewRunSheet(props: Props) {
  const [imagePack, setImagePack] = createSignal<RecentStageAsset | null>(
    props.initialImagePack ?? null,
  );
  const [audioPack, setAudioPack] = createSignal<RecentStageAsset | null>(
    props.initialAudioPack ?? null,
  );
  const [aspect, setAspect] = createSignal("9:16");
  const [quality, setQuality] = createSignal("draft");
  const [fps, setFps] = createSignal("30");
  const [exportStems, setExportStems] = createSignal(false);
  const mismatch = createMemo(
    () =>
      imagePack()?.brief_id &&
      audioPack()?.brief_id &&
      imagePack()?.brief_id !== audioPack()?.brief_id,
  );

  createEffect(() => {
    if (!imagePack() && props.imagePacks.length > 0)
      setImagePack(props.initialImagePack ?? props.imagePacks[0]);
    if (!audioPack() && props.audioPacks.length > 0) {
      const match = props.audioPacks.find(
        (a) => a.brief_id === imagePack()?.brief_id,
      );
      setAudioPack(props.initialAudioPack ?? match ?? props.audioPacks[0]);
    }
    const inherited = imagePackAspect(imagePack());
    if (inherited) setAspect(inherited);
  });

  function imagePackAspect(asset: RecentStageAsset | null): string {
    if (!asset?.meta_json) return "";
    try {
      const data = JSON.parse(asset.meta_json) as { aspect_ratio?: string };
      return String(data.aspect_ratio ?? "");
    } catch {
      return "";
    }
  }

  function run() {
    const image = imagePack();
    const audio = audioPack();
    if (!image || !audio) return;
    const args = [
      parentDir(imageManifestPath(image.file_path)),
      "--stage3-dir",
      parentDir(audioMetaPath(audio.file_path)),
      "--aspect",
      aspect(),
      "--quality",
      quality(),
      "--fps",
      fps(),
    ];
    if (exportStems()) args.push("--export-stems");
    props.onRun(image, audio, args);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 영상 렌더"
      crumb="Stage 6 · 영상 조립"
      primaryLabel="실행"
      primaryDisabled={!imagePack() || !audioPack() || props.disabled}
      onPrimary={run}
      footer={
        <>
          <TimeEstimateChip
            seconds={quality() === "final" ? 3600 : 600}
            label={quality()}
          />
          <DependencyCheck status={props.dependencies} />
        </>
      }
    >
      <div class="stage-option-note">
        <div class="display">영상 조립 입력</div>
        <div class="secondary">
          Stage 5 이미지 묶음과 Stage 3 음성·자막 묶음을 같은 brief 기준으로
          합쳐 Remotion 영상으로 렌더링합니다.
        </div>
      </div>
      <SourcePicker
        label="Image pack"
        stageType="image_pack"
        sources={props.imagePacks}
        selectedId={imagePack()?.id ?? null}
        onSelect={setImagePack}
      />
      <SourcePicker
        label="Audio pack"
        stageType="audio_pack"
        sources={props.audioPacks}
        selectedId={audioPack()?.id ?? null}
        onSelect={setAudioPack}
      />
      <Show when={mismatch()}>
        <div class="stage-warning">
          brief_id mismatch. Continue only for intentional remix.
        </div>
      </Show>
      <div class="stage-form-grid">
        <div>
          <label class="field-label">
            화면 비율 <span class="hint">완성 영상 캔버스</span>
          </label>
          <div class="stage-radio-row">
            <Radio
              checked={aspect() === "9:16"}
              onSelect={() => setAspect("9:16")}
            >
              9:16
            </Radio>
            <Radio
              checked={aspect() === "16:9"}
              onSelect={() => setAspect("16:9")}
            >
              16:9
            </Radio>
          </div>
        </div>
        <div>
          <label class="field-label">
            FPS <span class="hint">초당 프레임</span>
          </label>
          <Input value={fps()} onInput={setFps} />
        </div>
      </div>
      <div>
        <label class="field-label">
          렌더 품질 <span class="hint">draft는 빠른 검수, final은 제출용</span>
        </label>
        <div class="stage-radio-row">
          <Radio
            checked={quality() === "draft"}
            onSelect={() => setQuality("draft")}
          >
            draft · 720p
          </Radio>
          <Radio
            checked={quality() === "final"}
            onSelect={() => setQuality("final")}
          >
            final · 1080p
          </Radio>
        </div>
      </div>
      <label
        class={`checkbox ${exportStems() ? "on" : ""}`}
        onClick={() => setExportStems((v) => !v)}
      >
        <span class="box" />
        외부 편집용 stems 동봉
        <span class="muted">
          (자막 없는 영상 + 음성 + SRT — CapCut 등에서 직접 자막 수정 가능,
          render 시간 약 2배)
        </span>
      </label>
      <Button
        variant="ghost"
        disabled={!imagePack() || !audioPack() || props.disabled}
        onClick={run}
      >
        영상 렌더
      </Button>
    </Sheet>
  );
}
