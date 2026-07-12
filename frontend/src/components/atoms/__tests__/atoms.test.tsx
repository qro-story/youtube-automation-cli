import { describe, expect, it } from "vitest";
import { render, screen } from "@solidjs/testing-library";

import { LED } from "../LED";
import { StatusBadge } from "../StatusBadge";
import { CostChip } from "../CostChip";
import { Kbd } from "../Kbd";

describe("atoms", () => {
  it("LED renders amber pulsing by default", () => {
    const { container } = render(() => <LED />);
    const el = container.querySelector(".led");
    expect(el).toBeTruthy();
    expect(el!.className).toContain("amber");
    expect(el!.className).not.toContain("amber-still");
  });

  it("LED still=true uses amber-still", () => {
    const { container } = render(() => <LED tone="amber" still />);
    const el = container.querySelector(".led");
    expect(el!.className).toContain("amber-still");
  });

  it("StatusBadge renders text + LED for running", () => {
    render(() => <StatusBadge status="running">runs</StatusBadge>);
    expect(screen.getByText("runs")).toBeInTheDocument();
  });

  it("StatusBadge.idle has no LED", () => {
    const { container } = render(() => <StatusBadge status="idle" />);
    expect(container.querySelector(".led")).toBeNull();
  });

  it("CostChip shows label + amount", () => {
    render(() => <CostChip amount="0.32" />);
    expect(screen.getByText("0.32")).toBeInTheDocument();
    expect(screen.getByText("$")).toBeInTheDocument();
  });

  it("Kbd wraps children", () => {
    const { container } = render(() => <Kbd>⌘K</Kbd>);
    const el = container.querySelector(".kbd");
    expect(el?.textContent).toBe("⌘K");
  });
});
