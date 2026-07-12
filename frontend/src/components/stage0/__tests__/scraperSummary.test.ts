import { describe, expect, it } from "vitest";

import { summarizeScraperPayload } from "../scraperSummary";

describe("summarizeScraperPayload", () => {
  it("summarizes params, diagnostics, quota, and output path", () => {
    const summary = summarizeScraperPayload(
      {
        query: "부자 되는 법",
        fetched_at: "2026-05-10T00:57:18Z",
        params: {
          days: 90,
          type: "long",
          regions: ["KR", "JP"],
          top: 40,
        },
        diagnostics: {
          searched: 42,
          enriched: 12,
          passed: 3,
          saved: 2,
        },
        quota_used: 204,
        candidates: [{ rank: 1 }, { rank: 2 }],
      },
      "output/result.json",
    );

    expect(summary.query).toBe("부자 되는 법");
    expect(summary.paramsLabel).toBe("90d · long · KR+JP · top 40");
    expect(summary.counts).toEqual({
      searched: 42,
      enriched: 12,
      passed: 3,
      saved: 2,
    });
    expect(summary.quotaUsed).toBe(204);
    expect(summary.filePath).toBe("output/result.json");
  });
});
