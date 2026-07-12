import { describe, expect, it } from "vitest";
import { render, screen } from "@solidjs/testing-library";

import { BottomStatusBar } from "../BottomStatusBar";
import { Window } from "../Window";

describe("shell", () => {
  it("Window shows project name", () => {
    render(() => (
      <Window projectName="ai-news-001">
        <div />
      </Window>
    ));
    expect(screen.getByText("ai-news-001")).toBeInTheDocument();
  });

  it("Window shows running pill when label given", () => {
    render(() => (
      <Window projectName="x" runningLabel="thumbnailer" runningPct={42}>
        <div />
      </Window>
    ));
    expect(screen.getByText("thumbnailer")).toBeInTheDocument();
    expect(screen.getByText("· 42%")).toBeInTheDocument();
  });

  it("BottomStatusBar shows hints + freshness", () => {
    render(() => (
      <BottomStatusBar
        freshness="10 of 30"
        hints={[
          { keys: ["↑↓"], label: "navigate" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />
    ));
    expect(screen.getByText("10 of 30")).toBeInTheDocument();
    expect(screen.getByText("navigate")).toBeInTheDocument();
    expect(screen.getByText("commands")).toBeInTheDocument();
  });
});
