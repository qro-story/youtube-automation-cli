import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import type { VersionEntry } from "@/views/common/VersionRail";
import { parseScript, type ScriptDoc } from "../lib/parseScript";

export function createScriptStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [briefs, setBriefs] = createSignal<RecentStageAsset[]>([]);
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [stageOutputs, setStageOutputs] = createSignal<
    Array<{
      id: number;
      stage_run_id: number;
      status: string;
      file_path: string | null;
      created_at: number;
      user_edited: boolean;
    }>
  >([]);
  const [content, setContent] = createSignal("");
  const [doc, setDoc] = createSignal<ScriptDoc | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [activeOutputId, setActiveOutputId] = createSignal<number | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextBriefs, nextScripts] = await Promise.all([
      api.listRecentBriefs(5, currentProjectId),
      api.listRecentScripts(5, currentProjectId),
    ]);
    setBriefs(nextBriefs);
    setScripts(nextScripts);

    const latestScript = nextScripts[0];
    if (latestScript) {
      const outs = await api.listStageOutputs(latestScript.stage_run_id);
      const scriptOuts = outs
        .filter(
          (o) =>
            o.output_type === "scriptwriter_script" ||
            o.output_type === "script",
        )
        .sort((a, b) => a.created_at - b.created_at);
      setStageOutputs(
        scriptOuts.map((o) => ({
          id: o.id,
          stage_run_id: o.stage_run_id,
          status: o.status,
          file_path: o.file_path,
          created_at: o.created_at,
          user_edited: !!o.user_edited,
        })),
      );
    } else {
      setStageOutputs([]);
    }
  }

  const versions = createMemo<VersionEntry[]>(() =>
    stageOutputs().map((o, idx) => ({
      id: o.id,
      label: `V${idx + 1}`,
      createdAt: o.created_at,
      isActive:
        o.status === "active" ||
        (activeOutputId() != null && o.id === activeOutputId()),
    })),
  );

  const activeScriptOut = createMemo(() => {
    const outs = stageOutputs();
    if (outs.length === 0) return null;
    const explicitActive = outs.find((o) => o.status === "active");
    if (explicitActive) return explicitActive;
    return outs[outs.length - 1];
  });

  async function load(asset: RecentStageAsset) {
    const raw = await api.readScriptFile(asset.file_path);
    setContent(raw);
    setDoc(parseScript(raw));
  }

  async function loadByOutputId(outputId: number) {
    const out = stageOutputs().find((o) => o.id === outputId);
    if (!out?.file_path) return;
    const raw = await api.readScriptFile(out.file_path);
    setContent(raw);
    setDoc(parseScript(raw));
    setActiveOutputId(outputId);
  }

  async function save(path: string) {
    setSaving(true);
    try {
      const out = activeScriptOut();
      if (out) {
        await api.saveScriptEdits({ outputId: out.id, content: content() });
      } else {
        await api.writeScriptFile(path, content());
      }
    } finally {
      setSaving(false);
    }
  }

  function updateContent(next: string) {
    setContent(next);
    setDoc(parseScript(next));
  }

  function clear() {
    setContent("");
    setDoc(null);
    setActiveOutputId(null);
  }

  return {
    briefs,
    scripts,
    stageOutputs,
    versions,
    activeScriptOut,
    content,
    setContent,
    updateContent,
    doc,
    saving,
    refresh,
    load,
    loadByOutputId,
    save,
    clear,
  };
}

export type ScriptStore = ReturnType<typeof createScriptStore>;
