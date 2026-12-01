import { Composition } from "remotion";
import { RedesScene, RedesVideo } from "./RedesVideo";
import timings from "./timings.json";
import videos from "./videos.json";

const FPS = 30;

/** Los 30 vídeos para redes: una composición por guion de videos.json. */
export const RedesCompositions: React.FC = () => {
  return (
    <>
      {(videos as { id: string; scenes: RedesScene[] }[]).map((video) => {
        const timing = (
          timings as Record<string, { starts: number[]; duration: number; voice: boolean }>
        )[video.id];
        return (
          <Composition
            key={video.id}
            id={`Redes-${video.id}`}
            component={RedesVideo}
            durationInFrames={Math.round(timing.duration * FPS)}
            fps={FPS}
            width={1080}
            height={1920}
            defaultProps={{
              id: video.id,
              scenes: video.scenes,
              starts: timing.starts,
              duration: timing.duration,
              voice: timing.voice,
            }}
          />
        );
      })}
    </>
  );
};
