import { loadFont } from "@remotion/google-fonts/Montserrat";
import { Audio, Video } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const { fontFamily } = loadFont("normal", {
  weights: ["600", "800", "900"],
  subsets: ["latin"],
});

// Mismo estilo que el video anterior de House Lite (crema, naranja, píldoras oscuras).
const CREMA = "#F4EDE3";
const NARANJA = "#E2702B";
const OSCURO = "#2A211C";
const VERDE = "#2EAD5B";

const SRC = staticFile("tablas.mp4");
const TRANSICION = 8;

type ShotProps = {
  trimBefore: number;
  playbackRate: number;
  tag: string;
  tagColor?: string;
  title: string;
  accent: string;
  pill: string;
  zoomFrom?: number;
  zoomTo?: number;
};

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

const Title: React.FC<{
  tag: string;
  tagColor: string;
  title: string;
  accent: string;
}> = ({ tag, tagColor, title, accent }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        top: 250,
        left: 0,
        right: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
        fontFamily,
      }}
    >
      <div
        style={{
          backgroundColor: tagColor,
          color: "white",
          fontWeight: 800,
          fontSize: 30,
          letterSpacing: 2,
          padding: "8px 22px",
          borderRadius: 999,
          scale: interpolate(frame, [0, 10], [0.6, 1], {
            ...clamp,
            easing: Easing.spring({ damping: 12 }),
            output: "perceptual-scale",
          }),
          opacity: interpolate(frame, [0, 4], [0, 1], clamp),
        }}
      >
        {tag}
      </div>
      <div
        style={{
          textAlign: "center",
          fontWeight: 900,
          fontSize: 84,
          lineHeight: 1.02,
          color: OSCURO,
          letterSpacing: -1,
          translate: interpolate(frame, [2, 14], ["0px 40px", "0px 0px"], {
            ...clamp,
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
          opacity: interpolate(frame, [2, 8], [0, 1], clamp),
        }}
      >
        {title}
        <br />
        <span style={{ color: NARANJA }}>{accent}</span>
      </div>
    </div>
  );
};

const Pill: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        top: 1545,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          fontFamily,
          backgroundColor: OSCURO,
          color: "white",
          fontWeight: 800,
          fontSize: 44,
          padding: "18px 36px",
          borderRadius: 22,
          maxWidth: 900,
          textAlign: "center",
          translate: interpolate(frame, [6, 16], ["0px 30px", "0px 0px"], {
            ...clamp,
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
          opacity: interpolate(frame, [6, 12], [0, 1], clamp),
        }}
      >
        {text}
      </div>
    </div>
  );
};

const Card: React.FC<{
  trimBefore: number;
  playbackRate: number;
  zoomFrom: number;
  zoomTo: number;
}> = ({ trimBefore, playbackRate, zoomFrom, zoomTo }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        top: 520,
        left: 40,
        width: 1000,
        height: 980,
        borderRadius: 40,
        overflow: "hidden",
        boxShadow: "0 30px 60px rgba(42,33,28,0.25)",
        backgroundColor: OSCURO,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          scale: interpolate(frame, [0, durationInFrames], [zoomFrom, zoomTo], {
            ...clamp,
          }),
          filter: "saturate(1.18) contrast(1.06) brightness(1.03)",
        }}
      >
        <Video
          src={SRC}
          muted
          trimBefore={trimBefore}
          playbackRate={playbackRate}
          objectFit="cover"
          style={{ width: "100%", height: "100%" }}
        />
      </div>
      <div
        style={{
          position: "absolute",
          top: 26,
          right: 26,
          fontFamily,
          fontWeight: 900,
          fontSize: 26,
          letterSpacing: 3,
          color: "white",
          backgroundColor: "rgba(42,33,28,0.55)",
          padding: "8px 16px",
          borderRadius: 12,
        }}
      >
        HOUSE LITE
      </div>
    </div>
  );
};

const Shot: React.FC<ShotProps> = ({
  trimBefore,
  playbackRate,
  tag,
  tagColor = NARANJA,
  title,
  accent,
  pill,
  zoomFrom = 1.05,
  zoomTo = 1.18,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: CREMA }}>
      <Card
        trimBefore={trimBefore}
        playbackRate={playbackRate}
        zoomFrom={zoomFrom}
        zoomTo={zoomTo}
      />
      <Title tag={tag} tagColor={tagColor} title={title} accent={accent} />
      <Pill text={pill} />
    </AbsoluteFill>
  );
};

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: CREMA,
        fontFamily,
        alignItems: "center",
        justifyContent: "center",
        gap: 40,
        padding: 80,
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontWeight: 900,
          fontSize: 92,
          lineHeight: 1.02,
          color: OSCURO,
          letterSpacing: -1,
          translate: interpolate(frame, [0, 14], ["0px 50px", "0px 0px"], {
            ...clamp,
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
          opacity: interpolate(frame, [0, 8], [0, 1], clamp),
        }}
      >
        ¿TABLAS CON EL
        <br />
        <span style={{ color: NARANJA }}>LOGO DE TU NEGOCIO?</span>
      </div>
      <div
        style={{
          fontWeight: 600,
          fontSize: 44,
          color: OSCURO,
          opacity: interpolate(frame, [8, 16], [0, 1], clamp),
        }}
      >
        Las hacemos en nuestro taller de Tepatitlán
      </div>
      <div
        style={{
          marginTop: 30,
          backgroundColor: VERDE,
          color: "white",
          borderRadius: 32,
          padding: "30px 56px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
          scale: interpolate(
            frame,
            [14, 26, 2 * fps, 2.4 * fps, 2.8 * fps],
            [0.5, 1, 1, 1.06, 1],
            {
              ...clamp,
              easing: Easing.spring({ damping: 14 }),
              output: "perceptual-scale",
            },
          ),
          opacity: interpolate(frame, [14, 20], [0, 1], clamp),
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 40 }}>Cotiza por WhatsApp</div>
        <div style={{ fontWeight: 900, fontSize: 78, letterSpacing: 1 }}>
          378 170 8278
        </div>
      </div>
      <div
        style={{
          marginTop: 30,
          fontWeight: 900,
          fontSize: 34,
          letterSpacing: 4,
          color: OSCURO,
          opacity: interpolate(frame, [22, 30], [0, 1], clamp),
        }}
      >
        HOUSE LITE
        <div
          style={{
            fontWeight: 600,
            fontSize: 28,
            letterSpacing: 1,
            color: NARANJA,
          }}
        >
          Carpintería y muebles · Grabado láser
        </div>
      </div>
    </AbsoluteFill>
  );
};

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        top: 200,
        left: 160,
        width: 760,
        height: 8,
        borderRadius: 8,
        backgroundColor: "rgba(42,33,28,0.12)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          height: "100%",
          backgroundColor: NARANJA,
          width: `${interpolate(frame, [0, durationInFrames], [0, 100], clamp)}%`,
        }}
      />
    </div>
  );
};

