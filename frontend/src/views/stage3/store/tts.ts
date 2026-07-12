import { createSignal, onCleanup } from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";

import { api } from "@/api/commands";
import type { RecentStageAsset } from "@/api/types";
import { audioMetaPath, parentDir } from "@/views/common/stageUtils";
import {
  parseAudioMeta,
  parseSrt,
  type AudioMeta,
  type Cue,
} from "../lib/parseAudioMeta";

export function createTtsStore(
  projectId: () => number | undefined = () => undefined,
) {
  const [scripts, setScripts] = createSignal<RecentStageAsset[]>([]);
  const [audioPacks, setAudioPacks] = createSignal<RecentStageAsset[]>([]);
  const [meta, setMeta] = createSignal<AudioMeta | null>(null);
  const [cues, setCues] = createSignal<Cue[]>([]);
  const [audioUrl, setAudioUrl] = createSignal<string | null>(null);
  let objectUrl: string | null = null;
  let audioLoadId = 0;

  function revokeAudioUrl() {
    if (!objectUrl) return;
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  function assetUrl(path: string): string | null {
    const internals = (
      globalThis as typeof globalThis & {
        __TAURI_INTERNALS__?: { convertFileSrc?: unknown };
      }
    ).__TAURI_INTERNALS__;
    if (typeof internals?.convertFileSrc !== "function") return null;
    try {
      return convertFileSrc(path);
    } catch {
      return null;
    }
  }

  function loadAudioBytes(path: string, currentAudioLoad: number) {
    void api
      .readAudioFile(path)
      .then((audioBytes) => {
        if (currentAudioLoad !== audioLoadId) return;
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(audioBytes)], { type: "audio/mpeg" }),
        );
        if (currentAudioLoad !== audioLoadId) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setAudioUrl(url);
      })
      .catch(() => {
        if (currentAudioLoad === audioLoadId) setAudioUrl(null);
      });
  }

  onCleanup(revokeAudioUrl);

  async function refresh() {
    const currentProjectId = projectId();
    const [nextScripts, nextAudioPacks] = await Promise.all([
      api.listRecentScripts(5, currentProjectId),
      api.listRecentAudioPacks(5, currentProjectId),
    ]);
    setScripts(nextScripts);
    setAudioPacks(nextAudioPacks);
  }

  async function load(asset: RecentStageAsset) {
    const currentAudioLoad = ++audioLoadId;
    const metaPath = audioMetaPath(asset.file_path);
    const dir = parentDir(metaPath);
    const audioPath = `${dir}/audio.mp3`;
    const [raw, subtitles] = await Promise.all([
      api.readAudioMeta(metaPath).catch(() => asset.meta_json),
      api.readSubtitleFile(`${dir}/subtitles.srt`).catch(() => ""),
    ]);
    revokeAudioUrl();
    setAudioUrl(null);
    setMeta(parseAudioMeta(raw));
    setCues(parseSrt(subtitles));

    const directUrl = assetUrl(audioPath);
    if (directUrl) {
      setAudioUrl(directUrl);
      return;
    }
    loadAudioBytes(audioPath, currentAudioLoad);
  }

  function updateCue(index: number, text: string) {
    setCues((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.slice();
      next[index] = { ...next[index], text };
      return next;
    });
  }

  function replaceCues(next: Cue[]) {
    setCues(next);
  }

  function clear() {
    audioLoadId += 1;
    revokeAudioUrl();
    setMeta(null);
    setCues([]);
    setAudioUrl(null);
  }

  return {
    scripts,
    audioPacks,
    meta,
    cues,
    audioUrl,
    refresh,
    load,
    clear,
    updateCue,
    replaceCues,
  };
}

export type TtsStore = ReturnType<typeof createTtsStore>;
