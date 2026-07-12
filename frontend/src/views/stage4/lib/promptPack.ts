import type { StoryboardDoc, StoryboardScene } from "./parseStoryboard";

export function sceneDescription(scene: StoryboardScene): string {
  return scene.description_ko?.trim() || scene.visual_hint_ko || "";
}

export function buildChatGptImagePrompt(
  doc: Pick<StoryboardDoc, "aspect_ratio" | "global_style">,
  scene: StoryboardScene,
): string {
  const globalStyle = doc.global_style.trim();
  const description = sceneDescription(scene);
  return [
    "Create one image for this YouTube video scene.",
    "",
    `Aspect ratio: ${doc.aspect_ratio || "9:16"}`,
    globalStyle ? `Global visual style: ${globalStyle}` : "",
    "",
    `Scene ${scene.scene_idx}: ${scene.label}`,
    description ? `Scene context in Korean: ${description}` : "",
    "",
    "Image prompt:",
    scene.image_prompt,
    "",
    "Important:",
    "- Keep the global style consistent with the other scenes.",
    "- Generate only this one scene image.",
    "- Do not add captions, subtitles, UI, watermarks, or text overlays unless explicitly requested in the prompt.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export function buildChatGptPromptPack(doc: StoryboardDoc): string {
  const header = [
    "I will generate images for a YouTube video storyboard.",
    "Use the same global style across all scenes.",
    "",
    `Aspect ratio: ${doc.aspect_ratio || "9:16"}`,
    doc.global_style.trim()
      ? `Global visual style: ${doc.global_style.trim()}`
      : "Global visual style: Not specified.",
    "",
    "Copy each scene block into image generation one at a time.",
  ].join("\n");

  const scenes = doc.scenes
    .map((scene) => buildChatGptImagePrompt(doc, scene))
    .join("\n\n---\n\n");

  return `${header}\n\n---\n\n${scenes}`;
}
