import { Audio } from "@remotion/media";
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
import { C, fontFamily } from "./theme";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);

export type RedesScene = {
  /** Etiqueta de la pastilla superior. */
  k?: string;
  /** Título: `|` separa líneas y `*` marca la línea naranja. */
  t?: string;
  /** Texto de la pastilla oscura inferior. */
  c?: string;
  /** Clave de la ilustración en ILLOS. */
  i?: string;
  /** Narración. */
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
  /** Si existe public/redes/<id>.mp3. */
  voice: boolean;
};

const useSeconds = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

const SceneCard: React.FC<{
  scene: RedesScene;
  index: number;
  count: number;
  seconds: number;
}> = ({ scene, index, count, seconds }) => {
  const t = useSeconds();
  const Illo = ILLOS[scene.i ?? "check"];
  const hook = index === 0;
  const chipColor = hook ? C.red : index === count - 1 ? C.green : C.orange;
  const lines = (scene.t ?? "").split("|");
  return (
    <AbsoluteFill
      style={{
        fontFamily,
        opacity: interpolate(t, [seconds - 0.18, seconds], [1, 0], clamp),
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 150,
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 34,
        }}
      >
        <div
          style={{
            fontWeight: 800,
            fontSize: hook ? 76 : 40,
            letterSpacing: hook ? 0 : 2,
            color: C.white,
            backgroundColor: chipColor,
            borderRadius: hook ? 28 : 999,
            padding: hook ? "14px 44px" : "12px 36px",
            scale: interpolate(t, [0, 0.35], [0.6, 1], {
              ...clamp,
              easing: Easing.out(Easing.back(1.8)),
            }),
            opacity: interpolate(t, [0, 0.15], [0, 1], clamp),
          }}
        >
          {scene.k}
        </div>
        <div
          style={{
            fontWeight: 800,
            fontSize: lines.some((l) => l.length > 18) ? 68 : 78,
            lineHeight: 1.12,
            textAlign: "center",
            textTransform: "uppercase",
            color: C.ink,
            opacity: interpolate(t, [0.08, 0.35], [0, 1], clamp),
            translate: interpolate(t, [0.08, 0.5], ["0px 26px", "0px 0px"], {
              ...clamp,
              easing: easeOut,
            }),
          }}
        >
          {lines.map((line) => (
            <div
              key={line}
              style={{ color: line.startsWith("*") ? C.orange : C.ink }}
            >
              {line.replace(/\*/g, "")}
            </div>
          ))}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: 90,
          top: 570,
          width: 900,
          height: 660,
          backgroundColor: C.wall,
          overflow: "hidden",
        }}
      >
        <svg viewBox="0 0 900 660" width={900} height={660}>
          <Illo />
        </svg>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 1230,
          width: 900,
          height: 40,
          backgroundColor: C.floor,
        }}
      />

      {scene.c ? (
        <div
          style={{
            position: "absolute",
            top: 1330,
            width: "100%",
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              maxWidth: 860,
              fontWeight: 600,
              fontSize: 50,
              lineHeight: 1.25,
              textAlign: "center",
              textWrap: "balance",
              color: C.white,
              backgroundColor: C.ink,
              borderRadius: 26,
              padding: "26px 44px",
              opacity: interpolate(t, [0.45, 0.7], [0, 1], clamp),
              scale: interpolate(t, [0.45, 0.8], [0.9, 1], {
                ...clamp,
                easing: easeOut,
              }),
            }}
          >
            {scene.c}
          </div>
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          top: 1700,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 26,
        }}
      >
        {Array.from({ length: count }, (_, dot) => (
          <div
            key={dot}
            style={{
              width: dot === index ? 22 : 14,
              height: dot === index ? 22 : 14,
              borderRadius: 11,
              backgroundColor: dot <= index ? C.orange : "#D5C9BC",
            }}
          />
        ))}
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
        color: C.white,
        backgroundColor: C.ink,
        alignItems: "center",
        textAlign: "center",
        paddingTop: 200,
        opacity: interpolate(t, [0, 0.2], [0, 1], clamp),
      }}
    >
      <div style={rise(0)}>
        <NewLogoMark size={330} />
      </div>
      <div style={{ ...rise(0.1), fontWeight: 800, fontSize: 116 }}>
        HOUSE LITE
      </div>
      <div
        style={{
          ...rise(0.2),
          fontWeight: 700,
          fontSize: 50,
          color: C.logoGold,
        }}
      >
        Carpintería y muebles
      </div>
      <div
        style={{
          ...rise(0.3),
          width: 200,
          height: 8,
          borderRadius: 4,
          backgroundColor: C.orange,
          marginTop: 50,
        }}
      />
      <div
        style={{ ...rise(0.35), marginTop: 50, fontWeight: 700, fontSize: 48 }}
      >
        Diseñamos y fabricamos a la medida
      </div>
      <div
        style={{
          ...rise(0.4),
          marginTop: 12,
          fontWeight: 600,
          fontSize: 42,
          color: "rgba(255,255,255,0.8)",
        }}
      >
        Hecho en nuestro taller de Tepatitlán
      </div>
      <div
        style={{
          ...rise(0.5),
          marginTop: 70,
          width: 880,
          borderRadius: 60,
          backgroundColor: C.green,
          padding: "40px 0 46px",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 52 }}>Cotiza por WhatsApp</div>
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
          ...rise(0.65),
          marginTop: 60,
          fontWeight: 600,
          fontSize: 44,
          color: "rgba(255,255,255,0.85)",
        }}
      >
        Lunes a sábado · 9:00 a 20:00
      </div>
      <div
        style={{
          ...rise(0.75),
          marginTop: 14,
          fontWeight: 700,
          fontSize: 46,
          color: C.orange,
        }}
      >
        Envío gratis en Tepatitlán
      </div>
    </AbsoluteFill>
  );
};

export const RedesVideo: React.FC<RedesVideoProps> = ({
  id,
  scenes,
  starts,
  duration,
  voice,
}) => {
  const { fps } = useVideoConfig();
  const count = scenes.filter((scene) => !scene.cta).length;
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      {scenes.map((scene, index) => {
        const from = Math.round(starts[index] * fps);
        const to = Math.round((starts[index + 1] ?? duration) * fps);
        return (
          <Sequence
            key={index}
            name={scene.cta ? "Cierre WhatsApp" : (scene.t ?? "Escena")}
            from={from}
            durationInFrames={to - from}
          >
            {scene.cta ? (
              <CtaCard />
            ) : (
              <SceneCard
                scene={scene}
                index={index}
                count={count}
                seconds={(to - from) / fps}
              />
            )}
          </Sequence>
        );
      })}
      {voice ? <Audio src={staticFile(`redes/${id}.mp3`)} /> : null}
    </AbsoluteFill>
  );
};
