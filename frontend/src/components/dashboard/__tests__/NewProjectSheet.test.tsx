import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const appState = vi.hoisted(() => ({
  projects: { refresh: vi.fn(async () => undefined) },
  goStage: vi.fn(),
  today: {
    refresh: vi.fn(async () => undefined),
    quotaUsed: vi.fn(() => 0),
    quotaPercent: vi.fn(() => 0),
  },
}));

vi.mock("@/router", () => ({
  useApp: () => appState,
}));

import { NewProjectSheet } from "../NewProjectSheet";

function mockInvoke() {
  const channels = [
    {
      id: 1,
      slug: "maeumchapter",
      display_name: "마음챕터",
      platform: "youtube",
      platform_channel_id: null,
      project_count: 0,
      updated_at: 1,
    },
  ];
  const profiles = new Map([
    [
      "maeumchapter",
      {
        id: 1,
        slug: "maeumchapter",
        display_name: "마음챕터",
        platform: "youtube",
        platform_channel_id: null,
        audience: ["회피형 연애로 고민하는 시청자"],
        voice_tone: "차분하고 명확한 설명형",
        voice_avoid: ["과장된 약속"],
        content_pillars: ["연애", "관계"],
        avoid_patterns: ["공포 조장"],
        title_role: "판단 기준을 약속",
        thumbnail_role: "문제 상황 제시",
        intro_policy: "첫 15초 안에 고민 제시",
        retention_goal_avg_percentage: 35,
        updated_at: 1,
      },
    ],
  ]);
  return vi.fn(async (command: string, args?: any) => {
    if (command === "list_channels") {
      return [...channels];
    }
    if (command === "get_channel_profile") {
      return profiles.get(args.channelSlug);
    }
    if (command === "create_channel") {
      const channel = {
        id: 2,
        slug: "english-side",
        display_name: "English Side",
        platform: "youtube",
        platform_channel_id: null,
        project_count: 0,
        updated_at: 2,
      };
      channels.unshift(channel);
      profiles.set(channel.slug, {
        ...channel,
        audience: [args.input.audience],
        voice_tone: args.input.voice_tone,
        voice_avoid: ["채널 톤과 맞지 않는 과장"],
        content_pillars: args.input.content_pillars,
        avoid_patterns: ["과장된 약속"],
        title_role: "시청자가 얻을 판단 기준을 구체적으로 약속",
        thumbnail_role: "한눈에 이해되는 감정과 문제 상황 제시",
        intro_policy: "첫 15초 안에 고민, 볼 이유, 얻을 기준을 제시",
        retention_goal_avg_percentage: 35,
      });
      return channel;
    }
    if (command === "update_channel_profile") {
      const profile = {
        ...profiles.get(args.input.slug),
        ...args.input,
        platform: "youtube",
        platform_channel_id: args.input.platform_channel_id ?? null,
        updated_at: 3,
      };
      profiles.set(args.input.slug, profile);
      const channel = channels.find((c) => c.slug === args.input.slug);
      if (channel) {
        channel.display_name = args.input.display_name;
        channel.platform_channel_id = args.input.platform_channel_id ?? null;
        channel.updated_at = 3;
      }
      return profile;
    }
    return {
      project_id: 7,
      run_id: 8,
      stage_run_id: 9,
      slug: "s",
    };
  });
}

