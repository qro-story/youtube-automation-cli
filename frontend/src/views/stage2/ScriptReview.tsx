import { For, Show } from "solid-js";

import { Button } from "@/components/atoms/Button";
import type { RecentStageAsset } from "@/api/types";
import { StageHeader } from "@/views/common/StageHeader";
import { EmptyBrick, StageCostChip } from "@/views/common/StagePrimitives";
import { VersionRail, type VersionEntry } from "@/views/common/VersionRail";
import type { ScriptDoc } from "./lib/parseScript";

interface Props {
  asset: RecentStageAsset | null;
  doc: ScriptDoc | null;
  content: string;
  saving: boolean;
  onContentChange: (next: string) => void;
  onSave: () => void;
  onRegenerate: () => void;
  onSend: (stage: 3 | 4 | 7) => void;
  versions: VersionEntry[];
  onSelectVersion: (outputId: number) => void;
}

export function ScriptReview(props: Props) {
  return (
    <div class="stage-canvas">
      <StageHeader
        stage="Stage 2 · Scriptwriter"
        title={props.doc?.title ?? props.asset?.title ?? "Script editor"}
        meta={
          <span>
            {props.doc?.scenes.length ?? 0} scenes ·{" "}
            {props.doc?.total_duration_s ?? 0}s ·{" "}
            {props.saving ? "saving" : "saved"}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" onClick={props.onRegenerate}>
              ↻ Re-run
            </Button>
            <Button variant="primary" onClick={() => props.onSend(3)}>
              Send to 3
            </Button>
            <Button variant="primary" onClick={() => props.onSend(4)}>
              Send to 4
            </Button>
            <Button variant="primary" onClick={() => props.onSend(7)}>
              Send to 7
            </Button>
          </>
        }
      />
      <Show
        when={props.doc}
        fallback={
          <EmptyBrick title="No script loaded">
            Run Stage 2 or select a recent script.
          </EmptyBrick>
        }
      >
        {(doc) => (
          <div
            style={{
              display: "grid",
              "grid-template-columns": "70px 220px minmax(360px, 1fr)",
              gap: "12px",
              flex: 1,
              "min-height": 0,
            }}
          >
            <VersionRail
              versions={props.versions}
              onSelect={props.onSelectVersion}
            />
            <aside class="scene-rail">
              <For each={doc().scenes}>
                {(scene) => (
                  <div class="scene-row">
                    <span class="mono">#{scene.index}</span>
                    <div>
                      <div class="display">{scene.label}</div>
                      <div class="mono muted">{scene.duration_s}s</div>
                    </div>
                  </div>
                )}
              </For>
              <div class="scene-rail-footer">
                <StageCostChip amountUsd={0} variant="inline" />
              </div>
            </aside>
            <textarea
              class="script-editor"
              value={props.content}
              onInput={(e) => props.onContentChange(e.currentTarget.value)}
              onBlur={props.onSave}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
