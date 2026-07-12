import { AbsoluteFill, Img, staticFile } from "remotion";

type Props = { imagePath: string };

export const BlurFillBackground: React.FC<Props> = ({ imagePath }) => {
  return (
    <AbsoluteFill style={{ overflow: "hidden", filter: "blur(40px) brightness(0.5)" }}>
      <Img
        src={staticFile(imagePath)}
        style={{
          width: "120%",
          height: "120%",
          objectFit: "cover",
          marginLeft: "-10%",
          marginTop: "-10%",
        }}
      />
    </AbsoluteFill>
  );
};
