export interface ScriptScene {
  index: number;
  label: string;
  duration_s: number;
  visual_hint: string;
  body: string;
}

export interface ScriptDoc {
  title: string;
  scenes: ScriptScene[];
  total_duration_s: number;
}

const SCENE_RE = /^## Scene\s+(\d+)\s+[—-]\s+(.+)$/gm;
const META_RE = /<!--\s*duration_s:\s*([\d.]+),\s*visual_hint:\s*(.*?)\s*-->/;

export function parseScript(markdown: string): ScriptDoc {
  const title = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "Untitled script";
  const matches = [...markdown.matchAll(SCENE_RE)];
  const scenes = matches.map((match, i) => {
    const start = match.index ?? 0;
    const end = matches[i + 1]?.index ?? markdown.length;
    const block = markdown.slice(start, end).trim();
    const meta = block.match(META_RE);
    const body = block.replace(match[0], "").replace(META_RE, "").trim();
    return {
      index: Number(match[1]),
      label: match[2].trim(),
      duration_s: Number(meta?.[1] ?? 0),
      visual_hint: meta?.[2]?.trim() ?? "",
      body,
    };
  });
  return {
    title,
    scenes,
    total_duration_s: scenes.reduce((sum, scene) => sum + scene.duration_s, 0),
  };
}
