export interface StoryboardScene {
  scene_idx: number;
  label: string;
  duration_s: number;
  visual_hint_ko: string;
  /**
   * image_prompt 의 의미를 한국어로 한 두 문장 풀어쓴 설명.
   * storyboarder system.md rule 8 기준 — 2026-05-11 이후 생성된 storyboard
   * 에만 존재. 그 이전 V1 들은 undefined → UI 가 visual_hint_ko 로 fallback.
   */
  description_ko?: string;
  image_prompt: string;
}

export interface StoryboardDoc {
  brief_id: string;
  aspect_ratio: string;
  global_style: string;
  scenes: StoryboardScene[];
}

export function parseStoryboard(raw: string): StoryboardDoc {
  const data = JSON.parse(raw) as Partial<StoryboardDoc>;
  return {
    brief_id: String(data.brief_id ?? ""),
    aspect_ratio: String(data.aspect_ratio ?? "9:16"),
    global_style: String(data.global_style ?? ""),
    scenes: Array.isArray(data.scenes) ? data.scenes : [],
  };
}
