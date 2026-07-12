import { For, Show, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { StageHeader } from "@/views/common/StageHeader";
import { CacheBadge, StageCostChip } from "@/views/common/StagePrimitives";
import { formatSeconds } from "@/views/common/stageUtils";
import { parseSrt, serializeSrt, type AudioMeta, type Cue } from "./lib/parseAudioMeta";
import { SubtitleCueRow } from "./SubtitleCueRow";

interface Props {
  mode: "generating" | "complete" | "error";
  meta: AudioMeta | null;
  audioSrc: string | null;
  cues: Cue[];
  progress?: {
    percent: number;
    label: string;
    detail?: string;
  };
  subtitleSaveState?: "idle" | "saving" | "saved" | "error";
  onRegenerate: () => void;
  onSendToStage6: () => void;
  onCueEdit?: (index: number, text: string) => void;
  onRawSave?: (cues: Cue[]) => void;
}

// Raw SRT 편집 모드의 parse 결과. ok=true 면 cues, false 면 사용자에게
// 보여줄 한국어 에러 메시지.
type ParseResult =
  | { ok: true; cues: Cue[] }
  | { ok: false; error: string };

function tryParseRawSrt(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "내용이 비어 있습니다" };
  let cues: Cue[];
  try {
    cues = parseSrt(raw);
  } catch (e) {
    return { ok: false, error: `SRT 파싱 실패: ${String(e)}` };
  }
  if (cues.length === 0) {
    return { ok: false, error: "유효한 cue 가 없습니다" };
  }
  for (const c of cues) {
    if (!Number.isFinite(c.start_s) || !Number.isFinite(c.end_s)) {
      return { ok: false, error: `cue ${c.index} 의 타임스탬프 형식이 잘못됨` };
    }
    if (!Number.isInteger(c.index) || c.index < 1) {
      return { ok: false, error: "cue index 는 1 이상의 정수여야 함" };
    }
  }
  return { ok: true, cues };
}

const bars = Array.from({ length: 72 }, (_, i) => 20 + ((i * 37) % 70));