// Duraciones en frames (30 fps)
const D = {
  hook: 60,
  antes: 60,
  color: 90,
  cambio: 90,
  logo: 90,
  vuelta: 84,
  brillo: 105,
  final: 90,
  cierre: 120,
};
export const TABLAS_DURATION =
  Object.values(D).reduce((a, b) => a + b, 0) - 8 * TRANSICION;

export const TablasReel: React.FC = () => {
  const { fps } = useVideoConfig();
  const t = linearTiming({ durationInFrames: TRANSICION });
  const cuts: number[] = [];
  let acc = 0;
  for (const d of Object.values(D).slice(0, -1)) {
    acc += d - TRANSICION;
    cuts.push(acc);
  }

  return (
    <AbsoluteFill style={{ backgroundColor: CREMA }}>
      <TransitionSeries name="Tomas">
        <TransitionSeries.Sequence name="Gancho" durationInFrames={D.hook}>
          <Shot
            trimBefore={100.3 * fps}
            playbackRate={1}
            tag="MIRA ESTO"
            title="DE MADERA CRUDA"
            accent="A ESTO"
            pill="Tabla para pizza con logo grabado"
            zoomFrom={1.25}
            zoomTo={1.08}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-right" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Antes" durationInFrames={D.antes}>
          <Shot
            trimBefore={22.6 * fps}
            playbackRate={1}
            tag="EL ANTES"
            title="ASÍ SALE"
            accent="DEL LÁSER"
            pill="Madera natural, recién grabada"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-right" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Color" durationInFrames={D.color}>
          <Shot
            trimBefore={0.5 * fps}
            playbackRate={2}
            tag="EL PROCESO"
            title="PRIMERO,"
            accent="EL COLOR"
            pill="Se aplica a mano, capa por capa"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Cambio" durationInFrames={D.cambio}>
          <Shot
            trimBefore={65.5 * fps}
            playbackRate={2}
            tag="EL PROCESO"
            title="MIRA CÓMO"
            accent="CAMBIA"
            pill="La veta de la madera se despierta"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-right" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Logo" durationInFrames={D.logo}>
          <Shot
            trimBefore={39.5 * fps}
            playbackRate={2}
            tag="PERSONALIZADO"
            title="TU LOGO,"
            accent="GRABADO"
            pill="Grabado láser en nuestro taller"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-right" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Vuelta" durationInFrames={D.vuelta}>
          <Shot
            trimBefore={47.5 * fps}
            playbackRate={2}
            tag="DETALLES"
            title="ACABADO"
            accent="PAREJO"
            pill="Cuidamos cada orilla"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Brillo" durationInFrames={D.brillo}>
          <Shot
            trimBefore={79.5 * fps}
            playbackRate={2.5}
            tag="EL TOQUE FINAL"
            title="PULIR HASTA"
            accent="QUE BRILLE"
            pill="Trabajo artesanal, pieza por pieza"
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-right" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Resultado" durationInFrames={D.final}>
          <Shot
            trimBefore={99.3 * fps}
            playbackRate={1}
            tag="RESULTADO"
            tagColor={VERDE}
            title="LISTA PARA"
            accent="ENTREGAR"
            pill="Ideal para pizzerías y restaurantes"
            zoomFrom={1.02}
            zoomTo={1.2}
          />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={t}
        />
        <TransitionSeries.Sequence name="Cierre" durationInFrames={D.cierre}>
          <EndCard />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      <Sequence name="Barra de progreso" durationInFrames={cuts[cuts.length - 1]}>
        <ProgressBar />
      </Sequence>

      {cuts.map((c, i) => (
        <Sequence key={c} name={`Whoosh ${i + 1}`} from={c - 4} durationInFrames={20}>
          <Audio
            src={staticFile(i === cuts.length - 1 ? "sfx/whip.wav" : "sfx/whoosh.wav")}
            volume={0.55}
          />
        </Sequence>
      ))}
      <Sequence
        name="Ding resultado"
        from={cuts[cuts.length - 2] + 4}
        durationInFrames={2 * fps}
      >
        <Audio src={staticFile("sfx/ding.wav")} volume={0.35} />
      </Sequence>
    </AbsoluteFill>
  );
};
