import { For } from "solid-js";

import { Button } from "@/components/atoms/Button";

interface Props {
  lines: string[];
}

export function RecentLogTail(props: Props) {
  const text = () => props.lines.join("\n");
  return (
    <div class="log-tail">
      <div class="log-tail-header">
        <span class="mono muted">Recent log</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigator.clipboard?.writeText(text())}
        >
          Copy
        </Button>
      </div>
      <For each={props.lines}>{(line) => <div class="mono">{line}</div>}</For>
    </div>
  );
}
