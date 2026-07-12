import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

const appState = vi.hoisted(() => ({
  goDashboard: vi.fn(),
  today: {
    burnUSD: vi.fn(() => 0),
    burnPercent: vi.fn(() => 0),
    DAILY_CAP_USD: 10,
  },
}));

vi.mock("@/router", () => ({
  useApp: () => appState,
}));

import { StageRail } from "../StageRail";

describe("StageRail", () => {
  it("returns to the project dashboard from the rail header", () => {
    render(() => (
      <StageRail activeStage={0} onSelect={() => {}} statuses={{}} />
    ));

    fireEvent.click(screen.getByRole("button", { name: "Home" }));

    expect(appState.goDashboard).toHaveBeenCalledTimes(1);
  });
});
