import { Show, createSignal } from "solid-js";

interface Props {
  value: string;
  onSave: (next: string) => void;
  multiline?: boolean;
  placeholder?: string;
}

/**
 * 인라인 read/edit 토글. read 모드에서는 평문 + dotted-underline (CSS hint).
 * 클릭 → input/textarea 로 전환. blur 또는 ⌘↵ 로 onSave (변경 시에만).
 * Esc 로 취소.
 *
 * 의도적으로 SolidJS 의 controlled 패턴을 쓰지 않음 — 부모는 onSave 후
 * value prop 을 갱신해야 한다 (낙관적 업데이트는 부모 책임).
 */
export function EditableText(props: Props) {
  const [editing, setEditing] = createSignal(false);
  const [draft, setDraft] = createSignal(props.value);

  function enter() {
    setDraft(props.value);
    setEditing(true);
  }
  function cancel() {
    setDraft(props.value);
    setEditing(false);
  }
  function commit() {
    setEditing(false);
    if (draft() !== props.value) props.onSave(draft());
  }

  return (
    <Show
      when={editing()}
      fallback={
        <span
          role="button"
          tabindex={0}
          onClick={enter}
          onKeyDown={(e) => { if (e.key === "Enter") enter(); }}
          style={{
            "border-bottom": "1px dotted var(--accent-amber-dim, #ddd)",
            cursor: "text",
          }}
        >
          {props.value || (
            <span style={{ color: "var(--text-muted)" }}>
              {props.placeholder ?? "(empty)"}
            </span>
          )}
        </span>
      }
    >
      <Show
        when={props.multiline}
        fallback={
          <input
            type="text"
            value={draft()}
            autofocus
            onInput={(e) => setDraft(e.currentTarget.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); cancel(); }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault(); commit();
              }
            }}
            style={{ width: "100%" }}
          />
        }
      >
        <textarea
          value={draft()}
          autofocus
          rows={Math.min(8, Math.max(2, draft().split("\n").length))}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); cancel(); }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault(); commit();
            }
          }}
          style={{ width: "100%" }}
        />
      </Show>
    </Show>
  );
}
