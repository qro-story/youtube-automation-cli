import { parseScript } from "./parseScript";

export function replaceSceneMeta(
  markdown: string,
  sceneIndex: number,
  durationS: number,
  visualHint: string,
): string {
  const doc = parseScript(markdown);
  if (!doc.scenes.some((scene) => scene.index === sceneIndex)) return markdown;
  const sceneHeader = new RegExp(
    `(## Scene\\s+${sceneIndex}\\s+[—-].*\\n)(<!--.*?-->\\n)?`,
  );
  return markdown.replace(
    sceneHeader,
    `$1<!-- duration_s: ${durationS}, visual_hint: ${visualHint} -->\n`,
  );
}
