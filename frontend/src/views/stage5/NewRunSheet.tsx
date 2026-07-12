import { For, Show, createEffect, createSignal } from "solid-js";
import { open } from "@tauri-apps/plugin-dialog";

import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Radio } from "@/components/atoms/Radio";
import { Sheet } from "@/components/shell/Sheet";
import type { RecentStageAsset } from "@/api/types";
import { SourcePicker } from "@/views/common/SourcePicker";
import { StageCostChip } from "@/views/common/StagePrimitives";

interface Props {
  open: boolean;
  storyboards: RecentStageAsset[];
  initialStoryboard?: RecentStageAsset;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (storyboard: RecentStageAsset, args: string[]) => void;
}

export function NewRunSheet(props: Props) {
  const [selected, setSelected] = createSignal<RecentStageAsset | null>(
    props.initialStoryboard ?? null,
  );
  const [aspect, setAspect] = createSignal("9:16");
  const [scenes, setScenes] = createSignal("");
  const [skipCache, setSkipCache] = createSignal(false);
  const [mode, setMode] = createSignal<"generate" | "import">("import");
  const [importPaths, setImportPaths] = createSignal("");
  const [apiDisabledToast, setApiDisabledToast] = createSignal(false);
  let apiToastTimer: number | undefined;

  createEffect(() => {
    if (!selected() && props.storyboards.length > 0)
      setSelected(props.initialStoryboard ?? props.storyboards[0]);
    const inheritedAspect = storyboardAspect(selected());
    if (inheritedAspect) setAspect(inheritedAspect);
  });

  function run() {
    const storyboard = selected();
    if (!storyboard) return;
    const args = [storyboard.file_path, "--aspect", aspect()];
    if (mode() === "generate") args.push("--quality", quality());
    if (scenes().trim()) args.push("--scenes", scenes().trim());
    if (mode() === "generate" && skipCache()) args.push("--no-cache");
    if (mode() === "import") {
      for (const path of importImageLines()) {
        args.push("--import-image", path);
      }
    }
    props.onRun(storyboard, args);
  }

  function showApiDisabledToast() {
    setApiDisabledToast(true);
    if (apiToastTimer) window.clearTimeout(apiToastTimer);
    apiToastTimer = window.setTimeout(() => {
      setApiDisabledToast(false);
      apiToastTimer = undefined;
    }, 2200);
  }

  function importImageLines(): string[] {
    return importPaths()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function importImageSpecs() {
    return importImageLines().map((raw) => {
      const match = raw.match(/^(\d+)=(.+)$/);
      const scene = match ? Number(match[1]) : null;
      const path = match ? match[2].trim() : raw;
      return { raw, scene, path };
    });
  }

  function sceneSelectionCount(): number | null {
    const spec = scenes().trim();
    if (!spec) return storyboardSceneCount(selected());
    let total = 0;
    for (const token of spec.split(",")) {
      const trimmed = token.trim();
      if (!trimmed) continue;
      const range = trimmed.match(/^(\d+)-(\d+)$/);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        total += Math.max(0, end - start + 1);
        continue;
      }
      if (/^\d+$/.test(trimmed)) total += 1;
    }
    return total || null;
  }

  function importCountLabel(): string {
    const selectedCount = sceneSelectionCount();
    const current = importImageLines().length;
    return selectedCount ? `${current}/${selectedCount}개` : `${current}개`;
  }

  function removeImportPath(index: number) {
    setImportPaths(
      importImageLines()
        .filter((_, i) => i !== index)
        .join("\n"),
    );
  }

  function fileName(path: string): string {
    return path.split("/").filter(Boolean).at(-1) ?? path;
  }

  async function chooseImportImages() {
    const selectedFiles = await open({
      title: "Stage 5에 가져올 PNG 선택",
      multiple: true,
      filters: [{ name: "PNG images", extensions: ["png"] }],
    });
    if (!selectedFiles) return;
    const paths = Array.isArray(selectedFiles)
      ? selectedFiles
      : [selectedFiles];
    const existing = new Set(importImageSpecs().map((item) => item.path));
    const nextPaths = paths.filter((path) => !existing.has(path));
    const next = [...importImageLines(), ...nextPaths].join("\n");
    setImportPaths(next);
  }

  function storyboardAspect(asset: RecentStageAsset | null): string {
    if (!asset?.meta_json) return "";
    try {
      const data = JSON.parse(asset.meta_json);
      return String(data.aspect_ratio ?? "");
    } catch {
      return "";
    }
  }

  function storyboardSceneCount(asset: RecentStageAsset | null): number | null {
    if (!asset?.meta_json) return null;
    try {
      const data = JSON.parse(asset.meta_json);
      const count = Number(data.scene_count ?? data.scenes?.length);
      return Number.isFinite(count) && count > 0 ? count : null;
    } catch {
      return null;
    }
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="새 이미지 가져오기"
      crumb="Stage 5 · 장면 이미지"
      primaryLabel="실행"
      primaryDisabled={
        !selected() ||
        props.disabled ||
        mode() !== "import" ||
        importImageLines().length === 0
      }
      onPrimary={run}
      width={620}
      footer={
        <StageCostChip
          amountUsd={0}
          variant="footer"
        />
      }
    >
      <SourcePicker
        label="Storyboard"
        stageType="storyboard"
        sources={props.storyboards}
        selectedId={selected()?.id ?? null}
        onSelect={setSelected}
      />
      <div>
        <label class="field-label">
          실행 방식 <span class="hint">현재는 로컬 PNG 가져오기만 허용</span>
        </label>
        <div class="stage-radio-row stage5-mode-row">
          <div
            class="disabled-mode-anchor"
            onMouseEnter={showApiDisabledToast}
            onFocus={showApiDisabledToast}
            tabIndex={0}
            aria-describedby="stage5-api-disabled-toast"
          >
            <Radio checked={mode() === "generate"} disabled>
              API 생성 <span class="muted">(비활성)</span>
            </Radio>
            <Show when={apiDisabledToast()}>
              <div
                id="stage5-api-disabled-toast"
                class="inline-toast"
                role="status"
              >
                OpenAI API 이미지 생성은 현재 막혀 있습니다. ChatGPT 웹에서
                만든 PNG를 가져오세요.
              </div>
            </Show>
          </div>
          <Radio
            checked={mode() === "import"}
            onSelect={() => setMode("import")}
          >
            직접 가져오기
          </Radio>
        </div>
      </div>
      {mode() === "generate" ? (
        <div class="manual-import-panel disabled">
          <div>
            <div class="display">OpenAI API 이미지 생성 비활성화</div>
            <div class="secondary">
              지금은 ChatGPT 웹에서 직접 만든 PNG를 가져오는 흐름만 사용합니다.
            </div>
          </div>
        </div>
      ) : (
        <div class="manual-import-panel">
          <div>
            <div class="display">로컬 PNG 가져오기</div>
            <div class="secondary">
              Finder 선택 순서대로 장면에 배정하거나, 직접 편집에서
              scene=path로 고정합니다.
            </div>
          </div>
          <Button variant="primary" onClick={chooseImportImages}>
            Finder에서 PNG 선택
          </Button>
        </div>
      )}
      <div>
        <label class="field-label">
          화면 비율 <span class="hint">Stage 6 렌더 비율과 맞춰 사용</span>
        </label>
        <div class="stage-radio-row">
          {["9:16", "16:9"].map((value) => (
            <Radio
              checked={aspect() === value}
              onSelect={() => setAspect(value)}
            >
              {value}
            </Radio>
          ))}
        </div>
      </div>
      <div>
        <label class="field-label">
          재생성할 씬 <span class="hint">비워두면 전체 씬 생성</span>
        </label>
        <Input
          value={scenes()}
          onInput={setScenes}
          placeholder="예: 3 또는 1,3-5"
          ariaLabel="scene selection"
        />
      </div>
      {mode() === "import" ? (
        <div class="manual-import-stack">
          <div class="manual-import-toolbar">
            <label class="field-label">
              선택된 PNG <span class="hint">{importCountLabel()}</span>
            </label>
            <Button
              variant="ghost"
              size="sm"
              disabled={importImageLines().length === 0}
              onClick={() => setImportPaths("")}
            >
              목록 비우기
            </Button>
          </div>
          <Show
            when={importImageLines().length > 0}
            fallback={
              <button
                type="button"
                class="manual-import-empty"
                onClick={chooseImportImages}
              >
                <span class="display">PNG를 선택하세요</span>
                <span class="secondary">
                  Finder에서 여러 장을 선택하면 이곳에 순서대로 표시됩니다.
                </span>
              </button>
            }
          >
            <ol class="manual-import-list">
              <For each={importImageSpecs()}>
                {(item, index) => (
                  <li>
                    <span class="manual-import-index">
                      {item.scene
                        ? `S${String(item.scene).padStart(2, "0")}`
                        : String(index() + 1).padStart(2, "0")}
                    </span>
                    <span class="manual-import-file">
                      <span class="display">{fileName(item.path)}</span>
                      <span class="mono muted">{item.raw}</span>
                    </span>
                    <Button
                      variant="icon"
                      ariaLabel={`${fileName(item.path)} 제거`}
                      title="목록에서 제거"
                      onClick={() => removeImportPath(index())}
                    >
                      ×
                    </Button>
                  </li>
                )}
              </For>
            </ol>
          </Show>
          <details class="manual-import-advanced">
            <summary>경로 직접 편집</summary>
            <textarea
              class="manual-path-editor"
              value={importPaths()}
              onInput={(e) => setImportPaths(e.currentTarget.value)}
              placeholder={
                "/Users/kyle/Downloads/scene-1.png\n2=/Users/kyle/Downloads/scene-2.png"
              }
              aria-label="manual image paths"
            />
          </details>
        </div>
      ) : (
        <label
          class={`checkbox ${skipCache() ? "on" : ""}`}
          onClick={() => setSkipCache((v) => !v)}
        >
          <span class="box" /> 캐시 무시{" "}
          <span class="muted">선택 씬을 새 이미지로 생성</span>
        </label>
      )}
      <Button
        variant="ghost"
        disabled={
          !selected() ||
          props.disabled ||
          mode() !== "import" ||
          importImageLines().length === 0
        }
        onClick={run}
      >
        {mode() === "import" ? "이미지 가져오기" : "장면 이미지 생성"}
      </Button>
    </Sheet>
  );
}
