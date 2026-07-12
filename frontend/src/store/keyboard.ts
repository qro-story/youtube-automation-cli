import { onCleanup, onMount } from "solid-js";

type Handler = (e: KeyboardEvent) => void;

interface Binding {
  key: string; // 'k' / 'Enter' / 'ArrowDown' ...
  ctrl?: boolean; // ⌃
  meta?: boolean; // ⌘
  shift?: boolean;
  handler: Handler;
}

export function bindKeys(bindings: Binding[]) {
  function onKey(e: KeyboardEvent) {
    // input 안에서는 단축키 발동 X (예외: ⌘K).
    const tag = (e.target as HTMLElement | null)?.tagName;
    const inField = tag === "INPUT" || tag === "TEXTAREA";

    for (const b of bindings) {
      if (b.key !== e.key) continue;
      if (!!b.meta !== e.metaKey) continue;
      if (!!b.ctrl !== e.ctrlKey) continue;
      if (!!b.shift !== e.shiftKey) continue;
      // ⌘ 가 붙어 있으면 input 안에서도 발동.
      if (inField && !b.meta && !b.ctrl) continue;
      b.handler(e);
    }
  }

  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));
}
