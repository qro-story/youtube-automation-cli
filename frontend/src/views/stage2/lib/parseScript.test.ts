import { describe, expect, it } from "vitest";

import { parseScript } from "./parseScript";

const sample = `# GPT-5는 정말 출시될까?

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 주식 차트 클로즈업 -->
첫 문장입니다.

## Scene 2 — Body
<!-- duration_s: 30, visual_hint: 회의실 -->
두 번째 문장입니다.`;

describe("parseScript", () => {
  it("extracts title, scene metadata, and total duration", () => {
    const doc = parseScript(sample);
    expect(doc.title).toContain("GPT-5");
    expect(doc.scenes).toHaveLength(2);
    expect(doc.scenes[0].visual_hint).toContain("차트");
    expect(doc.total_duration_s).toBe(38);
  });
});
