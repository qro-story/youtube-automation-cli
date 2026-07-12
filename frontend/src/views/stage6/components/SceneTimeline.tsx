import { For } from "solid-js";

interface Props {
  scenes: { label: string; duration_s: number }[];
}

export function SceneTimeline(props: Props) {
  const total = () =>
    props.scenes.reduce((sum, scene) => sum + scene.duration_s, 0) || 1;
  return (
    <div class="scene-timeline">
      <For each={props.scenes}>
        {(scene) => (
          <div style={{ flex: scene.duration_s / total() }}>
            <span class="mono">{scene.duration_s}s</span>
            <span>{scene.label}</span>
          </div>
        )}
      </For>
    </div>
  );
}
