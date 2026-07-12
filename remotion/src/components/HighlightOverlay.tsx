import { AbsoluteFill } from "remotion";

type Props = {
  // 후속 사이클에서 위치/타이밍/스타일 props 추가
};

/**
 * 강조 오버레이 placeholder. MVP 에서는 사용 안 함.
 * 후속 사이클에서 박스/화살표/하이라이트 모션그래픽 추가 예정.
 */
export const HighlightOverlay: React.FC<Props> = () => {
  return <AbsoluteFill />;
};
