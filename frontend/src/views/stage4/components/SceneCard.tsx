import { Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import type { StoryboardScene } from "../lib/parseStoryboard";
import { buildChatGptImagePrompt } from "../lib/promptPack";

interface Props {
  scene: StoryboardScene;
  globalStyle?: string;
  aspectRatio?: string;
}

export function SceneCard(props: Props) {
  // 한국어 설명: 새 description_ko 가 있으면 그걸, 없으면 fallback 으로 visual_hint_ko
  const descriptionKo = () =>
    props.scene.description_ko?.trim() || props.scene.visual_hint_ko;

  return (
    <article class="storyboard-card">
      <header>
        <span class="mono">#{props.scene.scene_idx}</span>
        <span class="display">{props.scene.label}</span>
        <span class="mono muted">{props.scene.duration_s}s</span>
      </header>
      <div class="storyboard-prompt ko">{descriptionKo()}</div>
      <Show
        when={
          props.scene.description_ko &&
          props.scene.visual_hint_ko &&
          props.scene.description_ko !== props.scene.visual_hint_ko
        }
      >
        <div
          class="mono muted"
          style={{ "font-size": "10px", "margin-top": "-4px" }}
        >
          힌트: {props.scene.visual_hint_ko}
        </div>
      </Show>
      <div class="storyboard-prompt en">{props.scene.image_prompt}</div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() =>
          navigator.clipboard?.writeText(
            buildChatGptImagePrompt(
              {
                global_style: props.globalStyle ?? "",
                aspect_ratio: props.aspectRatio ?? "9:16",
              },
              props.scene,
            ),
          )
        }
      >
        Copy GPT prompt
      </Button>
    </article>
  );
}
