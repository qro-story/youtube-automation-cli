import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@solidjs/testing-library";

import { Sheet } from "../Sheet";
import { Card } from "../Card";

describe("Sheet", () => {
  it("renders title + crumb when open", () => {
    render(() => (
      <Sheet open onOpenChange={() => {}} title="New Search" crumb="Stage 0">
        body
      </Sheet>
    ));
    expect(screen.getByText("New Search")).toBeInTheDocument();
    expect(screen.getByText("· Stage 0")).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("primaryLabel triggers onPrimary", () => {
    const onPrimary = vi.fn();
    render(() => (
      <Sheet
        open
        onOpenChange={() => {}}
        title="t"
        primaryLabel="Run"
        onPrimary={onPrimary}
      >
        x
      </Sheet>
    ));
    fireEvent.click(screen.getByText("Run"));
    expect(onPrimary).toHaveBeenCalled();
  });

  it("Card applies class", () => {
    const { container } = render(() => <Card class="extra">content</Card>);
    expect(container.querySelector(".card.extra")).toBeTruthy();
  });
});
