import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import type { RecentStageAsset } from "@/api/types";
import { NewRunSheet } from "./NewRunSheet";

function asset(file_path: string, stage: string): RecentStageAsset {
  return {
    id: stage === "imager" ? 1 : 2,
    run_id: 10,
    stage_run_id: stage === "imager" ? 50 : 30,
    stage,
    title: "Project",
    brief_id: "brief-1",
    file_path,
    created_at: 1,
    meta_json: "{}",
  };
}

describe("Stage 6 NewRunSheet", () => {
  it("passes canonical pack directories when source rows point at scene files", () => {
    const onRun = vi.fn();
    const image = asset("output/stage5/brief-1/scenes/scene_01.png", "imager");
    const audio = asset("output/stage3/brief-1/scenes/scene_01.mp3", "tts");

    render(() => (
      <NewRunSheet
        open
        imagePacks={[image]}
        audioPacks={[audio]}
        dependencies={{ node: true, npx: true, ffprobe: true }}
        onOpenChange={() => {}}
        onRun={onRun}
      />
    ));

    fireEvent.click(screen.getByText("영상 렌더"));

    expect(onRun).toHaveBeenCalledWith(image, audio, [
      "output/stage5/brief-1",
      "--stage3-dir",
      "output/stage3/brief-1",
      "--aspect",
      "9:16",
      "--quality",
      "draft",
      "--fps",
      "30",
    ]);
  });
});
