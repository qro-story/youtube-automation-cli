import { For, Show, createSignal } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { StageHeader } from "@/views/common/StageHeader";
import { CacheBadge } from "@/views/common/StagePrimitives";
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
import type { StoryboardDoc } from "./lib/parseStoryboard";
import {
  buildChatGptImagePrompt,
  buildChatGptPromptPack,
} from "./lib/promptPack";
import { GlobalStyleBanner } from "./components/GlobalStyleBanner";
import { SceneCard } from "./components/SceneCard";

interface Props {
  doc: StoryboardDoc | null;
  content: string;
  saving: boolean;
  onContentChange: (next: string) => void;
  onSave: () => void;
  onRegenerate: () => void;
  onSendToStage5: () => void;
  versions: VersionEntry[];
  onSelectVersion: (outputId: number) => void;
}

export function StoryboardReview(props: Props) {
  const [editing, setEditing] = createSignal(false);
  const [selectedSceneIdx, setSelectedSceneIdx] = createSignal(1);
  const [copyState, setCopyState] = createSignal<
    "idle" | "scene" | "all" | "error"
  >("idle");
  const scenes = () => props.doc?.scenes ?? [];
  const selectedScene = () =>
    scenes().find((scene) => scene.scene_idx === selectedSceneIdx()) ??
    scenes()[0] ??
    null;

  async function copyText(text: string, state: "scene" | "all") {
    try {
      await navigator.clipboard?.writeText(text);
      setCopyState(state);
      window.setTimeout(() => setCopyState("idle"), 1600);
    } catch {
      setCopyState("error");
      window.setTimeout(() => setCopyState("idle"), 2200);
    }
  }

  function copySelectedScenePrompt() {
    const doc = props.doc;
    const scene = selectedScene();
    if (!doc || !scene) return;
    void copyText(buildChatGptImagePrompt(doc, scene), "scene");
  }

  function copyAllPrompts() {
    const doc = props.doc;
    if (!doc) return;
    void copyText(buildChatGptPromptPack(doc), "all");
  }

  const copyLabel = () => {
    switch (copyState()) {
      case "scene":
        return "씬 프롬프트 복사됨";
      case "all":
        return "전체 팩 복사됨";
      case "error":
        return "복사 실패";
      default:
        return "ChatGPT 붙여넣기 준비";
    }
  };

  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 4 · Storyboarder"
        title="Storyboard Review"
        meta={
          <span>
            {scenes().length} scenes · {props.doc?.aspect_ratio ?? "9:16"}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ⟲ Regenerate
            </Button>
            <Button variant="ghost" onClick={() => setEditing((v) => !v)}>
              {editing() ? "Preview" : "Edit JSON"}
            </Button>
            <Show when={editing()}>
              <Button
                variant="ghost"
                disabled={props.saving}
                onClick={props.onSave}
              >
                {props.saving ? "저장 중" : "JSON 저장"}
              </Button>
            </Show>
            <Button variant="primary" onClick={props.onSendToStage5}>
              Send to Stage 5
            </Button>
          </>
        }
      />
      <div class="stage-status-row">
        <CacheBadge
          label={props.saving ? "saving storyboard" : "storyboard ready"}
        />
      </div>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "70px minmax(360px, 1fr)",
          gap: "12px",
          flex: 1,
          "min-height": 0,
        }}
      >
        <VersionRail
          versions={props.versions}
          onSelect={props.onSelectVersion}
        />
        <Show
          when={editing()}
          fallback={
            <div>
              <section class="chatgpt-prompt-pack">
                <div>
                  <div class="mono muted">ChatGPT image prompt pack</div>
                  <div class="display">Global style + scene prompt</div>
                  <p>
                    GPT 웹에서는 한 장면씩 생성하는 흐름이 가장 안정적입니다.
                    선택한 씬을 복사하면 global style, aspect ratio, 장면
                    프롬프트가 한 번에 들어갑니다.
                  </p>
                </div>
                <div class="prompt-pack-controls">
                  <select
                    class="prompt-scene-select"
                    value={String(selectedScene()?.scene_idx ?? "")}
                    onInput={(e) =>
                      setSelectedSceneIdx(Number(e.currentTarget.value))
                    }
                    aria-label="scene prompt selector"
                  >
                    <For each={scenes()}>
                      {(scene) => (
                        <option value={scene.scene_idx}>
                          Scene {scene.scene_idx} · {scene.label}
                        </option>
                      )}
                    </For>
                  </select>
                  <div class="prompt-pack-actions">
                    <Button
                      variant="primary"
                      disabled={!selectedScene()}
                      onClick={copySelectedScenePrompt}
                    >
                      선택 씬 복사
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={scenes().length === 0}
                      onClick={copyAllPrompts}
                    >
                      전체 팩 복사
                    </Button>
                  </div>
                  <div
                    class={`prompt-copy-status ${copyState() === "error" ? "error" : copyState() !== "idle" ? "ok" : ""}`}
                  >
                    {copyLabel()}
                  </div>
                </div>
              </section>
              <GlobalStyleBanner text={props.doc?.global_style ?? ""} />
              <div class="storyboard-grid">
                <For each={scenes()}>
                  {(scene) => (
                    <SceneCard
                      scene={scene}
                      globalStyle={props.doc?.global_style}
                      aspectRatio={props.doc?.aspect_ratio}
                    />
                  )}
                </For>
              </div>
            </div>
          }
        >
          <textarea
            class="script-editor storyboard-json-editor"
            value={props.content}
            onInput={(e) => props.onContentChange(e.currentTarget.value)}
            onBlur={props.onSave}
          />
        </Show>
      </div>
    </div>
  );
}