export function AudioReview(props: Props) {
  let audioRef: HTMLAudioElement | undefined;

  function handleSeek(startS: number) {
    if (!audioRef) return;
    audioRef.currentTime = startS;
    void audioRef.play();
  }

  // Raw SRT 편집 모드 상태. 토글 ON 진입 시점에 cues 에서 raw 로
  // 동기 (사용자 입력 중 reset 방지 위해 createEffect 가 아닌 토글
  // 액션에서 명시적 sync).
  const [rawMode, setRawMode] = createSignal(false);
  const [rawDraft, setRawDraft] = createSignal("");
  const [rawError, setRawError] = createSignal<string | null>(null);
  const [copyState, setCopyState] = createSignal<"idle" | "copied" | "error">(
    "idle",
  );

  function toggleRawMode() {
    if (!rawMode()) {
      setRawDraft(serializeSrt(props.cues));
      setRawError(null);
    }
    setRawMode((v) => !v);
  }

  function handleRawSave() {
    const result = tryParseRawSrt(rawDraft());
    if (!result.ok) {
      setRawError(result.error);
      return;
    }
    setRawError(null);
    props.onRawSave?.(result.cues);
  }

  async function copyAllSrt() {
    const text = rawMode() ? rawDraft() : serializeSrt(props.cues);
    try {
      await navigator.clipboard?.writeText(text);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 1600);
    } catch {
      setCopyState("error");
      window.setTimeout(() => setCopyState("idle"), 2200);
    }
  }

  const saveLabel = () => {
    switch (props.subtitleSaveState) {
      case "saving":
        return "저장 중";
      case "saved":
        return "저장됨";
      case "error":
        return "저장 실패";
      default:
        return rawMode() ? "편집 중" : "준비됨";
    }
  };

  const saveTone = () =>
    props.subtitleSaveState === "error"
      ? "error"
      : props.subtitleSaveState === "saved"
        ? "saved"
        : props.subtitleSaveState === "saving"
          ? "saving"
          : "";

  const playedBars = () => {
    if (props.mode === "complete") return bars.length;
    return Math.max(
      1,
      Math.round(((props.progress?.percent ?? 8) / 100) * bars.length),
    );
  };

  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 3 · TTS"
        title="Audio + Subtitle Review"
        meta={
          <span>
            {props.meta?.voice ?? "nova"} · {props.meta?.model ?? "tts-1"} ·{" "}
            {props.mode === "generating"
              ? (props.progress?.label ?? "합성 진행 중")
              : formatSeconds(props.meta?.duration_s ?? 0)}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Re-synthesize
            </Button>
            <Show when={props.mode === "complete" && props.cues.length > 0}>
              <Button variant="ghost" onClick={toggleRawMode}>
                {rawMode() ? "Preview" : "Edit SRT"}
              </Button>
              <Show when={rawMode()}>
                <Button
                  variant="ghost"
                  disabled={props.subtitleSaveState === "saving"}
                  onClick={handleRawSave}
                >
                  {props.subtitleSaveState === "saving" ? "저장 중" : "SRT 저장"}
                </Button>
              </Show>
            </Show>
            <Button
              variant="primary"
              disabled={props.mode !== "complete"}
              onClick={props.onSendToStage6}
            >
              Send to Stage 6
            </Button>
          </>
        }
      />
      <div
        class={`waveform-panel ${props.mode === "generating" ? "scanline" : ""}`}
      >
        <audio
          ref={audioRef}
          class="audio-player"
          src={props.audioSrc ?? undefined}
          controls
          preload="metadata"
        />
        <div class="waveform-bars">
          <For each={bars}>
            {(height, i) => (
              <span
                class={i() < playedBars() ? "played" : ""}
                style={{ height: `${height}%` }}
              />
            )}
          </For>
        </div>
        <span class="mono tabnum">
          {props.mode === "generating"
            ? `${Math.round(props.progress?.percent ?? 0)}%`
            : `00:00 / ${formatSeconds(props.meta?.duration_s ?? 0)}`}
        </span>
      </div>
      <div class={`audio-review-grid ${rawMode() ? "srt-focus" : ""}`}>
        <Show when={!rawMode()}>
          <section class="now-playing">
            <CacheBadge
              label={
                props.mode === "generating"
                  ? (props.progress?.label ?? "음성 합성 중")
                  : "audio ready"
              }
            />
            <div class="display">
              {props.mode === "generating"
                ? "Processing narration"
                : "Audio ready"}
            </div>
            <p>
              {props.mode === "generating"
                ? (props.progress?.detail ??
                  "씬별 음성을 합성하고 자막 alignment를 준비하고 있습니다.")
                : `${props.cues.length} subtitle cues loaded. Listen through once before sending it to Stage 6.`}
            </p>
            <div class="stage-progress-meter">
              <div
                style={{
                  width: `${props.mode === "complete" ? 100 : (props.progress?.percent ?? 0)}%`,
                }}
              />
            </div>
            <StageCostChip amountUsd={(props.meta?.cost_cents ?? 0) / 100} />
          </section>
        </Show>
        <section class="subtitle-panel">
          <div class="subtitle-panel-header">
            <div>
              <div class="display">Subtitles</div>
              <div class="secondary">
                {rawMode()
                  ? "전체 SRT를 한 번에 수정하고 저장합니다."
                  : "타임스탬프를 눌러 해당 구간을 재생합니다."}
              </div>
            </div>
            <div class="subtitle-panel-actions">
              <span class={`subtitle-save-pill ${saveTone()}`}>
                {saveLabel()}
              </span>
              <span class="mono muted">{props.cues.length} cues</span>
              <Button
                variant="ghost"
                size="sm"
                disabled={props.cues.length === 0}
                onClick={copyAllSrt}
              >
                {copyState() === "copied"
                  ? "복사됨"
                  : copyState() === "error"
                    ? "복사 실패"
                    : "전체 복사"}
              </Button>
            </div>
          </div>
          <Show
            when={props.cues.length > 0}
            fallback={<div class="mono muted">No subtitle cues loaded.</div>}
          >
            <Show
              when={rawMode()}
              fallback={
                <div class="subtitle-cue-list">
                  <For each={props.cues}>
                    {(cue, i) => (
                      <SubtitleCueRow
                        cue={cue}
                        rowIndex={i()}
                        onSeek={handleSeek}
                        onCueEdit={(idx, text) =>
                          props.onCueEdit?.(idx, text)
                        }
                      />
                    )}
                  </For>
                </div>
              }
            >
              <div class="subtitle-raw-mode">
                <Show when={rawError()}>
                  <div class="error-c" role="alert">
                    {rawError()}
                  </div>
                </Show>
                <div class="subtitle-raw-toolbar">
                  <span class="secondary">
                    저장하면 `subtitles.srt`와 Stage 6로 넘어갈 자막 데이터가 함께 갱신됩니다.
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={props.subtitleSaveState === "saving"}
                    onClick={handleRawSave}
                  >
                    {props.subtitleSaveState === "saving" ? "저장 중" : "변경사항 저장"}
                  </Button>
                </div>
                <textarea
                  class="script-editor subtitle-raw-editor"
                  aria-label="raw srt editor"
                  value={rawDraft()}
                  onInput={(e) => setRawDraft(e.currentTarget.value)}
                />
              </div>
            </Show>
          </Show>
        </section>
      </div>
    </div>
  );
}
