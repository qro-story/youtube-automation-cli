import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@solidjs/testing-library";

import { ProjectRow } from "../ProjectRow";
import type { Project } from "@/api/types";

const sample: Project = {
  id: 1,
  slug: "ai-news-001",
  title: "AI 뉴스",
  query: "AI 뉴스",
  created_at: 1715000000,
  updated_at: Math.floor(Date.now() / 1000) - 30,
  pinned: true,
  archived: false,
  current_stage: "thumbnailer",
  current_status: "running",
  total_cost_cents: 482,
  runs_count: 14,
  channel_slug: "maeumchapter",
  channel_display_name: "마음챕터",
};

describe("ProjectRow", () => {
  it("renders title and slug", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("AI 뉴스")).toBeInTheDocument();
    expect(screen.getByText(/~\/projects\/ai-news-001/)).toBeInTheDocument();
    expect(screen.getByText("마음챕터")).toBeInTheDocument();
  });

  it("shows ★ for pinned", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("★")).toBeInTheDocument();
  });

  it("formats cost with two decimals", () => {
    render(() => <ProjectRow p={sample} focused={false} onOpen={() => {}} />);
    expect(screen.getByText("$4.82")).toBeInTheDocument();
  });

  it("calls onOpen on Open button click", () => {
    const onOpen = vi.fn();
    render(() => <ProjectRow p={sample} focused={false} onOpen={onOpen} />);
    fireEvent.click(screen.getByText("Open"));
    expect(onOpen).toHaveBeenCalledWith(1);
  });
});