describe("NewProjectSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows replacing Top N by clearing the field first", () => {
    (globalThis as any).__TAURI_INTERNALS__ = { invoke: mockInvoke() };
    render(() => <NewProjectSheet open onOpenChange={() => {}} />);

    const topN = screen.getByRole("spinbutton") as HTMLInputElement;
    fireEvent.input(topN, { target: { value: "" } });
    fireEvent.input(topN, { target: { value: "1" } });
    fireEvent.input(topN, { target: { value: "10" } });

    expect(topN.value).toBe("10");
  });

  it("passes Stage 0 scraper options when creating a project", async () => {
    const invoke = mockInvoke();
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };

    render(() => <NewProjectSheet open onOpenChange={() => {}} />);
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "maeumchapter",
      ),
    );

    fireEvent.input(screen.getByPlaceholderText("이 영상을 한 줄로"), {
      target: { value: "부자 프로젝트" },
    });
    fireEvent.input(screen.getByPlaceholderText("검색어 한 개 (예: AI 뉴스)"), {
      target: { value: "부자 되는 법" },
    });
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[1], { target: { value: "90" } });
    fireEvent.change(selects[2], { target: { value: "long" } });
    fireEvent.input(screen.getByRole("spinbutton"), {
      target: { value: "40" },
    });
    fireEvent.click(screen.getByText("JP"));
    fireEvent.click(screen.getByText("KR"));

    fireEvent.click(screen.getByText("Run"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(([command]) => command === "create_project"),
      ).toBe(true),
    );
    const createProjectCall = invoke.mock.calls.find(
      ([command]) => command === "create_project",
    );
    expect(createProjectCall?.slice(0, 2)).toEqual([
      "create_project",
      {
        input: {
          title: "부자 프로젝트",
          query: "부자 되는 법",
          channel_slug: "maeumchapter",
          scraper_options: {
            days: 90,
            video_type: "long",
            regions: ["US", "JP"],
            top: 40,
          },
        },
      },
    ]);
  });

  it("passes manual YouTube links when creating a project", async () => {
    const invoke = mockInvoke();
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };

    render(() => <NewProjectSheet open onOpenChange={() => {}} />);
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "maeumchapter",
      ),
    );

    fireEvent.input(screen.getByPlaceholderText("이 영상을 한 줄로"), {
      target: { value: "부자 프로젝트" },
    });
    fireEvent.input(screen.getByPlaceholderText("검색어 한 개 (예: AI 뉴스)"), {
      target: { value: "부자 되는 법" },
    });
    fireEvent.input(
      screen.getByPlaceholderText(
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
      ),
      { target: { value: "https://www.youtube.com/watch?v=0xAH1onGyi8" } },
    );

    fireEvent.click(screen.getByText("Run"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(([command]) => command === "create_project"),
      ).toBe(true),
    );
    const createProjectCall = invoke.mock.calls.find(
      ([command]) => command === "create_project",
    );
    expect(createProjectCall?.slice(0, 2)).toEqual([
      "create_project",
      {
        input: {
          title: "부자 프로젝트",
          query: "부자 되는 법",
          channel_slug: "maeumchapter",
          scraper_options: {
            days: 30,
            video_type: "all",
            regions: ["KR", "US"],
            top: 30,
            manual_urls: ["https://www.youtube.com/watch?v=0xAH1onGyi8"],
          },
        },
      },
    ]);
  });

  it("creates a direct-link project without a keyword", async () => {
    const invoke = mockInvoke();
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };

    render(() => <NewProjectSheet open onOpenChange={() => {}} />);
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "maeumchapter",
      ),
    );

    fireEvent.input(screen.getByPlaceholderText("이 영상을 한 줄로"), {
      target: { value: "직접 링크 프로젝트" },
    });
    fireEvent.click(screen.getByText("Direct links only"));
    fireEvent.input(
      screen.getByPlaceholderText(
        "https://www.youtube.com/watch?v=0xAH1onGyi8",
      ),
      { target: { value: "https://www.youtube.com/watch?v=0xAH1onGyi8" } },
    );
    fireEvent.click(screen.getByText("Run"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(([command]) => command === "create_project"),
      ).toBe(true),
    );
    const createProjectCall = invoke.mock.calls.find(
      ([command]) => command === "create_project",
    );
    expect(createProjectCall?.slice(0, 2)).toEqual([
      "create_project",
      {
        input: {
          title: "직접 링크 프로젝트",
          query: "https://www.youtube.com/watch?v=0xAH1onGyi8",
          channel_slug: "maeumchapter",
          scraper_options: {
            days: 30,
            video_type: "all",
            regions: ["KR", "US"],
            top: 30,
            manual_urls: ["https://www.youtube.com/watch?v=0xAH1onGyi8"],
          },
        },
      },
    ]);
  });

  it("updates an existing channel profile", async () => {
    const invoke = mockInvoke();
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };

    render(() => <NewProjectSheet open onOpenChange={() => {}} />);
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "maeumchapter",
      ),
    );

    fireEvent.click(screen.getByText("Edit"));
    await waitFor(() =>
      expect(screen.getByLabelText("Channel audience")).toHaveValue(
        "회피형 연애로 고민하는 시청자",
      ),
    );

    fireEvent.input(screen.getByPlaceholderText("Channel name"), {
      target: { value: "마음챕터 리브랜딩" },
    });
    fireEvent.input(screen.getByPlaceholderText("calm, direct, practical"), {
      target: { value: "따뜻하지만 단호한 톤" },
    });
    fireEvent.input(screen.getByLabelText("Profile content pillars"), {
      target: { value: "연애\n자존감" },
    });
    fireEvent.click(screen.getByText("Save profile"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(
          ([command]) => command === "update_channel_profile",
        ),
      ).toBe(true),
    );
    const updateCall = invoke.mock.calls.find(
      ([command]) => command === "update_channel_profile",
    );
    expect(updateCall?.[1]).toEqual({
      input: expect.objectContaining({
        slug: "maeumchapter",
        display_name: "마음챕터 리브랜딩",
        voice_tone: "따뜻하지만 단호한 톤",
        content_pillars: ["연애", "자존감"],
      }),
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveTextContent(
        "마음챕터 리브랜딩",
      ),
    );
  });

  it("creates a channel and uses it for the new project", async () => {
    const invoke = mockInvoke();
    (globalThis as any).__TAURI_INTERNALS__ = { invoke };

    render(() => <NewProjectSheet open onOpenChange={() => {}} />);
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "maeumchapter",
      ),
    );

    fireEvent.click(screen.getByText("New channel"));
    fireEvent.input(screen.getByPlaceholderText("English Side Channel"), {
      target: { value: "English Side" },
    });
    fireEvent.input(screen.getByPlaceholderText("Who this channel is for"), {
      target: { value: "English viewers" },
    });
    fireEvent.input(
      screen.getByPlaceholderText("direct, calm, fast-paced..."),
      {
        target: { value: "direct and practical" },
      },
    );
    fireEvent.input(screen.getByLabelText("Content pillars"), {
      target: { value: "relationships\ncareer" },
    });
    fireEvent.click(screen.getByText("Create channel"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(([command]) => command === "create_channel"),
      ).toBe(true),
    );
    const createChannelCall = invoke.mock.calls.find(
      ([command]) => command === "create_channel",
    );
    expect(createChannelCall?.[1]).toEqual({
      input: {
        slug: "english-side",
        display_name: "English Side",
        audience: "English viewers",
        voice_tone: "direct and practical",
        content_pillars: ["relationships", "career"],
      },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Project channel")).toHaveValue(
        "english-side",
      ),
    );

    await waitFor(() =>
      expect(screen.getByLabelText("Channel audience")).toHaveValue(
        "English viewers",
      ),
    );
    fireEvent.input(screen.getByLabelText("Channel audience"), {
      target: { value: "English viewers\nbusy professionals" },
    });
    fireEvent.input(screen.getByLabelText("Voice avoid"), {
      target: { value: "vague advice" },
    });
    fireEvent.click(screen.getByText("Save profile"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.filter(
          ([command]) => command === "update_channel_profile",
        ),
      ).toHaveLength(1),
    );
    const updateChannelCall = invoke.mock.calls.find(
      ([command]) => command === "update_channel_profile",
    );
    expect(updateChannelCall?.[1]).toEqual({
      input: expect.objectContaining({
        slug: "english-side",
        audience: ["English viewers", "busy professionals"],
        voice_avoid: ["vague advice"],
      }),
    });

    fireEvent.input(screen.getByPlaceholderText("이 영상을 한 줄로"), {
      target: { value: "English project" },
    });
    fireEvent.input(screen.getByPlaceholderText("검색어 한 개 (예: AI 뉴스)"), {
      target: { value: "dating advice" },
    });
    fireEvent.click(screen.getByText("Run"));

    await waitFor(() =>
      expect(
        invoke.mock.calls.some(([command]) => command === "create_project"),
      ).toBe(true),
    );
    const createProjectCall = invoke.mock.calls.find(
      ([command]) => command === "create_project",
    );
    expect(createProjectCall?.[1]).toEqual({
      input: expect.objectContaining({
        title: "English project",
        query: "dating advice",
        channel_slug: "english-side",
      }),
    });
  });
});
