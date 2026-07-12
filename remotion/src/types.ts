export type MotionPhase = {
  startFrame: number;
  durationFrames: number;
  fromScale: number;
  toScale: number;
  fromX: number;
  toX: number;
  fromY: number;
  toY: number;
};

export type SceneProps = {
  imagePath: string;
  startFrame: number;
  durationFrames: number;
  motionPhases: MotionPhase[];
};

export type SubtitleSegment = {
  fromFrame: number;
  durationFrames: number;
  text: string;
};

export type Aspect = "9:16" | "16:9";

export type MainVideoProps = {
  scenes: SceneProps[];
  subtitles: SubtitleSegment[];
  audioPath: string;
  aspect: Aspect;
  fps: number;
  totalDurationFrames: number;
  width: number;
  height: number;
  burnInSubtitles?: boolean;
};
