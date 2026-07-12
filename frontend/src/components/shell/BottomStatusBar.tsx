import { Kbd } from "@/components/atoms/Kbd";

interface Hint {
  keys: string[];
  label: string;
}

interface Props {
  freshness?: string; // "10 candidates · live · refreshed 12s ago"
  hints: Hint[];
  class?: string;
}

export function BottomStatusBar(props: Props) {
  return (
    <div class={`bottombar ${props.class ?? ""}`}>
      <div class="freshness">{props.freshness ?? ""}</div>
      <div class="hints">
        {props.hints.map((h) => (
          <span class="hint">
            {h.keys.map((k) => (
              <Kbd>{k}</Kbd>
            ))}
            <span style={{ "margin-left": "4px" }}>{h.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
