import { describe, expect, it } from "vitest";

import { parseAudioMeta, parseSrt, serializeSrt } from "./parseAudioMeta";

describe("parseAudioMeta", () => {
  it("extracts duration, voice, and cue rows", () => {
    const meta = parseAudioMeta(
      JSON.stringify({
        brief_id: "b1",
        voice: "nova",
        actual_duration_s: 472.3,
      }),
    );
    const cues = parseSrt("1\n00:00:01,000 --> 00:00:03,000\n첫 문장\n");
    expect(meta.voice).toBe("nova");
    expect(meta.duration_s).toBe(472.3);
    expect(cues[0].text).toBe("첫 문장");
  });
});

describe("serializeSrt", () => {
  it("emits standard SRT format matching backend serialize_srt", () => {
    const cues = [
      { index: 1, start_s: 0.5, end_s: 1.75, text: "안녕" },
      { index: 2, start_s: 1.75, end_s: 3.0, text: "여러분" },
    ];
    expect(serializeSrt(cues)).toBe(
      "1\n00:00:00,500 --> 00:00:01,750\n안녕\n\n" +
        "2\n00:00:01,750 --> 00:00:03,000\n여러분\n",
    );
  });

  it("round-trips through parseSrt for single-line cues", () => {
    const original = [
      { index: 1, start_s: 0, end_s: 2.5, text: "first" },
      { index: 2, start_s: 2.5, end_s: 5.123, text: "second cue" },
    ];
    const reparsed = parseSrt(serializeSrt(original));
    expect(reparsed).toEqual(original);
  });

  it("emits empty string for empty cue array", () => {
    expect(serializeSrt([])).toBe("");
  });
});
