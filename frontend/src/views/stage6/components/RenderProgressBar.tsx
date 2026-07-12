interface Props {
  percent: number;
}

export function RenderProgressBar(props: Props) {
  return (
    <div class="render-progress-bar scanline">
      <div style={{ width: `${Math.max(0, Math.min(100, props.percent))}%` }} />
    </div>
  );
}
