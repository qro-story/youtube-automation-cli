import { For } from "solid-js";

interface Props {
  mainText: string[];
  subLabel: string[];
  selectedMain: string;
  selectedSub: string;
  onMain: (value: string) => void;
  onSub: (value: string) => void;
}

export function TextCandidatePanel(props: Props) {
  return (
    <aside class="text-candidate-panel">
      <div class="candidate-section">
        <div class="mono muted">Main text</div>
        <For each={props.mainText}>
          {(text) => (
            <button
              class={props.selectedMain === text ? "selected" : ""}
              onClick={() => props.onMain(text)}
            >
              {text}
            </button>
          )}
        </For>
      </div>
      <div class="candidate-section">
        <div class="mono muted">Sub label</div>
        <For each={props.subLabel}>
          {(text) => (
            <button
              class={props.selectedSub === text ? "selected" : ""}
              onClick={() => props.onSub(text)}
            >
              {text}
            </button>
          )}
        </For>
      </div>
    </aside>
  );
}
