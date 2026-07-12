import { createRoot } from "solid-js";
import { waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecentStageAsset } from "@/api/types";
import { createTtsStore } from "./tts";

const asset: RecentStageAsset = {
  id: 1,
  run_id: 10,
  stage_run_id: 20,
  stage: "tts",
  title: "Project",
  brief_id: "brief-1",
  file_path: "output/stage3/brief-1/meta.json",
  created_at: 1,
  meta_json: "{}",
};

const mocks = vi.hoisted(() => ({
  listRecentScripts: vi.fn(async () => []),
  listRecentAudioPacks: vi.fn(async () => []),
  readAudioMeta: vi.fn(async () => JSON.stringify({ actual_duration_s: 12.5 })),
  readAudioFile: vi.fn(async () => [1, 2, 3]),
  readSubtitleFile: vi.fn(
    async () => "1\n00:00:01,000 --> 00:00:03,000\n첫 문장\n",
  ),
}));

vi.mock("@/api/commands", () => ({
  api: {
    listRecentScripts: mocks.listRecentScripts,
    listRecentAudioPacks: mocks.listRecentAudioPacks,
    readAudioMeta: mocks.readAudioMeta,
    readAudioFile: mocks.readAudioFile,
    readSubtitleFile: mocks.readSubtitleFile,
  },
}));

describe("createTtsStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if ((globalThis as any).__TAURI_INTERNALS__) {
      delete (globalThis as any).__TAURI_INTERNALS__.convertFileSrc;
    }
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:audio"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("loads the stage3 audio file and subtitles next to meta.json", async () => {
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.refresh();
      await store.load(asset);

      expect(mocks.listRecentAudioPacks).toHaveBeenCalledWith(5, 7);
      expect(mocks.readAudioMeta).toHaveBeenCalledWith(asset.file_path);
      expect(mocks.readAudioFile).toHaveBeenCalledWith(
        "output/stage3/brief-1/audio.mp3",
      );
      expect(mocks.readSubtitleFile).toHaveBeenCalledWith(
        "output/stage3/brief-1/subtitles.srt",
      );
      expect(store.meta()?.duration_s).toBe(12.5);
      expect(store.cues()[0]?.text).toBe("첫 문장");
      await waitFor(() => expect(store.audioUrl()).toBe("blob:audio"));
    } finally {
      dispose();
    }
  });

  it("uses the Tauri asset protocol before falling back to IPC audio bytes", async () => {
    (globalThis as any).__TAURI_INTERNALS__ =
      (globalThis as any).__TAURI_INTERNALS__ ?? {};
    (globalThis as any).__TAURI_INTERNALS__.convertFileSrc = vi.fn(
      (path: string) => `asset://localhost/${path}`,
    );
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.load(asset);

      expect(mocks.readAudioMeta).toHaveBeenCalledWith(asset.file_path);
      expect(mocks.readSubtitleFile).toHaveBeenCalledWith(
        "output/stage3/brief-1/subtitles.srt",
      );
      expect(mocks.readAudioFile).not.toHaveBeenCalled();
      expect(store.audioUrl()).toBe(
        "asset://localhost/output/stage3/brief-1/audio.mp3",
      );
    } finally {
      dispose();
    }
  });

  it("normalizes scene output paths before loading audio bytes", async () => {
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.load({
        ...asset,
        file_path: "output/stage3/brief-1/scenes/scene_10.mp3",
      });

      expect(mocks.readAudioMeta).toHaveBeenCalledWith(
        "output/stage3/brief-1/meta.json",
      );
      expect(mocks.readSubtitleFile).toHaveBeenCalledWith(
        "output/stage3/brief-1/subtitles.srt",
      );
      expect(mocks.readAudioFile).toHaveBeenCalledWith(
        "output/stage3/brief-1/audio.mp3",
      );
      await waitFor(() => expect(store.audioUrl()).toBe("blob:audio"));
    } finally {
      dispose();
    }
  });
});

describe("createTtsStore.updateCue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readSubtitleFile.mockResolvedValue(
      "1\n00:00:00,000 --> 00:00:01,000\nold\n\n2\n00:00:01,000 --> 00:00:02,000\nkeep\n",
    );
  });

  it("updates only the targeted cue text, preserves timestamps and other cues", async () => {
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.load(asset);

      expect(store.cues()).toHaveLength(2);
      expect(store.cues()[0].text).toBe("old");

      store.updateCue(0, "new");

      expect(store.cues()[0].text).toBe("new");
      expect(store.cues()[0].start_s).toBe(0);
      expect(store.cues()[0].end_s).toBe(1);
      expect(store.cues()[1].text).toBe("keep");
      expect(store.cues()[1].start_s).toBe(1);
      expect(store.cues()[1].end_s).toBe(2);
    } finally {
      dispose();
    }
  });

  it("is a noop when index is out of bounds", async () => {
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.load(asset);
      const before = store.cues();

      store.updateCue(-1, "x");
      store.updateCue(99, "y");

      expect(store.cues()).toEqual(before);
    } finally {
      dispose();
    }
  });
});

describe("createTtsStore.replaceCues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readSubtitleFile.mockResolvedValue(
      "1\n00:00:00,000 --> 00:00:01,000\nold\n",
    );
  });

  it("replaces the entire cues array (used by raw SRT save path)", async () => {
    let dispose!: () => void;
    const store = createRoot((rootDispose) => {
      dispose = rootDispose;
      return createTtsStore(() => 7);
    });

    try {
      await store.load(asset);
      expect(store.cues()).toHaveLength(1);

      store.replaceCues([
        { index: 1, start_s: 0, end_s: 2, text: "a" },
        { index: 2, start_s: 2, end_s: 4, text: "b" },
        { index: 3, start_s: 4, end_s: 6, text: "c" },
      ]);

      expect(store.cues()).toHaveLength(3);
      expect(store.cues().map((c) => c.text)).toEqual(["a", "b", "c"]);
    } finally {
      dispose();
    }
  });
});
