import { createEffect, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Radio } from "@/components/atoms/Radio";
import { Select } from "@/components/atoms/Select";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { StageCostChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  scripts: RecentStageAsset[];
  initialScript?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (script: RecentStageAsset, args: string[]) => void;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialScript ?? null,
  );
  const [voice, setVoice] = createSignal("nova");
  const [model, setModel] = createSignal("tts-1");
  const [speed, setSpeed] = createSignal("1.0");
  const [language, setLanguage] = createSignal("ko");
  const [cacheMode, setCacheMode] = createSignal("use");
  const cachePolicies = [
    {
      value: "use",
      label: "캐시 사용",
      detail: "기존 음성·자막 정렬 결과를 재사용",
    },
    {
      value: "all",
      label: "전부 새로",
      detail: "음성 합성과 자막 정렬을 모두 다시 실행",
    },
    {
      value: "tts",
      label: "음성만 새로",
      detail: "MP3는 다시 만들고 alignment는 재사용",
    },
    {
      value: "align",
      label: "자막만 새로",
      detail: "음성은 유지하고 SRT alignment만 다시 계산",
    },
  ] as const;

  createEffect(() => {
    if (!selected() && props.scripts.length > 0)
      setSelected(props.initialScript ?? props.scripts[0]);
  });

  function run() {
    const script = selected();
    if (!script) return;
    const args = [
      script.file_path,
      "--voice",
      voice(),
      "--model",
      model(),
      "--speed",
      speed(),
      "--language",
      language(),
    ];
    if (cacheMode() === "all") args.push("--no-cache");
    if (cacheMode() === "tts") args.push("--no-tts-cache");
    if (cacheMode() === "align") args.push("--no-align-cache");
    props.onRun(script, args);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 음성 합성"
      crumb="Stage 3 · 음성·자막"
      primaryLabel="실행"
      primaryDisabled={!selected() || props.disabled}
      onPrimary={run}
      footer={
        <StageCostChip
          amountUsd={0.07}
          variant="footer"
          breakdown={[
            { label: "TTS", amountUsd: 0.018 },
            { label: "Whisper", amountUsd: 0.048 },
          ]}
        />
      }
    >
      <SourcePicker
        label="Script"
        stageType="script"
        sources={props.scripts}
        selectedId={selected()?.id ?? null}
        onSelect={setSelected}
      />
      <div class="stage-form-grid">
        <div>
          <label class="field-label">
            목소리 <span class="hint">나레이션 톤 선택</span>
          </label>
          <Select
            value={voice()}
            onChange={setVoice}
            options={["nova", "alloy", "echo", "fable", "onyx", "shimmer"].map(
              (v) => ({ value: v, label: v }),
            )}
          />
        </div>
        <div>
          <label class="field-label">
            발화 속도 <span class="hint">1.0이 기본 속도</span>
          </label>
          <Input value={speed()} onInput={setSpeed} />
        </div>
      </div>
      <div>
        <label class="field-label">
          자막 언어 <span class="hint">Whisper alignment 힌트</span>
        </label>
        <Input value={language()} onInput={setLanguage} />
      </div>
      <div>
        <label class="field-label">
          음성 모델 <span class="hint">속도와 품질 균형</span>
        </label>
        <div class="stage-radio-row">
          <Radio
            checked={model() === "tts-1"}
            onSelect={() => setModel("tts-1")}
          >
            tts-1
          </Radio>
          <Radio
            checked={model() === "tts-1-hd"}
            onSelect={() => setModel("tts-1-hd")}
          >
            tts-1-hd
          </Radio>
        </div>
      </div>
      <div>
        <label class="field-label">
          캐시 정책 <span class="hint">재생성 범위 선택</span>
        </label>
        <div class="cache-policy-grid">
          {cachePolicies.map((policy) => (
            <button
              type="button"
              class={`cache-policy-tile ${cacheMode() === policy.value ? "selected" : ""}`}
              aria-pressed={cacheMode() === policy.value}
              onClick={() => setCacheMode(policy.value)}
            >
              <span class="cache-policy-dot" />
              <span>
                <span class="display">{policy.label}</span>
                <span class="secondary">{policy.detail}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <Button
        variant="ghost"
        disabled={!selected() || props.disabled}
        onClick={run}
      >
        선택한 대본으로 음성 합성
      </Button>
    </Sheet>
  );
}
