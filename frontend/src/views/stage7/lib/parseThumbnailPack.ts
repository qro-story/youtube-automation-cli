export interface ThumbnailVariant {
  variant_idx: number;
  concept_label: string;
  filename?: string;
  image_prompt: string;
  cache_hit: boolean;
  elapsed_s?: number;
  error?: string;
}

export interface ThumbnailPack {
  brief_id: string;
  thumbnails: ThumbnailVariant[];
  main_text: string[];
  sub_label: string[];
}

export function parseThumbnailPack(raw: string): ThumbnailPack {
  const data = JSON.parse(raw);
  return {
    brief_id: String(data.brief_id ?? ""),
    thumbnails: data.thumbnails ?? [],
    main_text: data.text_candidates?.main_text ?? [],
    sub_label: data.text_candidates?.sub_label ?? [],
  };
}
