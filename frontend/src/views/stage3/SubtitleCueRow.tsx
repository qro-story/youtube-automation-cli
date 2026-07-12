import { createSignal } from "solid-js";

import type { Cue } from "./lib/parseAudioMeta";

interface Props {
  cue: Cue;
  rowIndex?: number; // zero-based; AudioReview 의 For index. 미지정 시 cue.index - 1.
  onSeek: (startS: number) => void;
  onCueEdit: (index: number, text: string) => void;
}

function formatMmSs(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  const min = Math.floor(safe / 60);
  const sec = Math.floor(safe % 60);
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function SubtitleCueRow(props: Props) {
  const [draft, setDraft] = createSignal(props.cue.text);

  const idx = () =>
    props.rowIndex !== undefined ? props.rowIndex : props.cue.index - 1;

  function handleBlur() {
    if (draft() === props.cue.text) return;
    props.onCueEdit(idx(), draft());
  }

  function handleAutoResize(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  return (
    <div class="subtitle-cue-row">
      <button
        type="button"
        class="subtitle-cue-timestamp mono tabnum"
        onClick={() => props.onSeek(props.cue.start_s)}
      >
        {formatMmSs(props.cue.start_s)} - {formatMmSs(props.cue.end_s)}
      </button>
      <textarea
        class="subtitle-cue-text"
        aria-label={`cue ${props.cue.index} text`}
        rows={1}
        value={draft()}
        onInput={(e) => {
          setDraft(e.currentTarget.value);
          handleAutoResize(e.currentTarget);
        }}
        onBlur={handleBlur}
      />
    </div>
  );
}
