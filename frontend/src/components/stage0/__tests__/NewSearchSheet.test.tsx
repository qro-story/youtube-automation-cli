import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const appState = vi.hoisted(() => ({
  runs: {
    refresh: vi.fn(async () => undefined),
    spawnStageRun: vi.fn(async () => 9),
  },
  today: {
    quotaPercent: vi.fn(() => 0),
    quotaUsed: vi.fn(() => 0),
  },
}));

vi.mock("@/router", () => ({
  useApp: () => appState,
}));

import { NewSearchSheet } from "../NewSearchSheet";

describe("NewSearchSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows replacing Top N by clearing the field first", () => {
    render(() => (
      <NewSearchSheet
        open
        onOpenChange={() => {}}
        existingRunId={8}
        initialQuery="부자 되는 법"
      />
    ));

    const topN = screen.getByRole("spinbutton") as HTMLInputElement;
    fireEvent.input(topN, { target: { value: "" } });
    fireEvent.input(topN, { target: { value: "1" } });
    expect(topN.value).toBe("1");
    fireEvent.input(topN, { target: { value: "10" } });

    expect(topN.value).toBe("10");
  });

  it("toggles scraper regions on and off before spawning Stage 0", async () => {
    render(() => (
      <NewSearchSheet
        open
        onOpenChange={() => {}}
        existingRunId={8}
        initialQuery="부자 되는 법"
      />
    ));

    fireEvent.click(screen.getByText("JP"));
    fireEvent.click(screen.getByText("KR"));
    fireEvent.click(screen.getByText("Add"));

    await waitFor(() => expect(appState.runs.spawnStageRun).toHaveBeenCalled());
    expect(appState.runs.spawnStageRun).toHaveBeenCalledWith({
      run_id: 8,
      stage: "scraper",
      args: [
        "부자 되는 법",
        "--days",
        "30",
        "--type",
        "all",
        "--region",
        "US,JP",
        "--top",
        "30",
      ],
    });
  });

  it("adds manual YouTube links to the scraper args", async () => {
    render(() => (
      <NewSearchSheet
        open
        onOpenChange={() => {}}
        existingRunId={8}
        initialQuery="부자 되는 법"
      />
    ));

    fireEvent.input(
      screen.getByPlaceholderText(
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
      ),
      { target: { value: "https://www.youtube.com/watch?v=0xAH1onGyi8" } },
    );
    fireEvent.click(screen.getByText("Add"));

    await waitFor(() => expect(appState.runs.spawnStageRun).toHaveBeenCalled());
    expect(appState.runs.spawnStageRun).toHaveBeenCalledWith({
      run_id: 8,
      stage: "scraper",
      args: [
        "부자 되는 법",
        "--days",
        "30",
        "--type",
        "all",
        "--region",
        "KR,US",
        "--top",
        "30",
        "--include-url",
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
      ],
    });
  });

  it("runs direct link mode without keyword search args", async () => {
    render(() => (
      <NewSearchSheet
        open
        onOpenChange={() => {}}
        existingRunId={8}
        initialQuery="부자 되는 법"
      />
    ));

    fireEvent.click(screen.getByText("Direct links only"));
    fireEvent.input(
      screen.getByPlaceholderText(
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
      ),
      { target: { value: "https://www.youtube.com/watch?v=0xAH1onGyi8" } },
    );
    fireEvent.click(screen.getByText("Add"));

    await waitFor(() => expect(appState.runs.spawnStageRun).toHaveBeenCalled());
    expect(appState.runs.spawnStageRun).toHaveBeenCalledWith({
      run_id: 8,
      stage: "scraper",
      args: [
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
        "--days",
        "30",
        "--type",
        "all",
        "--region",
        "KR,US",
        "--top",
        "30",
      ],
    });
  });
});
