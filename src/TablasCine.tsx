import { loadFont as loadSerif } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as loadSans } from "@remotion/google-fonts/Montserrat";
import { Audio, Video } from "@remotion/media";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const { fontFamily: SERIF } = loadSerif("italic", {
  weights: ["700", "900"],
  subsets: ["latin"],
});
loadSerif("normal", { weights: ["700", "900"], subsets: ["latin"] });
const { fontFamily: SANS } = loadSans("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
});

const HUESO = "#F6EBDA";
const AMBAR = "#F0A64B";
const NEGRO = "#0E0A07";
const SRC = staticFile("tablas.mp4");

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

// La música va a 92.5 BPM; los cortes caen en sus tiempos (en frames a 30 fps).
const VO_OFFSET = 9;
export const CINE_DURATION = 786;

const GRADE = "contrast(1.14) saturate(1.22) sepia(0.14) brightness(1.08)";

const Clip: React.FC<{
  trimBefore: number;
  playbackRate: number;
  zoomTo?: number;
  origin?: string;
  pos?: number;
}> = ({
  trimBefore,
  playbackRate,
  zoomTo = 1.1,
  origin = "50% 50%",
  pos = 0.5,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: NEGRO }}>
      <AbsoluteFill
        style={{ filter: "blur(50px) brightness(0.62) saturate(1.3)", scale: 1.25 }}
      >
        <Video
          src={SRC}
          muted
          trimBefore={trimBefore}
          playbackRate={playbackRate}
          objectFit="cover"
          style={{ width: "100%", height: "100%" }}
        />
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          top: 285,
          left: 0,
          width: 1080,
          height: 1350,
          overflow: "hidden",
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 9%, black 91%, transparent 100%)",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            filter: GRADE,
            transformOrigin: origin,
            scale:
              interpolate(frame, [0, 7], [1.16, 1], {
                ...clamp,
                easing: Easing.bezier(0.16, 1, 0.3, 1),
              }) *
              interpolate(frame, [0, durationInFrames], [1, zoomTo], clamp),
          }}
        >
          <Video
            src={SRC}
            muted
            trimBefore={trimBefore}
            playbackRate={playbackRate}
            style={{
              width: 2400,
              height: 1350,
              translate: `${-(2400 - 1080) * pos}px 0px`,
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ mixBlendMode: "overlay", opacity: 0.22 }}>
      <svg width="1080" height="1920">
        <filter id="grano">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
            seed={frame % 12}
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="1080" height="1920" filter="url(#grano)" />
      </svg>
    </AbsoluteFill>
  );
};

const Look: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        "radial-gradient(ellipse at 50% 48%, transparent 45%, rgba(14,10,7,0.5) 100%), linear-gradient(to bottom, rgba(14,10,7,0.45) 0%, transparent 20%, transparent 55%, rgba(14,10,7,0.6) 80%, rgba(14,10,7,0.72) 100%)",
    }}
  />
);

// Destello cálido tipo fuga de luz, para los cortes importantes.
const Leak: React.FC<{ strength?: number }> = ({ strength = 1 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        mixBlendMode: "screen",
        opacity:
          strength *
          interpolate(frame, [0, 3, durationInFrames], [0, 1, 0], {
            ...clamp,
            easing: Easing.out(Easing.quad),
          }),
        background:
          "radial-gradient(circle at 20% 35%, rgba(255,170,70,0.95) 0%, transparent 55%), radial-gradient(circle at 85% 70%, rgba(255,110,40,0.8) 0%, transparent 50%), rgba(255,225,180,0.35)",
        translate: interpolate(
          frame,
          [0, durationInFrames],
          ["-80px 0px", "120px 0px"],
          clamp,
        ),
        scale: 1.3,
      }}
    />
  );
};

type Word = [text: string, start: number, accent?: boolean];
type Phrase = { lines: Word[][]; end: number };

