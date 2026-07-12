import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { VersionRail, type VersionEntry } from "../VersionRail";

const versions: VersionEntry[] = [
  { id: 31, label: "V1", createdAt: 1, isActive: false },
  { id: 32, label: "V2", createdAt: 2, isActive: false },
  { id: 33, label: "V3", createdAt: 3, isActive: true },
];

describe("VersionRail", () => {
  it("renders newest version on top", () => {
    render(() => <VersionRail versions={versions} onSelect={() => {}} />);
    const items = screen.getAllByRole("button", { name: /^V/ });
    expect(items.map((i) => i.textContent)).toEqual(["V3", "V2", "V1"]);
  });

  it("marks active visually", () => {
    render(() => <VersionRail versions={versions} onSelect={() => {}} />);
    expect(
      screen.getByRole("button", { name: "V3" }),
    ).toHaveAttribute("data-active", "true");
  });

  it("calls onSelect with version id on click", () => {
    const onSelect = vi.fn();
    render(() => <VersionRail versions={versions} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "V1" }));
    expect(onSelect).toHaveBeenCalledWith(31);
  });
});
