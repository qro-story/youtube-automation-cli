import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";

import { AudioReview } from "../AudioReview";
import type { Cue } from "../lib/parseAudioMeta";

const cues: Cue[] = [
  { index: 1, start_s: 0, end_s: 3, text: "first cue" },
  { index: 2, start_s: 3, end_s: 6, text: "second cue" },
];

describe("AudioReview cue interactions", () => {
  it("forwards textarea blur to onCueEdit with zero-based index", () => {
    const onCueEdit = vi.fn();
    render(() => (
      <AudioReview
        mode="complete"
        meta={{ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 6, cost_cents: 0 }}
        audioSrc={null}
        cues={cues}
        onRegenerate={() => {}}
        onSendToStage6={() => {}}
        onCueEdit={onCueEdit}
      />
    ));
    const ta = screen.getByLabelText(/cue 2 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "edited" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(1, "edited");
  });

  it("seeks audio element when timestamp clicked", () => {
    render(() => (
      <AudioReview
        mode="complete"
        meta={{ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 6, cost_cents: 0 }}
        audioSrc="blob:fake"
        cues={cues}
        onRegenerate={() => {}}
        onSendToStage6={() => {}}
        onCueEdit={() => {}}
      />
    ));
    const audio = document.querySelector("audio")!;
    audio.play = vi.fn().mockResolvedValue(undefined);

    fireEvent.click(screen.getByRole("button", { name: /^00:03/ }));
    expect(audio.currentTime).toBe(3);
    expect(audio.play).toHaveBeenCalled();
  });
});

describe("AudioReview raw SRT edit mode", () => {
  function renderWith(props: Partial<Parameters<typeof AudioReview>[0]> = {}) {
    return render(() => (
      <AudioReview
        mode="complete"
        meta={{ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 6, cost_cents: 0 }}
        audioSrc={null}
        cues={cues}
        onRegenerate={() => {}}
        onSendToStage6={() => {}}
        onCueEdit={() => {}}
        {...props}
      />
    ));
  }

  it("toggle 클릭 시 raw textarea 가 cues 의 serialize 결과를 보여준다", () => {
    renderWith();
    expect(screen.queryByLabelText(/raw srt editor/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Edit SRT/i }));

    const ta = screen.getByLabelText(/raw srt editor/i) as HTMLTextAreaElement;
    expect(ta.value).toContain("first cue");
    expect(ta.value).toContain("00:00:00,000 --> 00:00:03,000");
    expect(ta.value).toContain("second cue");
    // 토글이 Preview 로 바뀌고 SRT 저장 버튼이 노출됨
    expect(screen.getByRole("button", { name: /Preview/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /SRT 저장/i })).toBeInTheDocument();
  });

  it("유효한 raw 편집 후 SRT 저장 → onRawSave 가 parsed cues 받음", () => {
    const onRawSave = vi.fn();
    renderWith({ onRawSave });

    fireEvent.click(screen.getByRole("button", { name: /Edit SRT/i }));
    const ta = screen.getByLabelText(/raw srt editor/i) as HTMLTextAreaElement;
    fireEvent.input(ta, {
      target: {
        value:
          "1\n00:00:00,000 --> 00:00:02,500\nfresh\n\n" +
          "2\n00:00:02,500 --> 00:00:05,000\nbatch\n",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /SRT 저장/i }));

    expect(onRawSave).toHaveBeenCalledTimes(1);
    expect(onRawSave).toHaveBeenCalledWith([
      { index: 1, start_s: 0, end_s: 2.5, text: "fresh" },
      { index: 2, start_s: 2.5, end_s: 5.0, text: "batch" },
    ]);
  });

  it("전체 복사 버튼이 현재 SRT 전체를 clipboard 로 보낸다", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderWith();

    fireEvent.click(screen.getByRole("button", { name: /전체 복사/i }));

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("first cue");
    expect(writeText.mock.calls[0][0]).toContain("second cue");
    expect(await screen.findByRole("button", { name: /복사됨/i })).toBeInTheDocument();
  });

  it("저장 중 상태가 저장 버튼과 상태 배지에 표시된다", () => {
    renderWith({ subtitleSaveState: "saving" });

    fireEvent.click(screen.getByRole("button", { name: /Edit SRT/i }));

    expect(screen.getAllByText("저장 중").length).toBeGreaterThan(0);
    for (const button of screen.getAllByRole("button", { name: /저장 중/i })) {
      expect(button).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("잘못된 raw 입력 → 에러 표시 + onRawSave 미호출", () => {
    const onRawSave = vi.fn();
    renderWith({ onRawSave });

    fireEvent.click(screen.getByRole("button", { name: /Edit SRT/i }));
    const ta = screen.getByLabelText(/raw srt editor/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "this is not srt" } });
    fireEvent.click(screen.getByRole("button", { name: /SRT 저장/i }));

    expect(onRawSave).not.toHaveBeenCalled();
    // 에러 alert 가 노출됨
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("빈 입력 → 에러 표시 + onRawSave 미호출", () => {
    const onRawSave = vi.fn();
    renderWith({ onRawSave });

    fireEvent.click(screen.getByRole("button", { name: /Edit SRT/i }));
    const ta = screen.getByLabelText(/raw srt editor/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /SRT 저장/i }));

    expect(onRawSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/비어/);
  });
});
