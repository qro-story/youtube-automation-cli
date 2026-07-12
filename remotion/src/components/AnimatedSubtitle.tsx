import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

type Props = { text: string; durationFrames: number };

export const AnimatedSubtitle: React.FC<Props> = ({ text, durationFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isPortrait = height > width;

  // 9:16 세로 화면에선 폰트 크기를 줄이고 화면 폭을 더 잡아야 한국어
  // 자막이 1~2줄 안에 들어옴. 16:9 가로는 기존 64px 유지.
  const fontSize = isPortrait ? 52 : 64;
  const maxWidth = isPortrait ? "92%" : "85%";
  const paddingBottom = isPortrait ? "12%" : "8%";

  const fadeIn = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(
    frame,
    [Math.max(0, durationFrames - 8), durationFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const slideY = interpolate(frame, [0, 8], [12, 0], { extrapolateRight: "clamp" });
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom,
      }}
    >
      <div
        style={{
          maxWidth,
          color: "white",
          fontSize,
          fontWeight: 700,
          lineHeight: 1.25,
          textAlign: "center",
          fontFamily: "system-ui, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
          textShadow:
            "0 0 6px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.85), 0 4px 12px rgba(0,0,0,0.75)",
          opacity,
          transform: `translateY(${slideY}px)`,
          whiteSpace: "pre-wrap",
          wordBreak: "keep-all",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
