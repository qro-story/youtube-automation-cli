import { createMemo, createSignal } from "solid-js";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import type { VersionEntry } from "@/views/common/VersionRail";
import { parseStoryboard, type StoryboardDoc } from "../lib/parseStoryboard";

export function createStoryboardStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [storyboards, setStoryboards] = createSignal<RecentStageAsset[]>([]);
  const [stageOutputs, setStageOutputs] = createSignal<
    Array<{
      id: number;
      stage_run_id: number;
      status: string;
      file_path: string | null;
      created_at: number;
    }>
  >([]);
  const [doc, setDoc] = createSignal<StoryboardDoc | null>(null);
  const [content, setContent] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [activeOutputId, setActiveOutputId] = createSignal<number | null>(null);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextScripts, nextStoryboards] = await Promise.all([
      api.listRecentScripts(5, currentProjectId),
      api.listRecentStoryboards(5, currentProjectId),
    ]);
    setScripts(nextScripts);
    setStoryboards(nextStoryboards);

    const latest = nextStoryboards[0];
    if (latest) {
      const outs = await api.listStageOutputs(latest.stage_run_id);
      const storyboardOuts = outs
        .filter((o) => o.output_type === "storyboard")
        .sort((a, b) => a.created_at - b.created_at);
      setStageOutputs(
        storyboardOuts.map((o) => ({
          id: o.id,
          stage_run_id: o.stage_run_id,
          status: o.status,
          file_path: o.file_path,
          created_at: o.created_at,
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

  const activeStoryboardOut = createMemo(() => {
    const outs = stageOutputs();
    if (outs.length === 0) return null;
    const explicit = outs.find((o) => o.status === "active");
    if (explicit) return explicit;
    return outs[outs.length - 1];
  });

  async function load(asset: RecentStageAsset) {
    let raw: string;
    try {
      raw = await api.readStoryboardFile(asset.file_path);
    } catch {
      raw = asset.meta_json;
    }
    let nextDoc = parseStoryboard(raw);
    if (
      nextDoc.scenes.length === 0 &&
      asset.meta_json &&
      asset.meta_json !== raw
    ) {
      const snapshot = parseStoryboard(asset.meta_json);
      if (snapshot.scenes.length > 0) {
        raw = asset.meta_json;
        nextDoc = snapshot;
      }
    }
    setContent(raw);
    setDoc(nextDoc);
  }

  async function loadByOutputId(outputId: number) {
    const out = stageOutputs().find((o) => o.id === outputId);
    if (!out?.file_path) return;
    const raw = await api.readStoryboardFile(out.file_path);
    setContent(raw);
    setDoc(parseStoryboard(raw));
    setActiveOutputId(outputId);
  }

  function updateContent(next: string) {
    setContent(next);
    try {
      setDoc(parseStoryboard(next));
    } catch {
      // 사용자가 편집 중이면 마지막으로 유효한 preview 유지.
    }
  }

  async function save(path: string) {
    setSaving(true);
    try {
      await api.writeStoryboardFile(path, content());
    } finally {
      setSaving(false);
    }
  }

  function clear() {
    setContent("");
    setDoc(null);
    setActiveOutputId(null);
  }

  return {
    scripts,
    storyboards,
    stageOutputs,
    versions,
    activeStoryboardOut,
    doc,
    content,
    saving,
    updateContent,
    refresh,
    load,
    loadByOutputId,
    save,
    clear,
  };
}

export type StoryboardStore = ReturnType<typeof createStoryboardStore>;
