import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";

import { SubtitleCueRow } from "../SubtitleCueRow";
import type { Cue } from "../lib/parseAudioMeta";

const cue: Cue = { index: 1, start_s: 3, end_s: 8, text: "그럼 심리아 의 이면" };

describe("SubtitleCueRow", () => {
  it("calls onSeek with start_s when timestamp button clicked", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    fireEvent.click(screen.getByRole("button", { name: /00:03/ }));
    expect(onSeek).toHaveBeenCalledWith(3);
    expect(onCueEdit).not.toHaveBeenCalled();
  });

  it("calls onCueEdit with new text on textarea blur", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "그럼 심리학 의 이면" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(0, "그럼 심리학 의 이면");
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("does not call onCueEdit when text is unchanged on blur", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.focus(ta);
    fireEvent.blur(ta);
    expect(onCueEdit).not.toHaveBeenCalled();
  });

  it("allows empty text", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(0, "");
  });
});
