import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import type { MotionPhase } from "../types";

type Props = {
  imagePath: string;
  motionPhases: MotionPhase[];
  fit?: "cover" | "contain";
};

function findActivePhase(frame: number, phases: MotionPhase[]): MotionPhase {
  for (const p of phases) {
    if (frame >= p.startFrame && frame < p.startFrame + p.durationFrames) {
      return p;
    }
  }
  return phases[phases.length - 1] ?? phases[0];
}

export const KenBurnsImage: React.FC<Props> = ({ imagePath, motionPhases, fit = "cover" }) => {
  const frame = useCurrentFrame();
  const phase = findActivePhase(frame, motionPhases);
  const local = frame - phase.startFrame;
  const last = phase.startFrame + phase.durationFrames;

  const scale = interpolate(frame, [phase.startFrame, last], [phase.fromScale, phase.toScale], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const tx = interpolate(frame, [phase.startFrame, last], [phase.fromX, phase.toX], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const ty = interpolate(frame, [phase.startFrame, last], [phase.fromY, phase.toY], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={staticFile(imagePath)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit,
          transform: `scale(${scale}) translate(${tx}px, ${ty}px)`,
          transformOrigin: "center center",
        }}
      />
    </AbsoluteFill>
  );
};
