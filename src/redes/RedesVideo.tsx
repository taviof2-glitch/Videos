import { Audio } from "@remotion/media";
import { loadFont } from "@remotion/google-fonts/Montserrat";
import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { NewLogoMark } from "../LogoHouseLite";
import { ILLOS } from "./illos";

const { fontFamily } = loadFont("normal", {
  weights: ["500", "700", "800"],
  subsets: ["latin"],
});

const GOLD = "#E4B672";
const BG = "#1D1D1F";
const WHITE = "#FFFFFF";
const WHATSAPP = "#22A85A";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);

export type RedesScene = {
  i?: string;
  k?: string;
  t?: string;
  n: string;
  cta?: boolean;
};

export type RedesVideoProps = {
  id: string;
  scenes: RedesScene[];
  /** Segundo en que empieza cada escena (la primera es 0). */
  starts: number[];
  /** Duración total en segundos. */
  duration: number;
};

const useSeconds = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

/** Ilustración de línea que se dibuja sola. */
const Illustration: React.FC<{ name: string }> = ({ name }) => {
  const t = useSeconds();
  if (name === "hlogo") {
    return (
      <NewLogoMark
        size={760}
        progress={interpolate(t, [0.1, 1.2], [0, 1], clamp)}
      />
    );
  }
  const illo = ILLOS[name];
  const paths = [
    ...illo.w.map((d) => ({ d, color: WHITE })),
    ...illo.g.map((d) => ({ d, color: GOLD })),
  ];
  const step = Math.min(0.14, 0.7 / paths.length);
  return (
    <svg viewBox="0 0 100 100" width={520} height={520}>
      {paths.map((p, index) => {
        const progress = interpolate(
          t,
          [0.1 + index * step, 0.75 + index * step],
          [0, 1],
          { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) },
        );
        return (
          <path
            key={index}
            d={p.d}
            fill="none"
            stroke={p.color}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - progress}
            opacity={progress > 0 ? 1 : 0}
          />
        );
      })}
    </svg>
  );
};

const SceneCard: React.FC<{ scene: RedesScene; seconds: number }> = ({
  scene,
  seconds,
}) => {
  const t = useSeconds();
  return (
    <AbsoluteFill
      style={{
        opacity: interpolate(t, [seconds - 0.2, seconds], [1, 0], clamp),
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 330,
          left: 190,
          width: 700,
          height: 700,
          borderRadius: 350,
          backgroundColor: "rgba(255,255,255,0.05)",
          border: "2px solid rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          scale: interpolate(t, [0, 0.5], [0.9, 1], {
            ...clamp,
            easing: easeOut,
          }),
          opacity: interpolate(t, [0, 0.25], [0, 1], clamp),
        }}
      >
        <Illustration name={scene.i ?? "check"} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 1110,
          left: 80,
          width: 920,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 36,
          opacity: interpolate(t, [0.1, 0.4], [0, 1], clamp),
          translate: interpolate(t, [0.1, 0.6], ["0px 30px", "0px 0px"], {
            ...clamp,
            easing: easeOut,
          }),
        }}
      >
        {scene.k ? (
          <div
            style={{
              fontFamily,
              fontWeight: 800,
              fontSize: 40,
              letterSpacing: 5,
              color: BG,
              backgroundColor: GOLD,
              borderRadius: 999,
              padding: "12px 40px",
            }}
          >
            {scene.k}
          </div>
        ) : null}
        <div
          style={{
            fontFamily,
            fontWeight: 800,
            fontSize: 78,
            lineHeight: 1.14,
            color: WHITE,
            textAlign: "center",
            textWrap: "balance",
          }}
        >
          {scene.t}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const PHONE = ["378", "170", "8278"];

const CtaCard: React.FC = () => {
  const t = useSeconds();
  const rise = (delay: number): React.CSSProperties => ({
    opacity: interpolate(t, [delay, delay + 0.4], [0, 1], clamp),
    translate: interpolate(
      t,
      [delay, delay + 0.6],
      ["0px 30px", "0px 0px"],
      { ...clamp, easing: easeOut },
    ),
  });
  return (
    <AbsoluteFill
      style={{
        fontFamily,
        color: WHITE,
        alignItems: "center",
        textAlign: "center",
        paddingTop: 250,
      }}
    >
      <div style={rise(0)}>
        <NewLogoMark size={400} />
      </div>
      <div style={{ ...rise(0.1), fontWeight: 800, fontSize: 112 }}>
        HOUSE LITE
      </div>
      <div style={{ ...rise(0.2), fontWeight: 500, fontSize: 52, color: GOLD }}>
        Carpintería y muebles a la medida
      </div>
      <div
        style={{
          ...rise(0.35),
          marginTop: 90,
          width: 880,
          borderRadius: 70,
          backgroundColor: WHATSAPP,
          padding: "44px 0 50px",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 54 }}>Cotiza por WhatsApp</div>
        <div
          style={{
            fontWeight: 800,
            fontSize: 112,
            display: "flex",
            justifyContent: "center",
            gap: 30,
          }}
        >
          {PHONE.map((group) => (
            <span key={group}>{group}</span>
          ))}
        </div>
      </div>
      <div
        style={{
          ...rise(0.55),
          marginTop: 70,
          fontWeight: 500,
          fontSize: 46,
          color: "rgba(255,255,255,0.85)",
        }}
      >
        Lunes a sábado · 9:00 a 20:00
      </div>
      <div
        style={{
          ...rise(0.65),
          marginTop: 14,
          fontWeight: 700,
          fontSize: 46,
          color: GOLD,
        }}
      >
        Envío gratis en Tepatitlán
      </div>
    </AbsoluteFill>
  );
};

/** Encabezado de marca + barra de avance tipo historia. */
const Header: React.FC<{ starts: number[]; duration: number }> = ({
  starts,
  duration,
}) => {
  const t = useSeconds();
  const ends = [...starts.slice(1), duration];
  const ctaStart = starts[starts.length - 1];
  return (
    <>
      <div
        style={{
          position: "absolute",
          top: 70,
          left: 60,
          width: 960,
          display: "flex",
          gap: 12,
        }}
      >
        {starts.map((start, index) => (
          <div
            key={start}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: "rgba(255,255,255,0.2)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                backgroundColor: GOLD,
                width: `${interpolate(t, [start, ends[index]], [0, 100], clamp)}%`,
              }}
            />
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          top: 120,
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          fontFamily,
          fontWeight: 800,
          fontSize: 40,
          letterSpacing: 6,
          color: WHITE,
          opacity: interpolate(t, [ctaStart - 0.2, ctaStart], [1, 0], clamp),
        }}
      >
        <NewLogoMark size={110} />
        HOUSE LITE
      </div>
    </>
  );
};

export const RedesVideo: React.FC<RedesVideoProps> = ({
  id,
  scenes,
  starts,
  duration,
}) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      {scenes.map((scene, index) => {
        const seconds = (starts[index + 1] ?? duration) - starts[index];
        return (
          <Sequence
            key={index}
            name={scene.cta ? "Cierre WhatsApp" : (scene.t ?? "Escena")}
            from={Math.round(starts[index] * fps)}
            durationInFrames={Math.round(seconds * fps)}
          >
            {scene.cta ? (
              <CtaCard />
            ) : (
              <SceneCard scene={scene} seconds={seconds} />
            )}
          </Sequence>
        );
      })}
      <Header starts={starts} duration={duration} />
      <Audio src={staticFile(`redes/${id}.mp3`)} />
    </AbsoluteFill>
  );
};