// Tiempos (s) tomados de la locución generada.
const FRASES: Phrase[] = [
  {
    end: 2.45,
    lines: [
      [["Esto", 0.085], ["era", 0.405]],
      [["madera", 1.325, true], ["cruda.", 1.765, true]],
    ],
  },
  {
    end: 5.0,
    lines: [
      [["Primero,", 2.485], ["grabamos", 3.205]],
      [["tu", 3.685], ["logo", 3.885], ["con", 4.085], ["láser.", 4.245, true]],
    ],
  },
  {
    end: 6.68,
    lines: [[["Después,", 5.045]], [["el", 5.845], ["color…", 6.005, true]]],
  },
  {
    end: 8.68,
    lines: [
      [["a", 6.725], ["mano,", 6.885, true]],
      [["capa", 7.445], ["por", 7.845], ["capa,", 8.085]],
    ],
  },
  {
    end: 10.5,
    lines: [
      [["hasta", 8.725], ["que", 8.965], ["la", 9.085], ["veta", 9.205]],
      [["despierta.", 9.565, true]],
    ],
  },
  {
    end: 11.95,
    lines: [[["Cuidamos", 10.565]], [["cada", 11.045], ["orilla,", 11.365, true]]],
  },
  {
    end: 14.0,
    lines: [
      [["y", 12.005], ["pulimos", 12.085]],
      [["hasta", 12.805], ["que", 13.045], ["brille.", 13.205, true]],
    ],
  },
  { end: 15.0, lines: [[["Y", 14.085], ["así", 14.165], ["queda:", 14.485, true]]] },
  {
    end: 16.32,
    lines: [[["una", 15.045], ["tabla", 15.285]], [["única,", 15.685, true]]],
  },
  {
    end: 17.95,
    lines: [
      [["con", 16.352], ["el", 16.445], ["nombre", 16.565]],
      [["de", 16.885], ["tu", 17.045], ["negocio.", 17.205, true]],
    ],
  },
  {
    end: 20.02,
    lines: [
      [["Hecha", 18.005], ["en", 18.245], ["nuestro", 18.325], ["taller,", 18.605]],
      [["en", 19.205], ["Tepatitlán.", 19.285, true]],
    ],
  },
];

