import { createEffect, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { TimeEstimateChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  scripts: RecentStageAsset[];
  initialScript?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (script: RecentStageAsset, args: string[]) => void;
  /** 재실행 시 새 storyboard 파일명 suffix (예: "v2"). undefined 이면 storyboard.json. */
  nextVersionSuffix?: string;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialScript ?? null,
  );
  const [skipCache, setSkipCache] = createSignal(false);
  const [instructions, setInstructions] = createSignal("");

  createEffect(() => {
    if (!selected() && props.scripts.length > 0)
      setSelected(props.initialScript ?? props.scripts[0]);
  });

  function run() {
    const script = selected();
    if (!script) return;
    const args = [script.file_path];
    if (skipCache()) args.push("--no-cache");
    const instr = instructions().trim();
    if (instr) {
      args.push("--regenerate-instructions", instr);
    }
    if (props.nextVersionSuffix) {
      args.push("--storyboard-version-suffix", props.nextVersionSuffix);
    }
    props.onRun(script, args);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 스토리보드 생성"
      crumb="Stage 4 · 이미지 프롬프트"
      primaryLabel="실행"
      primaryDisabled={!selected() || props.disabled}
      onPrimary={run}
      footer={<TimeEstimateChip seconds={30} label="1 Claude call" />}
    >
      <SourcePicker
        label="Script"
        stageType="script"
        sources={props.scripts}
        selectedId={selected()?.id ?? null}
        onSelect={setSelected}
      />
      <div class="stage-option-note">
        <div class="display">스토리보드 생성</div>
        <div class="secondary">
          대본의 씬 구조를 유지하면서 각 장면의 한국어 시각 힌트와 영어 이미지
          프롬프트를 생성합니다.
        </div>
      </div>
      <label
        class={`checkbox ${skipCache() ? "on" : ""}`}
        onClick={() => setSkipCache((v) => !v)}
      >
        <span class="box" /> 캐시 무시{" "}
        <span class="muted">프롬프트를 새로 생성</span>
      </label>
      <div>
        <label class="field-label">
          Custom instructions <span class="hint">자연어로 방향 지시 (선택)</span>
        </label>
        <textarea
          value={instructions()}
          onInput={(e) => setInstructions(e.currentTarget.value)}
          rows={4}
          placeholder="예: scene 3 을 더 어둡게 / palette 를 따뜻한 톤으로 / global_style 에 'film grain' 추가"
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
          비우면 현재 옵션만으로 새 storyboard 생성. 적으면 prompt 끝에 우선
          지시로 주입되어 Claude 가 그 방향으로 다시 만든다. instructions 가
          있으면 캐시는 자동으로 무시된다.
        </div>
      </div>
      <Button
        variant="ghost"
        disabled={!selected() || props.disabled}
        onClick={run}
      >
        스토리보드 생성
      </Button>
    </Sheet>
  );
}
