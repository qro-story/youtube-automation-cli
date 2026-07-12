export interface RenderProgressState {
  percent: number;
  currentPhase: string;
  message: string;
}

export function parseRenderEvent(
  ev: Record<string, unknown>,
): RenderProgressState {
  const percent =
    typeof ev.scene === "number" && ev.total === 100 ? ev.scene : 0;
  return {
    percent,
    currentPhase: percent > 0 ? "rendering_frames" : "prepare_props",
    message: String(ev.message ?? ""),
  };
}
