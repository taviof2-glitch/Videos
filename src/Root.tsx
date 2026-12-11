import { Composition } from "remotion";
import { MyComposition } from "./Composition";
import { TABLAS_DURATION, TablasReel } from "./TablasReel";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <Composition
        id="TablasManolos"
        component={TablasReel}
        durationInFrames={TABLAS_DURATION}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
