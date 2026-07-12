import { describe, expect, it } from "vitest";

import { buildChatGptImagePrompt, buildChatGptPromptPack } from "./promptPack";
import type { StoryboardDoc } from "./parseStoryboard";

const doc: StoryboardDoc = {
  brief_id: "brief-1",
  aspect_ratio: "9:16",
  global_style: "cinematic documentary, soft shadows",
  scenes: [
    {
      scene_idx: 1,
      label: "Hook",
      duration_s: 8,
      visual_hint_ko: "불안한 표정의 인물",
      description_ko: "가스라이팅을 직감하는 순간",
      image_prompt: "close-up portrait, tense mood",
    },
    {
      scene_idx: 2,
      label: "Signal",
      duration_s: 10,
      visual_hint_ko: "메모와 경고 표시",
      image_prompt: "desk with handwritten notes and warning marks",
    },
  ],
};

describe("stage4 ChatGPT prompt packaging", () => {
  it("combines global style and a scene prompt into one pasteable prompt", () => {
    const prompt = buildChatGptImagePrompt(doc, doc.scenes[0]);

    expect(prompt).toContain("Aspect ratio: 9:16");
    expect(prompt).toContain("cinematic documentary");
    expect(prompt).toContain("Scene 1: Hook");
    expect(prompt).toContain("가스라이팅을 직감하는 순간");
    expect(prompt).toContain("close-up portrait");
    expect(prompt).toContain("Do not add captions");
  });

  it("builds an all-scenes pack with separators", () => {
    const prompt = buildChatGptPromptPack(doc);

    expect(prompt).toContain("Use the same global style across all scenes");
    expect(prompt).toContain("Scene 1: Hook");
    expect(prompt).toContain("Scene 2: Signal");
    expect(prompt.match(/---/g)).toHaveLength(2);
  });
});
