import { Composition } from "remotion";
import { MyComposition } from "./Composition";
import { CINE_DURATION, TablasCine } from "./TablasCine";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <Composition
        id="TablasCine"
        component={TablasCine}
        durationInFrames={CINE_DURATION}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
