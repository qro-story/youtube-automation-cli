import { For, Show } from "solid-js";

import type { RecentStageAsset } from "@/api/types";
import { assetLabel } from "./stageUtils";

interface Props {
  label: string;
  stageType:
    | "brief"
    | "script"
    | "storyboard"
    | "image_pack"
    | "audio_pack"
    | "final"
    | "thumbnail_pack";
  sources: RecentStageAsset[];
  selectedId: number | null;
  onSelect: (asset: RecentStageAsset | null) => void;
  helper?: string;
}

const SOURCE_HINT: Record<Props["stageType"], string> = {
  brief: "분석 결과 brief",
  script: "검수한 대본",
  storyboard: "이미지 프롬프트 묶음",
  image_pack: "장면 이미지 묶음",
  audio_pack: "음성·자막 묶음",
  final: "렌더링된 영상",
  thumbnail_pack: "썸네일 묶음",
};

export function SourcePicker(props: Props) {
  const selected = () =>
    props.sources.find((s) => s.id === props.selectedId) ?? null;
  return (
    <div class="source-picker">
      <label class="field-label">
        {props.label}
        <span class="hint">{SOURCE_HINT[props.stageType]}</span>
      </label>
      <select
        class="select source-picker-select"
        value={String(props.selectedId ?? "")}
        onChange={(e) => {
          const id = Number(e.currentTarget.value);
          props.onSelect(props.sources.find((s) => s.id === id) ?? null);
        }}
      >
        <option value="">Select recent source</option>
        <For each={props.sources}>
          {(source) => (
            <option value={String(source.id)}>{assetLabel(source)}</option>
          )}
        </For>
      </select>
      <Show when={selected()}>
        {(asset) => (
          <div class="source-picker-meta">
            <span class="mono">{asset().file_path}</span>
          </div>
        )}
      </Show>
      <Show when={props.helper}>
        <div class="field-help">{props.helper}</div>
      </Show>
    </div>
  );
}
