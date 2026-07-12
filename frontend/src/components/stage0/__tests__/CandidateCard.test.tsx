import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { CandidateCard, type Candidate } from "../CandidateCard";

const candidate: Candidate = {
  rank: 1,
  video_id: "e60cvOZr_vY",
  url: "https://youtube.com/watch?v=e60cvOZr_vY",
  title: "부자 되는 법",
  channel_title: "인생 길잡이",
  subscriber_count: 167000,
  duration_seconds: 1334,
  type: "long",
  region: "KR",
  stats: { views: 14479, likes: 833, comments: 185 },
  scores: {
    outlier_score: 1.27,
    score_method: "channel_relative",
    engagement_rate: 0.07,
  },
  thumbnail_url: "https://i.ytimg.com/vi/e60cvOZr_vY/hqdefault.jpg",
};

describe("CandidateCard", () => {
  it("opens the YouTube video from the card action", () => {
    const onOpen = vi.fn();
    render(() => (
      <CandidateCard
        c={candidate}
        selected={false}
        onToggle={() => {}}
        onOpen={onOpen}
      />
    ));

    fireEvent.click(screen.getByLabelText("Open on YouTube"));

    expect(onOpen).toHaveBeenCalledWith("e60cvOZr_vY");
  });
});
