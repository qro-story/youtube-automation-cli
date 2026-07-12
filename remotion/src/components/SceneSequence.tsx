import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { BlurFillBackground } from "./BlurFillBackground";
import { KenBurnsImage } from "./KenBurnsImage";
import type { Aspect, SceneProps } from "../types";

const CROSSFADE_FRAMES = 12;

type Props = {
  scene: SceneProps;
  aspect: Aspect;
  isFirst: boolean;
  isLast: boolean;
};

export const SceneSequence: React.FC<Props> = ({ scene, aspect, isFirst, isLast }) => {
  const frame = useCurrentFrame();
  const local = frame; // Sequence 내부에서 0 부터 시작
  const fadeIn = isFirst
    ? 1
    : interpolate(local, [0, CROSSFADE_FRAMES], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = isLast
    ? 1
    : interpolate(
        local,
        [scene.durationFrames - CROSSFADE_FRAMES, scene.durationFrames],
        [1, 0],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
      );
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill style={{ opacity }}>
      {aspect === "16:9" && <BlurFillBackground imagePath={scene.imagePath} />}
      <KenBurnsImage
        imagePath={scene.imagePath}
        motionPhases={scene.motionPhases}
        fit={aspect === "9:16" ? "cover" : "contain"}
      />
    </AbsoluteFill>
  );
};