const Caption: React.FC<{ phrase: Phrase; start: number }> = ({
  phrase,
  start,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top: 1190,
        height: 330,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        opacity: interpolate(
          frame,
          [durationInFrames - 4, durationInFrames],
          [1, 0],
          clamp,
        ),
      }}
    >
      {phrase.lines.map((line, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            gap: 22,
            alignItems: "baseline",
            justifyContent: "center",
          }}
        >
          {line.map(([text, t, accent]) => {
            const f = (t - start) * fps;
            return (
              <span
                key={text + t}
                style={{
                  fontFamily: SERIF,
                  fontStyle: accent ? "italic" : "normal",
                  fontWeight: accent ? 900 : 700,
                  fontSize: accent ? 124 : 92,
                  lineHeight: 1.08,
                  color: accent ? AMBAR : HUESO,
                  textShadow: "0 6px 30px rgba(0,0,0,0.75), 0 2px 4px rgba(0,0,0,0.6)",
                  opacity: interpolate(frame, [f, f + 4], [0, 1], clamp),
                  filter: `blur(${interpolate(frame, [f, f + 6], [12, 0], clamp)}px)`,
                  translate: interpolate(
                    frame,
                    [f, f + 9],
                    ["0px 26px", "0px 0px"],
                    { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) },
                  ),
                }}
              >
                {text}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const Paso: React.FC<{ n: string; label: string }> = ({ n, label }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        top: 330,
        left: 64,
        display: "flex",
        alignItems: "center",
        gap: 16,
        fontFamily: SANS,
        color: HUESO,
        fontSize: 30,
        fontWeight: 700,
        letterSpacing: 6,
        textShadow: "0 2px 12px rgba(0,0,0,0.7)",
        opacity: interpolate(frame, [2, 10], [0, 1], clamp),
      }}
    >
      <span style={{ color: AMBAR, fontFamily: SERIF, fontStyle: "italic", fontSize: 44, letterSpacing: 0 }}>
        {n}
      </span>
      <div
        style={{
          height: 2,
          backgroundColor: AMBAR,
          width: interpolate(frame, [2, 16], [0, 56], {
            ...clamp,
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
        }}
      />
      {label}
    </div>
  );
};

const Marca: React.FC = () => (
  <div
    style={{
      position: "absolute",
      top: 210,
      left: 0,
      right: 0,
      textAlign: "center",
      fontFamily: SANS,
      fontWeight: 700,
      fontSize: 26,
      letterSpacing: 12,
      color: "rgba(246,235,218,0.85)",
    }}
  >
    HOUSE LITE
  </div>
);

const Cierre: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: NEGRO }}>
      <AbsoluteFill
        style={{
          filter: "blur(26px) brightness(0.42) saturate(1.3) sepia(0.2)",
          scale: interpolate(frame, [0, 6 * fps], [1.2, 1.35], clamp),
        }}
      >
        <Video
          src={SRC}
          muted
          trimBefore={100 * fps}
          playbackRate={0.35}
          objectFit="cover"
          style={{ width: "100%", height: "100%" }}
        />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          color: HUESO,
          gap: 30,
          paddingBottom: 60,
        }}
      >
        <div
          style={{
            fontFamily: SANS,
            fontWeight: 500,
            fontSize: 34,
            letterSpacing: 8,
            opacity: interpolate(frame, [4, 14], [0, 1], clamp),
          }}
        >
          TABLAS CON EL LOGO DE TU NEGOCIO
        </div>
        <div
          style={{
            fontFamily: SERIF,
            fontWeight: 700,
            fontSize: 150,
            lineHeight: 1,
            opacity: interpolate(frame, [8, 18], [0, 1], clamp),
            translate: interpolate(frame, [8, 26], ["0px 40px", "0px 0px"], {
              ...clamp,
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
          }}
        >
          Hacemos
          <br />
          <span style={{ fontStyle: "italic", fontWeight: 900, color: AMBAR }}>
            la tuya.
          </span>
        </div>
        <div
          style={{
            width: interpolate(frame, [22, 44], [0, 220], {
              ...clamp,
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
            height: 2,
            backgroundColor: AMBAR,
            marginTop: 20,
          }}
        />
        <div
          style={{
            opacity: interpolate(frame, [28, 40], [0, 1], clamp),
            scale: interpolate(frame, [28, 46], [0.92, 1], {
              ...clamp,
              easing: Easing.bezier(0.16, 1, 0.3, 1),
              output: "perceptual-scale",
            }),
          }}
        >
          <div
            style={{
              fontFamily: SANS,
              fontWeight: 700,
              fontSize: 32,
              letterSpacing: 8,
              color: AMBAR,
            }}
          >
            WHATSAPP
          </div>
          <div
            style={{
              fontFamily: SERIF,
              fontWeight: 900,
              fontSize: 112,
              letterSpacing: 2,
              marginTop: 6,
            }}
          >
            378 170 8278
          </div>
        </div>
        <div
          style={{
            fontFamily: SANS,
            fontWeight: 500,
            fontSize: 30,
            letterSpacing: 6,
            marginTop: 30,
            opacity: interpolate(frame, [40, 54], [0, 0.85], clamp),
          }}
        >
          HOUSE LITE · TEPATITLÁN, JALISCO
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const MusicBed: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <Audio
      src={staticFile("musica.mp3")}
      volume={interpolate(
        frame,
        [0, 8, 14, 690, 705, CINE_DURATION - 40, CINE_DURATION],
        [0.5, 0.5, 0.2, 0.2, 0.5, 0.5, 0],
        clamp,
      )}
    />
  );
};

export const TablasCine: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: NEGRO }}>
      {/* Gancho: el resultado, y corte a la madera cruda */}
      <Sequence name="Gancho resultado" durationInFrames={26}>
        <Clip trimBefore={101.2 * fps} playbackRate={1} zoomTo={1.06} />
      </Sequence>
      <Sequence name="Madera cruda" from={26} durationInFrames={59} premountFor={30}>
        <Clip trimBefore={62.4 * fps} playbackRate={1} />
      </Sequence>
      <Sequence name="Láser 1" from={85} durationInFrames={39} premountFor={30}>
        <Clip trimBefore={22.3 * fps} playbackRate={0.8} pos={0.56} origin="50% 55%" zoomTo={1.3} />
        <Paso n="01" label="GRABADO LÁSER" />
      </Sequence>
      <Sequence name="Láser 2" from={124} durationInFrames={38} premountFor={30}>
        <Clip trimBefore={0.1 * fps} playbackRate={1} pos={0.72} zoomTo={1.18} />
        <Paso n="01" label="GRABADO LÁSER" />
      </Sequence>
      <Sequence name="Color" from={162} durationInFrames={39} premountFor={30}>
        <Clip trimBefore={67.2 * fps} playbackRate={1.3} pos={0.8} />
        <Paso n="02" label="COLOR" />
      </Sequence>
      <Sequence name="A mano" from={201} durationInFrames={59} premountFor={30}>
        <Clip trimBefore={1.5 * fps} playbackRate={2.4} pos={0.68} />
        <Paso n="02" label="COLOR" />
      </Sequence>
      <Sequence name="Veta" from={260} durationInFrames={58} premountFor={30}>
        <Clip trimBefore={8 * fps} playbackRate={2} pos={0.62} />
        <Paso n="02" label="COLOR" />
      </Sequence>
      <Sequence name="Orilla" from={318} durationInFrames={58} premountFor={30}>
        <Clip trimBefore={72 * fps} playbackRate={2.4} pos={0.3} />
        <Paso n="03" label="DETALLE" />
      </Sequence>
      <Sequence name="Pulido" from={376} durationInFrames={59} premountFor={30}>
        <Clip trimBefore={80 * fps} playbackRate={2} pos={0.62} />
        <Paso n="04" label="PULIDO" />
      </Sequence>
      <Sequence name="Revelación logo" from={435} durationInFrames={39} premountFor={30}>
        <Clip trimBefore={39.7 * fps} playbackRate={1} zoomTo={1.14} />
      </Sequence>
      <Sequence name="Resultado" from={474} durationInFrames={78} premountFor={30}>
        <Clip trimBefore={100 * fps} playbackRate={0.85} pos={0.42} zoomTo={1.16} />
      </Sequence>
      <Sequence name="Taller" from={552} durationInFrames={58} premountFor={30}>
        <Clip trimBefore={92.7 * fps} playbackRate={1} />
      </Sequence>
      <Sequence name="Cierre" from={610} premountFor={30}>
        <Cierre />
      </Sequence>

      <Look />

      {FRASES.map((p, i) => {
        const start = p.lines[0][0][1];
        const from = Math.round(start * fps) + VO_OFFSET - 2;
        return (
          <Sequence
            key={i}
            name={`Texto ${i + 1}`}
            from={from}
            durationInFrames={Math.round(p.end * fps) + VO_OFFSET - from}
          >
            <Caption phrase={p} start={start - 2 / fps} />
          </Sequence>
        );
      })}

      <Sequence name="Marca" durationInFrames={610}>
        <Marca />
      </Sequence>

      <Sequence name="Destello gancho" from={24} durationInFrames={12}>
        <Leak strength={0.7} />
      </Sequence>
      <Sequence name="Destello color" from={160} durationInFrames={14}>
        <Leak strength={0.6} />
      </Sequence>
      <Sequence name="Destello revelación" from={432} durationInFrames={22}>
        <Leak />
      </Sequence>
      <Sequence name="Destello cierre" from={607} durationInFrames={16}>
        <Leak strength={0.7} />
      </Sequence>

      <Grain />

      <MusicBed />
      <Sequence name="Voz" from={VO_OFFSET}>
        <Audio src={staticFile("voz.mp3")} volume={1} />
      </Sequence>
      {[24, 160, 316, 607].map((f) => (
        <Sequence key={f} name="Whoosh" from={f} durationInFrames={20}>
          <Audio src={staticFile("sfx/whoosh.wav")} volume={0.3} />
        </Sequence>
      ))}
      <Sequence name="Whip revelación" from={430} durationInFrames={30}>
        <Audio src={staticFile("sfx/whip.wav")} volume={0.4} />
      </Sequence>
    </AbsoluteFill>
  );
};
