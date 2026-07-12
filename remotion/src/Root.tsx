import { Composition } from "remotion";
import { MainVideo } from "./MainVideo";
import type { MainVideoProps } from "./types";

const DEFAULT_PROPS: MainVideoProps = {
  scenes: [],
  subtitles: [],
  audioPath: "",
  aspect: "9:16",
  fps: 30,
  totalDurationFrames: 30,
  width: 1080,
  height: 1920,
  burnInSubtitles: true,
};

export const Root: React.FC = () => {
  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={async ({ defaultProps, props }) => {
          const merged = { ...defaultProps, ...props };
          return {
            durationInFrames: Math.max(1, merged.totalDurationFrames),
            fps: merged.fps,
            width: merged.width,
            height: merged.height,
          };
        }}
      />
    </>
  );
};
