import { Show, createMemo, createSignal } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Input } from "@/components/atoms/Input";
import { Radio } from "@/components/atoms/Radio";
import { Checkbox } from "@/components/atoms/Checkbox";
import type { StageOutput } from "@/api/types";
import { useApp } from "@/router";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Stage 0 에서 Send selected → 일 때 prefill 되는 source. */
  preselectedStage0Output?: StageOutput;
  preselectedRanks?: number[];
  /** Stage 1 의 stage_run 이 진행될 run_id (= project 의 runs[0]). */
  runId: number;
  /** 이미 brief 가 있으면 default 가 "reuse" (Pass 2 만 재실행). 없으면 "fresh". */
  defaultPass1Mode?: "fresh" | "reuse";
  /** 재실행 시 새 brief 의 파일명 suffix (예: "v2"). 첫 spawn 이면 undefined → brief.json. */
  nextVersionSuffix?: string;
  /** 현재 active brief 의 target_length_seconds (있으면 input 의 default 로 prefill). */
  defaultTargetLengthS?: number;
  onStarted?: (stageRunId: number) => void | Promise<void>;
}

export function NewRunSheet(props: Props) {
  const { runs } = useApp();
  const [pass1Mode, setPass1Mode] = createSignal<"fresh" | "reuse">(
    props.defaultPass1Mode ?? "fresh",
  );
  const [withComments, setWithComments] = createSignal(false);
  const [topN, setTopN] = createSignal(props.preselectedRanks?.length ?? 5);
  const [targetLengthS, setTargetLengthS] = createSignal(
    props.defaultTargetLengthS ? String(props.defaultTargetLengthS) : "180",
  );
  const [instructions, setInstructions] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const sourceLabel = createMemo(() => {
    const so = props.preselectedStage0Output;
    if (so) {
      try {
        const parsed = JSON.parse(so.original_data_json);
        return `${parsed.query} (${parsed.candidates?.length ?? 0} candidates)`;
      } catch {
        return so.file_path ?? `output #${so.id}`;
      }
    }
    return "(none — Stage 0 에서 Send selected 후 자동 채움)";
  });

  async function submit() {
    if (props.preselectedStage0Output == null) {
      setError(
        "source 가 없음 — Stage 0 에서 보내거나 Last 5 dropdown 으로 선택",
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const sourcePath = props.preselectedStage0Output.file_path ?? "";
      if (!sourcePath)
        throw new Error("stage 0 output 의 file_path 가 비어 있음");

      const args: string[] = [sourcePath, "--top", String(topN())];
      if (pass1Mode() === "reuse") args.push("--skip-pass1");
      if (withComments()) args.push("--with-comments");
      if (targetLengthS().trim())
        args.push("--target-length-s", targetLengthS().trim());
      const instr = instructions().trim();
      if (instr) args.push("--regenerate-instructions", instr);
      if (props.nextVersionSuffix) {
        args.push("--brief-version-suffix", props.nextVersionSuffix);
      }

      const stageRunId = await runs.spawnStageRun({
        run_id: props.runId,
        stage: "benchmarker",
        args,
      });
      await props.onStarted?.(stageRunId);
      props.onOpenChange(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 분석 실행"
      crumb="Stage 1 · 벤치마크 분석"
      primaryLabel={submitting() ? "Starting…" : "Run"}
      primaryDisabled={submitting() || !props.preselectedStage0Output}
      onPrimary={submit}
      footer={
        <>
          <Show when={error()}>
            <span class="error-c">{error()}</span>
          </Show>
          <Show when={!error()}>
            <span>Estimated: 2 Claude calls · ~$0.08 · 1~2 min</span>
          </Show>
        </>
      }
    >
      <div>
        <FieldLabel hint="Stage 0 후보 결과">
          Source — Stage 0 result
        </FieldLabel>
        <div
          class="select"
          style={{
            width: "100%",
            "justify-content": "space-between",
            display: "flex",
          }}
        >
          <span class="mono" style={{ "font-size": "12px" }}>
            {sourceLabel()}
          </span>
        </div>
        <div class="field-help">
          최근 Stage 0 결과를 기반으로 자막 digest, evidence chunks, patterns, brief를 만듭니다.
        </div>
      </div>

      <div>
        <FieldLabel hint="분석할 상위 후보 수">Subset</FieldLabel>
        <div style={{ display: "flex", "align-items": "center", gap: "14px" }}>
          <span style={{ "font-size": "13px", color: "var(--text-primary)" }}>
            Top <span class="mono amber">{topN()}</span> candidates
          </span>
        </div>
        <div
          style={{
            display: "flex",
            "align-items": "center",
            gap: "8px",
            "margin-top": "10px",
          }}
        >
          <span class="mono muted" style={{ "font-size": "10px" }}>
            1
          </span>
          <input
            type="range"
            min="1"
            max="30"
            value={topN()}
            onInput={(e) => setTopN(parseInt(e.currentTarget.value))}
            style={{ flex: 1 }}
          />
          <span class="mono muted" style={{ "font-size": "10px" }}>
            30
          </span>
        </div>
        <Show when={props.preselectedRanks?.length}>
          <div class="field-help">
            또는 Stage 0 에서 선택한 {props.preselectedRanks!.length}개 그대로
            사용 ✓
          </div>
        </Show>
      </div>

      <div>
        <FieldLabel hint="패턴 분석 재사용 여부">Pass 1</FieldLabel>
        <div
          style={{
            display: "flex",
            "flex-direction": "column",
            gap: "8px",
            "margin-top": "4px",
          }}
        >
          <Radio
            checked={pass1Mode() === "fresh"}
            onSelect={() => setPass1Mode("fresh")}
          >
            Run fresh evidence + Pass 1
            <span class="mono muted" style={{ "font-size": "11px" }}>
              {" "}transcript digest rebuild
            </span>
          </Radio>
          <Radio
            checked={pass1Mode() === "reuse"}
            onSelect={() => setPass1Mode("reuse")}
          >
            Reuse existing{" "}
            <span class="mono muted" style={{ "font-size": "11px" }}>
              patterns.json / evidence unchanged
            </span>
          </Radio>
        </div>
      </div>

      <div>
        <FieldLabel hint="댓글 반응까지 분석">Comments</FieldLabel>
        <Checkbox checked={withComments()} onChange={setWithComments}>
          Include top comments{" "}
          <span class="mono muted" style={{ "font-size": "11px" }}>
            (max 15 per video)
          </span>
        </Checkbox>
        <div class="field-help">Adds ~30 quota units</div>
      </div>

      <div>
        <FieldLabel hint="완성 대본 목표 길이">목표 분량</FieldLabel>
        <Input
          value={targetLengthS()}
          onInput={setTargetLengthS}
          ariaLabel="target length seconds"
        />
        <div class="field-help">
          초 단위입니다. 기본 180초입니다. 예: 180은 약 3분, 240은 약 4분 brief를 생성합니다.
        </div>
      </div>

      <div>
        <FieldLabel hint="자연어로 방향 지시 (선택)">
          Custom instructions
        </FieldLabel>
        <textarea
          value={instructions()}
          onInput={(e) => setInstructions(e.currentTarget.value)}
          rows={4}
          placeholder="예: hook 좀 더 도발적으로 / structure 에 reaction 씬 추가 / tone 캐주얼하게"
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
          비워두면 위 옵션만으로 brief 생성. 적으면 prompt 끝에 우선 지시로
          주입되어 LLM 이 그 방향으로 brief 를 만든다 (fresh / 재사용 모드 모두 적용).
        </div>
      </div>
    </Sheet>
  );
}
