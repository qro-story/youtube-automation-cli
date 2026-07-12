import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { AnimatedSubtitle } from "./components/AnimatedSubtitle";
import { SceneSequence } from "./components/SceneSequence";
import type { MainVideoProps } from "./types";

export const MainVideo: React.FC<MainVideoProps> = ({
  scenes,
  subtitles,
  audioPath,
  aspect,
  burnInSubtitles = true,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {scenes.map((scene, i) => (
        <Sequence
          key={`scene-${i}`}
          from={scene.startFrame}
          durationInFrames={scene.durationFrames}
        >
          <SceneSequence
            scene={scene}
            aspect={aspect}
            isFirst={i === 0}
            isLast={i === scenes.length - 1}
          />
        </Sequence>
      ))}

      {burnInSubtitles &&
        subtitles.map((seg, i) => (
          <Sequence
            key={`sub-${i}`}
            from={seg.fromFrame}
            durationInFrames={seg.durationFrames}
          >
            <AnimatedSubtitle text={seg.text} durationFrames={seg.durationFrames} />
          </Sequence>
        ))}

      {audioPath ? <Audio src={staticFile(audioPath)} /> : null}
    </AbsoluteFill>
  );
};
