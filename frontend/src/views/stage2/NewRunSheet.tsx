import { createEffect, createSignal, Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Kbd } from "@/components/atoms/Kbd";
import { Radio } from "@/components/atoms/Radio";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { TimeEstimateChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  briefs: RecentStageAsset[];
  initialBrief?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (brief: RecentStageAsset, args: string[]) => void;
  /** 재실행 시 새 script 파일명 suffix (예: "v2"). undefined 이면 script.md. */
  nextVersionSuffix?: string;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialBrief ?? null,
  );
  const [strategy, setStrategy] = createSignal("oneshot");
  const [targetMinutes, setTargetMinutes] = createSignal("8");
  const [skipCache, setSkipCache] = createSignal(false);
  const [instructions, setInstructions] = createSignal("");

  createEffect(() => {
    if (!selected() && props.briefs.length > 0)
      setSelected(props.initialBrief ?? props.briefs[0]);
    const seconds = briefTargetSeconds(selected());
    if (seconds > 0) setTargetMinutes(String(Math.round(seconds / 60)));
  });

  function run() {
    const brief = selected();
    if (!brief) return;
    const args = [brief.file_path, "--strategy", strategy()];
    const target = normalizedTargetSeconds();
    if (target > 0) args.push("--target-length-s", String(target));
    if (skipCache()) args.push("--no-cache");
    const instr = instructions().trim();
    if (instr) {
      args.push("--regenerate-instructions", instr);
    }
    if (props.nextVersionSuffix) {
      args.push("--script-version-suffix", props.nextVersionSuffix);
    }
    props.onRun(brief, args);
  }

  function briefTargetSeconds(asset: RecentStageAsset | null): number {
    if (!asset?.meta_json) return 0;
    try {
      const data = JSON.parse(asset.meta_json);
      return Number(data.video_proposal?.target_length_seconds ?? 0);
    } catch {
      return 0;
    }
  }

  function normalizedTargetSeconds(): number {
    const minutes = Number(targetMinutes());
    if (!Number.isFinite(minutes) || minutes <= 0) return 0;
    return Math.round(minutes * 60);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 대본 생성"
      crumb="Stage 2 · 대본 작성"
      primaryLabel="실행"
      primaryDisabled={!selected() || props.disabled}
      onPrimary={run}
      footer={<TimeEstimateChip seconds={45} label="Claude oneshot" />}
    >
      <SourcePicker
        label="Brief"
        stageType="brief"
        sources={props.briefs}
        selectedId={selected()?.id ?? null}
        onSelect={setSelected}
        helper="Last 5 briefs from Stage 1. Browse support is kept outside v1."
      />
      <div>
        <label class="field-label">
          생성 방식 <span class="hint">전체 대본을 한 번에 작성</span>
        </label>
        <div class="stage-radio-row">
          <Radio
            checked={strategy() === "oneshot"}
            onSelect={() => setStrategy("oneshot")}
          >
            oneshot
          </Radio>
          <Radio checked={false} disabled>
            per_scene <span class="muted">(coming soon)</span>
          </Radio>
          <Radio checked={false} disabled>
            hybrid <span class="muted">(coming soon)</span>
          </Radio>
        </div>
      </div>
      <div>
        <label class="field-label">
          목표 분량 (분) <span class="hint">예: 8 = 약 8분 영상</span>
        </label>
        <div class="input-with-unit">
          <Input
            value={targetMinutes()}
            onInput={setTargetMinutes}
            placeholder="8"
            ariaLabel="target duration in minutes"
          />
          <span class="input-unit">분</span>
        </div>
        <div class="field-help">
          입력 단위는 분입니다. 실행할 때 초 단위로 변환하고, 씬별 duration도
          같은 비율로 맞춥니다.
        </div>
      </div>
      <label
        class={`checkbox ${skipCache() ? "on" : ""}`}
        onClick={() => setSkipCache((v) => !v)}
      >
        <span class="box" />
        캐시 무시 <span class="muted">새 대본을 다시 생성</span>
      </label>
      <div>
        <label class="field-label">
          Custom instructions <span class="hint">자연어로 방향 지시 (선택)</span>
        </label>
        <textarea
          value={instructions()}
          onInput={(e) => setInstructions(e.currentTarget.value)}
          rows={4}
          placeholder="예: hook 좀 더 도발적으로 / 톤 캐주얼하게 / scene 3 을 더 짧게"
          aria-label="custom instructions"
          style={{
            width: "100%",
            "font-size": "13px",
            "line-height": "1.5",
            padding: "10px",
            "border-radius": "4px",
            border: "1px solid var(--border-hairline)",
            background: "var(--bg-base)",
            color: "var(--text-primary)",
            resize: "vertical",
          }}
        />
        <div class="field-help">
          비우면 현재 옵션만으로 새 script 생성. 적으면 prompt 끝에 우선 지시로
          주입되어 LLM 이 그 방향으로 다시 만든다.
        </div>
      </div>
      <Show when={props.disabled}>
        <div class="stage-warning">
          No run id is available yet. Open a project created by Stage 0 first.
        </div>
      </Show>
      <Button
        variant="ghost"
        size="sm"
        onClick={run}
        disabled={!selected() || props.disabled}
      >
        선택한 brief로 대본 생성 <Kbd>⌘↵</Kbd>
      </Button>
    </Sheet>
  );
}
