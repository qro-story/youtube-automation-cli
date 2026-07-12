export interface ImageScene {
  scene_idx: number;
  label: string;
  filename: string;
  cache_hit: boolean;
  elapsed_s: number;
  bytes?: number;
  image_prompt?: string;
}

export interface ImageManifest {
  brief_id: string;
  quality: string;
  aspect_ratio: string;
  scene_count: number;
  scenes: ImageScene[];
}

export function parseImageManifest(raw: string): ImageManifest {
  const data = JSON.parse(raw) as Partial<ImageManifest>;
  const scenes = Array.isArray(data.scenes) ? data.scenes : [];
  return {
    brief_id: String(data.brief_id ?? ""),
    quality: String(data.quality ?? "medium"),
    aspect_ratio: String(data.aspect_ratio ?? "9:16"),
    scene_count: Number(data.scene_count ?? scenes.length),
    scenes,
  };
}
