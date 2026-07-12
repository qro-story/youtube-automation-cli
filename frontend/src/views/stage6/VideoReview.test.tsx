import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readVideoFile: vi.fn(async () => [0, 1, 2]),
}));

vi.mock("@/api/commands", () => ({
  api: {
    readVideoFile: mocks.readVideoFile,
  },
}));

import { VideoReview } from "./VideoReview";

describe("VideoReview", () => {
  beforeEach(() => {
    mocks.readVideoFile.mockClear();
    URL.createObjectURL = vi.fn(() => "blob:test-video");
    URL.revokeObjectURL = vi.fn();
  });

  it("loads and renders the final mp4", async () => {
    const { container } = render(() => (
      <VideoReview
        title="Final"
        videoPath="output/stage6/brief/final.mp4"
        onRegenerate={() => undefined}
        onSendToStage7={() => undefined}
      />
    ));

    await waitFor(() =>
      expect(mocks.readVideoFile).toHaveBeenCalledWith(
        "output/stage6/brief/final.mp4",
      ),
    );
    await waitFor(() =>
      expect(container.querySelector("video")).not.toBeNull(),
    );
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "blob:test-video",
    );
    expect(screen.getByText("final.mp4")).toBeInTheDocument();
  });
});
