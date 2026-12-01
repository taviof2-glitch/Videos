import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, fontFamily } from "./theme";

// Ilustraciones planas en un lienzo de 900x660. El piso está en y = 660.
const H = 660;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Avance 0→1 que empieza en el paso `d` (cada paso son 0.14 s). */
const useA = (d = 0, dur = 0.5, easing: (n: number) => number = easeOut) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = 0.12 + d * 0.14;
  return interpolate(frame / fps, [start, start + dur], [0, 1], {
    ...clamp,
    easing,
  });
};

type Kind = "up" | "pop" | "fade" | "left" | "right" | "down";
type Kids = { children?: React.ReactNode };

/** Entrada animada de un grupo. */
const P: React.FC<Kids & { d?: number; k?: Kind; o?: [number, number] }> = ({
  d = 0,
  k = "up",
  o = [450, 330],
  children,
}) => {
  const p = useA(d, 0.5, k === "pop" ? Easing.out(Easing.back(1.7)) : easeOut);
  const fade = useA(d, 0.2, (n) => n);
  const off = (1 - p) * 60;
  const tr =
    k === "up"
      ? `translate(0 ${off})`
      : k === "down"
        ? `translate(0 ${-off})`
        : k === "left"
          ? `translate(${-off} 0)`
          : k === "right"
            ? `translate(${off} 0)`
            : k === "pop"
              ? `translate(${o[0]} ${o[1]}) scale(${0.4 + 0.6 * p}) translate(${-o[0]} ${-o[1]})`
              : undefined;
  return (
    <g transform={tr} opacity={fade}>
      {children}
    </g>
  );
};

const T: React.FC<
  Kids & { x: number; y: number; s?: number; fill?: string; a?: "start" | "middle" | "end"; w?: number }
> = ({ x, y, s = 40, fill = C.ink, a = "middle", w = 800, children }) => (
  <text x={x} y={y} fontFamily={fontFamily} fontWeight={w} fontSize={s} fill={fill} textAnchor={a}>
    {children}
  </text>
);

const Check: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 62 }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={C.green} />
    <path
      d={`M${x - r * 0.42} ${y + r * 0.02}l${r * 0.28} ${r * 0.3} ${r * 0.52}-${r * 0.6}`}
      fill="none"
      stroke={C.white}
      strokeWidth={r * 0.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>
);

const Cross: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 62 }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={C.red} />
    <path
      d={`M${x - r * 0.33} ${y - r * 0.33}l${r * 0.66} ${r * 0.66}M${x + r * 0.33} ${y - r * 0.33}l-${r * 0.66} ${r * 0.66}`}
      stroke={C.white}
      strokeWidth={r * 0.2}
      strokeLinecap="round"
    />
  </g>
);

const Q: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 58 }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={C.orange} />
    <T x={x} y={y + r * 0.42} s={r * 1.2} fill={C.white}>
      ?
    </T>
  </g>
);

/** Cota con remates y etiqueta. */
const Dim: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  color?: string;
  s?: number;
}> = ({ x1, y1, x2, y2, label, color = C.orange, s = 48 }) => {
  const vertical = Math.abs(x2 - x1) < 1;
  return (
    <g stroke={color} strokeWidth={6} strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      {vertical ? (
        <>
          <line x1={x1 - 16} y1={y1} x2={x1 + 16} y2={y1} />
          <line x1={x2 - 16} y1={y2} x2={x2 + 16} y2={y2} />
        </>
      ) : (
        <>
          <line x1={x1} y1={y1 - 16} x2={x1} y2={y1 + 16} />
          <line x1={x2} y1={y2 - 16} x2={x2} y2={y2 + 16} />
        </>
      )}
      {label ? (
        <g stroke="none">
          {vertical ? (
            <T x={x1 + 26} y={(y1 + y2) / 2 + s * 0.35} s={s} fill={color} a="start">
              {label}
            </T>
          ) : (
            <T x={(x1 + x2) / 2} y={y1 - 22} s={s} fill={color}>
              {label}
            </T>
          )}
        </g>
      ) : null}
    </g>
  );
};

type CabProps = {
  x: number;
  y: number;
  w: number;
  h: number;
  n?: number;
  dr?: number;
  hp?: "top" | "bottom" | "mid";
  hd?: "bar" | "none" | "groove";
  fill?: string;
};

/** Mueble con `n` puertas o `dr` cajones por módulo. */
const Cab: React.FC<CabProps> = ({ x, y, w, h, n = 1, dr = 0, hp = "top", hd = "bar", fill = C.cab }) => {
  const dw = w / n;
  const rows = dr || 1;
  const dh = h / rows;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={fill} />
      {range(n).map((i) => (
        <g key={i}>
          {i > 0 ? (
            <line x1={x + i * dw} y1={y} x2={x + i * dw} y2={y + h} stroke={C.cabLine} strokeWidth={4} />
          ) : null}
          {range(rows).map((j) => {
            const hy = dr ? y + j * dh + 20 : hp === "top" ? y + 22 : hp === "bottom" ? y + h - 30 : y + h / 2;
            return (
              <g key={j}>
                {j > 0 ? (
                  <line x1={x + i * dw} x2={x + (i + 1) * dw} y1={y + j * dh} y2={y + j * dh} stroke={C.cabLine} strokeWidth={4} />
                ) : null}
                {hd === "bar" ? (
                  <rect x={x + i * dw + dw / 2 - 24} y={hy} width={48} height={9} rx={4.5} fill={C.gold} />
                ) : hd === "groove" ? (
                  <rect x={x + i * dw + 3} y={y + j * dh} width={dw - 6} height={14} fill={C.cabLine} />
                ) : null}
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
};

type RowProps = { x: number; w: number; n?: number; dr?: number; hd?: CabProps["hd"]; zoclo?: boolean; zc?: string };

/** Mueble bajo de cocina con cubierta y zoclo. */
const Base: React.FC<RowProps> = ({ x, w, n = 3, dr = 0, hd = "bar", zoclo = true, zc = C.cabLine }) => (
  <g>
    <Cab x={x} y={H - 250} w={w} h={zoclo ? 220 : 250} n={n} dr={dr} hd={hd} />
    {zoclo ? <rect x={x + 12} y={H - 30} width={w - 24} height={30} fill={zc} /> : null}
    <rect x={x - 8} y={H - 266} width={w + 16} height={16} fill={C.top} stroke={C.topLine} strokeWidth={2} />
  </g>
);

const Upper: React.FC<{ x: number; w: number; n?: number; y?: number; h?: number }> = ({ x, w, n = 3, y = 70, h = 170 }) => (
  <Cab x={x} y={y} w={w} h={h} n={n} hp="bottom" />
);

const Kit: React.FC<Kids & { upY?: number }> = ({ upY = 70, children }) => (
  <g>
    <P d={0}>
      <Base x={90} w={720} n={4} />
    </P>
    <P d={2} k="down">
      <Upper x={90} w={720} n={4} y={upY} />
    </P>
    {children}
  </g>
);

const Fridge: React.FC<{ x: number; w?: number; h?: number }> = ({ x, w = 170, h = 440 }) => (
  <g>
    <rect x={x} y={H - h} width={w} height={h} rx={10} fill={C.steel} stroke={C.steelDark} strokeWidth={3} />
    <line x1={x} x2={x + w} y1={H - h * 0.64} y2={H - h * 0.64} stroke={C.steelDark} strokeWidth={4} />
    <rect x={x + 14} y={H - h * 0.64 - 70} width={9} height={52} rx={4} fill={C.steelDark} />
    <rect x={x + 14} y={H - h * 0.64 + 20} width={9} height={90} rx={4} fill={C.steelDark} />
  </g>
);

const Stove: React.FC<{ x: number; w?: number }> = ({ x, w = 170 }) => (
  <g>
    <rect x={x} y={H - 262} width={w} height={262} fill={C.steel} stroke={C.steelDark} strokeWidth={3} />
    <rect x={x} y={H - 262} width={w} height={46} fill={C.cab} />
    {range(4).map((i) => (
      <circle key={i} cx={x + 26 + (i * (w - 52)) / 3} cy={H - 239} r={9} fill={C.steel} />
    ))}
    <rect x={x + 18} y={H - 190} width={w - 36} height={120} rx={8} fill={C.cab} />
    <rect x={x + 30} y={H - 206} width={w - 60} height={8} rx={4} fill={C.steelDark} />
    <rect x={x + 16} y={H - 276} width={50} height={14} rx={4} fill={C.cabLine} />
    <rect x={x + w - 66} y={H - 276} width={50} height={14} rx={4} fill={C.cabLine} />
  </g>
);

const Micro: React.FC<{ x: number; y: number; w?: number; h?: number }> = ({ x, y, w = 180, h = 104 }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={8} fill={C.steel} stroke={C.steelDark} strokeWidth={3} />
    <rect x={x + 12} y={y + 12} width={w * 0.66} height={h - 24} rx={5} fill={C.cab} />
    {range(3).map((i) => (
      <circle key={i} cx={x + w * 0.86} cy={y + 26 + i * 24} r={7} fill={C.steelDark} />
    ))}
  </g>
);

const Oven: React.FC<{ x: number; y: number; w?: number; h?: number }> = ({ x, y, w = 180, h = 150 }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={8} fill={C.steel} stroke={C.steelDark} strokeWidth={3} />
    <rect x={x + 14} y={y + 44} width={w - 28} height={h - 58} rx={6} fill={C.cab} />
    <rect x={x + 24} y={y + 24} width={w - 48} height={8} rx={4} fill={C.steelDark} />
  </g>
);

const Sink: React.FC<{ x: number }> = ({ x }) => (
  <g>
    <rect x={x} y={H - 250} width={150} height={60} rx={10} fill={C.steel} stroke={C.steelDark} strokeWidth={3} />
    <path d={`M${x + 75} ${H - 266}v-70a34 34 0 0 1 68 0v14`} fill="none" stroke={C.steelDark} strokeWidth={14} strokeLinecap="round" />
  </g>
);

const Stool: React.FC<{ x: number; h?: number }> = ({ x, h = 190 }) => (
  <g>
    <rect x={x - 42} y={H - h} width={84} height={22} rx={10} fill={C.wood} />
    <path d={`M${x - 28} ${H - h + 22}l-12 ${h - 22}M${x + 28} ${H - h + 22}l12 ${h - 22}M${x - 34} ${H - 70}h68`} stroke={C.ink} strokeWidth={9} strokeLinecap="round" fill="none" />
  </g>
);

const Tape: React.FC<{ x: number; y: number; w: number }> = ({ x, y, w }) => (
  <g>
    <rect x={x + 40} y={y + 10} width={w - 40} height={30} fill={C.yellow} stroke="#B8930F" strokeWidth={2} />
    {range(Math.floor((w - 50) / 14)).map((i) => (
      <line key={i} x1={x + 54 + i * 14} x2={x + 54 + i * 14} y1={y + 10} y2={y + (i % 5 === 0 ? 30 : 22)} stroke={C.ink} strokeWidth={2} />
    ))}
    <rect x={x} y={y - 12} width={56} height={74} rx={12} fill={C.yellow} stroke="#B8930F" strokeWidth={4} />
  </g>
);

const Sparkle: React.FC<{ x: number; y: number; r?: number; fill?: string }> = ({ x, y, r = 30, fill = C.orange }) => (
  <path
    d={`M${x} ${y - r}l${r * 0.24} ${r * 0.76} ${r * 0.76} ${r * 0.24}-${r * 0.76} ${r * 0.24}-${r * 0.24} ${r * 0.76}-${r * 0.24}-${r * 0.76}-${r * 0.76}-${r * 0.24} ${r * 0.76}-${r * 0.24}z`}
    fill={fill}
  />
);

const Drop: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 20 }) => (
  <path d={`M${x} ${y - r * 1.6}c${r * 0.9} ${r * 1.1} ${r} ${r * 1.5} ${r} ${r * 1.9}a${r} ${r} 0 0 1-${r * 2} 0c0-${r * 0.4} ${r * 0.1}-${r * 0.8} ${r}-${r * 1.9}z`} fill={C.blue} />
);

// ---------- Iconos grandes ----------

const Truck = () => (
  <g>
    <P d={0} k="left">
      <rect x={140} y={250} width={400} height={280} rx={14} fill={C.cab} />
      <path d={`M540 340h130l90 100v90H540z`} fill={C.orange} />
      <path d={`M570 366h86l56 66H570z`} fill={C.top} />
      <circle cx={260} cy={540} r={56} fill={C.ink} />
      <circle cx={260} cy={540} r={22} fill={C.steel} />
      <circle cx={650} cy={540} r={56} fill={C.ink} />
      <circle cx={650} cy={540} r={22} fill={C.steel} />
      <T x={340} y={410} s={48} fill={C.white}>
        ENVÍO
      </T>
    </P>
    <P d={4} k="pop" o={[640, 170]}>
      <rect x={520} y={120} width={250} height={100} rx={50} fill={C.green} />
      <T x={645} y={188} s={54} fill={C.white}>
        GRATIS
      </T>
    </P>
  </g>
);

const Shield = () => (
  <g>
    <P d={0} k="pop">
      <path d="M450 80l230 76v170c0 150-100 250-230 310-130-60-230-160-230-310V156z" fill={C.orange} />
      <path d="M450 130l180 60v140c0 116-78 196-180 246-102-50-180-130-180-246V190z" fill={C.top} />
    </P>
    <P d={4} k="pop" o={[450, 350]}>
      <Check x={450} y={350} r={110} />
    </P>
  </g>
);

const Clock = () => {
  const p = useA(2, 1.4);
  return (
    <g>
      <P d={0} k="pop">
        <circle cx={450} cy={330} r={250} fill={C.cab} />
        <circle cx={450} cy={330} r={212} fill={C.top} />
        {range(12).map((i) => (
          <line key={i} x1={450} y1={140} x2={450} y2={i % 3 === 0 ? 176 : 160} stroke={C.ink} strokeWidth={10} strokeLinecap="round" transform={`rotate(${i * 30} 450 330)`} />
        ))}
        <line x1={450} y1={330} x2={450} y2={220} stroke={C.ink} strokeWidth={18} strokeLinecap="round" transform={`rotate(${-90 + p * 0} 450 330)`} />
        <line x1={450} y1={330} x2={450} y2={170} stroke={C.orange} strokeWidth={12} strokeLinecap="round" transform={`rotate(${p * 360} 450 330)`} />
        <circle cx={450} cy={330} r={18} fill={C.ink} />
      </P>
    </g>
  );
};

const Calendar: React.FC<{ head?: string; big?: string }> = ({ head, big }) => {
  const days = ["L", "M", "M", "J", "V", "S", "D"];
  return (
    <g>
      <P d={0} k="pop">
        <rect x={150} y={110} width={600} height={470} rx={28} fill={C.top} stroke={C.topLine} strokeWidth={4} />
        <path d="M150 220V138a28 28 0 0 1 28-28h544a28 28 0 0 1 28 28v82z" fill={C.red} />
        <rect x={270} y={76} width={22} height={84} rx={11} fill={C.ink} />
        <rect x={608} y={76} width={22} height={84} rx={11} fill={C.ink} />
        {head ? (
          <T x={450} y={188} s={48} fill={C.white}>
            {head}
          </T>
        ) : null}
      </P>
      {big ? (
        <P d={3} k="pop" o={[450, 420]}>
          <T x={450} y={500} s={260}>
            {big}
          </T>
        </P>
      ) : (
        days.map((d, i) => (
          <P key={i} d={2 + i} k="pop" o={[204 + i * 82, 400]}>
            <circle cx={204 + i * 82} cy={400} r={36} fill={i < 6 ? C.green : C.wall} />
            <T x={204 + i * 82} y={415} s={40} fill={i < 6 ? C.white : C.steelDark}>
              {d}
            </T>
          </P>
        ))
      )}
      {big ? null : (
        <P d={10}>
          <T x={450} y={520} s={50}>
            9:00 a 20:00
          </T>
        </P>
      )}
    </g>
  );
};

/** Sierra de mesa del taller. */
const Saw = () => {
  const frame = useCurrentFrame();
  const board = useA(3, 1.6, Easing.inOut(Easing.quad));
  return (
    <g>
      <P d={0} k="pop" o={[450, 400]}>
        <g transform={`rotate(${frame * 14} 450 400)`}>
          <circle cx={450} cy={400} r={150} fill={C.steel} stroke={C.steelDark} strokeWidth={4} />
          {range(16).map((i) => (
            <path key={i} d="M450 232l22 30h-44z" fill={C.steelDark} transform={`rotate(${i * 22.5} 450 400)`} />
          ))}
          <circle cx={450} cy={400} r={34} fill={C.cab} />
        </g>
      </P>
      <P d={1}>
        <rect x={120} y={400} width={660} height={34} rx={6} fill={C.cab} />
        <rect x={170} y={434} width={30} height={226} fill={C.cab} />
        <rect x={700} y={434} width={30} height={226} fill={C.cab} />
      </P>
      <g transform={`translate(${-260 + board * 230} 0)`} opacity={useA(2, 0.2)}>
        <rect x={130} y={352} width={330} height={48} fill={C.wood} />
        <path d="M150 368h280M150 384h220" stroke={C.woodDark} strokeWidth={4} />
      </g>
    </g>
  );
};

const Pin: React.FC<{ label?: string }> = ({ label = "TEPATITLÁN" }) => (
  <g>
    <P d={0}>
      <ellipse cx={450} cy={560} rx={150} ry={26} fill={C.floor} />
    </P>
    <P d={1} k="down">
      <path d="M450 550C330 400 280 320 280 240a170 170 0 0 1 340 0c0 80-50 160-170 310z" fill={C.red} />
      <circle cx={450} cy={240} r={66} fill={C.top} />
    </P>
    <P d={5} k="pop" o={[450, 620]}>
      <T x={450} y={640} s={56}>
        {label}
      </T>
    </P>
  </g>
);

const Phone: React.FC<{ a?: string; b?: string }> = ({ a = "Hola, quiero cotizar", b = "¡Claro! Cuéntanos" }) => (
  <g>
    <P d={0}>
      <rect x={270} y={30} width={360} height={620} rx={48} fill={C.ink} />
      <rect x={290} y={86} width={320} height={500} fill={C.top} />
      <rect x={290} y={86} width={320} height={70} fill={C.green} />
      <T x={450} y={134} s={34} fill={C.white}>
        House Lite
      </T>
      <circle cx={450} cy={618} r={18} fill={C.steelDark} />
    </P>
    <P d={4} k="pop" o={[560, 240]}>
      <rect x={302} y={190} width={296} height={100} rx={22} fill="#D7F5C8" />
      <T x={450} y={250} s={23} w={700}>
        {a}
      </T>
    </P>
    <P d={9} k="pop" o={[320, 380]}>
      <rect x={302} y={330} width={296} height={100} rx={22} fill={C.white} stroke={C.topLine} strokeWidth={2} />
      <T x={450} y={390} s={23} w={700}>
        {b}
      </T>
    </P>
  </g>
);

const HEART = "M450 590C210 420 150 300 150 210a130 130 0 0 1 300-70 130 130 0 0 1 300 70c0 90-60 210-300 380z";
const Heart: React.FC<{ label?: string }> = ({ label }) => {
  const frame = useCurrentFrame();
  const beat = 1 + 0.04 * Math.sin(frame / 4);
  return (
    <g>
      <P d={0} k="pop">
        <path d={HEART} fill={C.red} transform={`translate(450 340) scale(${beat}) translate(-450 -340)`} />
      </P>
      {label ? (
        <P d={4} k="pop" o={[450, 330]}>
          <T x={450} y={350} s={64} fill={C.white}>
            {label}
          </T>
        </P>
      ) : null}
    </g>
  );
};

const House: React.FC<Kids> = ({ children }) => (
  <g>
    <P d={0}>
      <rect x={220} y={300} width={460} height={360} fill={C.top} stroke={C.topLine} strokeWidth={4} />
      <rect x={400} y={460} width={110} height={200} fill={C.wood} />
      <circle cx={490} cy={566} r={8} fill={C.ink} />
      <rect x={270} y={360} width={90} height={90} fill={C.blue} />
      <rect x={550} y={360} width={90} height={90} fill={C.blue} />
    </P>
    <P d={2} k="down">
      <path d="M160 320L450 90l290 230z" fill={C.orange} />
    </P>
    {children}
  </g>
);

const Key = () => (
  <g>
    <House>
      <P d={5} k="pop" o={[680, 200]}>
        <g transform="rotate(-30 680 200)">
          <circle cx={600} cy={200} r={64} fill={C.gold} />
          <circle cx={584} cy={200} r={20} fill={C.wall} />
          <path d="M660 184h170v32h-30v36h-34v-36h-30v28h-34v-28h-42z" fill={C.gold} />
        </g>
      </P>
    </House>
  </g>
);

/** Caja de madera con texto grabado. */
const Box: React.FC<{ x?: number; y?: number; s?: number; text?: string; text2?: string; d?: number }> = ({
  x = 450,
  y = 390,
  s = 1,
  text,
  text2,
  d = 0,
}) => (
  <g transform={`translate(${x} ${y}) scale(${s}) translate(-450 -390)`}>
    <P d={d} k="pop" o={[450, 390]}>
      <rect x={210} y={300} width={480} height={270} rx={10} fill={C.wood} />
      <rect x={190} y={230} width={520} height={90} rx={10} fill={C.woodDark} />
      <rect x={420} y={300} width={60} height={50} rx={8} fill={C.gold} />
      <path d="M240 400h70M600 430h60M240 520h100" stroke={C.woodDark} strokeWidth={5} strokeLinecap="round" />
    </P>
    {text ? (
      <P d={d + 5} k="fade">
        <T x={450} y={text2 ? 440 : 470} s={56} fill="#5A3B1A">
          {text}
        </T>
        {text2 ? (
          <T x={450} y={510} s={44} fill="#5A3B1A" w={700}>
            {text2}
          </T>
        ) : null}
      </P>
    ) : null}
  </g>
);

const Laser: React.FC<{ text?: string }> = ({ text = "Ana & Luis" }) => {
  const frame = useCurrentFrame();
  const sweep = useA(4, 2.2, Easing.inOut(Easing.quad));
  const hx = 270 + sweep * 360;
  const flick = 0.7 + 0.3 * Math.sin(frame * 1.7);
  return (
    <g>
      <P d={0}>
        <rect x={170} y={470} width={560} height={150} rx={10} fill={C.wood} />
        <path d="M200 590h120M560 600h130" stroke={C.woodDark} strokeWidth={5} strokeLinecap="round" />
      </P>
      <clipPath id="laser-clip">
        <rect x={170} y={470} width={hx - 170} height={150} />
      </clipPath>
      <g clipPath="url(#laser-clip)">
        <T x={450} y={568} s={66} fill="#5A3B1A">
          {text}
        </T>
      </g>
      <P d={1} k="down">
        <rect x={90} y={90} width={720} height={36} rx={10} fill={C.cab} />
        <g transform={`translate(${hx - 450} 0)`}>
          <rect x={395} y={70} width={110} height={170} rx={12} fill={C.cab} />
          <path d="M420 240h60l-30 50z" fill={C.steelDark} />
          <line x1={450} y1={290} x2={450} y2={520} stroke={C.red} strokeWidth={7} opacity={flick} />
          <circle cx={450} cy={522} r={16} fill={C.orange} opacity={flick} />
          <Sparkle x={450} y={522} r={36} fill={C.yellow} />
        </g>
      </P>
    </g>
  );
};

const Tag = () => (
  <g>
    <P d={0} k="pop">
      <g transform="rotate(-12 450 330)">
        <path d="M240 190h330l130 140-130 140H240a30 30 0 0 1-30-30V220a30 30 0 0 1 30-30z" fill={C.orange} />
        <circle cx={600} cy={330} r={30} fill={C.wall} />
        <T x={390} y={385} s={170} fill={C.white}>
          $
        </T>
      </g>
    </P>
    <P d={4} k="pop" o={[690, 150]}>
      <Q x={690} y={150} r={80} />
    </P>
  </g>
);

const Swatches: React.FC<{ check?: boolean }> = ({ check }) => {
  const cols = [C.cab, C.wood, C.top, "#7A8B6F", "#B5533C"];
  return (
    <g>
      {cols.map((c, i) => (
        <P key={i} d={i * 1.5} k="pop" o={[450, 600]}>
          <rect x={390} y={130} width={120} height={470} rx={16} fill={c} stroke={C.topLine} strokeWidth={3} transform={`rotate(${(i - 2) * 22} 450 600)`} />
        </P>
      ))}
      <P d={8} k="pop" o={[450, 600]}>
        <circle cx={450} cy={600} r={22} fill={C.ink} />
      </P>
      {check ? (
        <P d={10} k="pop" o={[730, 140]}>
          <Check x={730} y={140} r={70} />
        </P>
      ) : null}
    </g>
  );
};

const BigTape = () => {
  const p = useA(2, 1.2);
  return (
    <g>
      <P d={0} k="pop" o={[220, 330]}>
        <rect x={250} y={292} width={40 + p * 500} height={64} fill={C.yellow} stroke="#B8930F" strokeWidth={3} />
        {range(Math.floor((p * 500) / 25)).map((i) => (
          <line key={i} x1={300 + i * 25} x2={300 + i * 25} y1={292} y2={i % 4 === 0 ? 336 : 318} stroke={C.ink} strokeWidth={4} />
        ))}
        <rect x={110} y={210} width={180} height={230} rx={34} fill={C.yellow} stroke="#B8930F" strokeWidth={6} />
        <circle cx={200} cy={325} r={56} fill={C.cab} />
        <circle cx={200} cy={325} r={18} fill={C.yellow} />
      </P>
      <P d={8} k="pop" o={[540, 220]}>
        <T x={540} y={240} s={64} fill={C.orange}>
          a tu medida
        </T>
      </P>
    </g>
  );
};

const LOGO = ["M344 560 L512 440 L680 560", "M344 314 V710", "M680 710 V314"];
const Logo: React.FC<{ roof?: boolean }> = ({ roof }) => {
  const p = useA(1, 1.1, Easing.inOut(Easing.cubic));
  return (
    <g>
      <P d={0} k="pop">
        <rect x={190} y={70} width={520} height={520} rx={90} fill="#1D1D1F" />
      </P>
      <g transform="translate(190 70) scale(0.5078)">
        {LOGO.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={roof && i === 0 ? C.orange : C.logoGold} strokeWidth={72} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} opacity={p > 0 ? 1 : 0} />
        ))}
      </g>
      {roof ? (
        <P d={8} k="pop" o={[450, 250]}>
          <path d="M300 300L450 190l150 110" fill="none" stroke={C.white} strokeWidth={8} strokeDasharray="14 14" strokeLinecap="round" />
          <T x={450} y={645} s={46}>
            H + techo
          </T>
        </P>
      ) : null}
    </g>
  );
};

const Building: React.FC<Kids> = ({ children }) => (
  <g>
    <P d={0}>
      <rect x={270} y={110} width={360} height={550} fill={C.cab} />
      {range(4).map((r) =>
        range(3).map((c) => <rect key={`${r}${c}`} x={310 + c * 100} y={150 + r * 100} width={64} height={64} fill={(r + c) % 2 ? C.yellow : C.blue} />),
      )}
      <rect x={405} y={560} width={90} height={100} fill={C.wood} />
    </P>
    {children}
  </g>
);

const Cup = () => {
  const frame = useCurrentFrame();
  return (
    <g>
      <P d={0} k="pop" o={[450, 420]}>
        <path d="M250 300h360v170a130 130 0 0 1-130 130h-100a130 130 0 0 1-130-130z" fill={C.orange} />
        <path d="M610 340h40a70 70 0 0 1 0 140h-40" fill="none" stroke={C.orange} strokeWidth={34} />
        <ellipse cx={430} cy={302} rx={180} ry={26} fill="#5A3B1A" />
        <rect x={190} y={610} width={480} height={24} rx={12} fill={C.top} stroke={C.topLine} strokeWidth={3} />
      </P>
      {range(3).map((i) => (
        <P key={i} d={3 + i * 2} k="fade">
          <path d={`M${350 + i * 80} 250c-30-40 30-60 0-100s30-60 0-100`} fill="none" stroke={C.steelDark} strokeWidth={12} strokeLinecap="round" transform={`translate(0 ${Math.sin(frame / 9 + i) * 8})`} />
        </P>
      ))}
    </g>
  );
};

const Stars: React.FC<Kids> = ({ children }) => {
  const frame = useCurrentFrame();
  const pts: [number, number, number, string][] = [
    [200, 160, 60, C.orange],
    [700, 130, 80, C.yellow],
    [730, 430, 50, C.red],
    [170, 470, 70, C.yellow],
    [450, 90, 44, C.green],
    [560, 560, 40, C.orange],
  ];
  return (
    <g>
      {pts.map(([x, y, r, c], i) => (
        <P key={i} d={i * 1.2} k="pop" o={[x, y]}>
          <Sparkle x={x} y={y} r={r * (1 + 0.15 * Math.sin(frame / 5 + i * 2))} fill={c} />
        </P>
      ))}
      {children}
    </g>
  );
};

/** Hoja con el plano y un lápiz que dibuja. */
const Plan = () => {
  const p = useA(2, 1.8, Easing.inOut(Easing.quad));
  const path = "M250 470V230h400v240M250 330h400M383 230v240M516 230v240";
  return (
    <g>
      <P d={0} k="pop">
        <rect x={150} y={110} width={600} height={470} rx={12} fill={C.white} stroke={C.topLine} strokeWidth={4} />
        {range(7).map((i) => (
          <line key={i} x1={150} x2={750} y1={170 + i * 60} y2={170 + i * 60} stroke="#E4EEF6" strokeWidth={3} />
        ))}
        {range(9).map((i) => (
          <line key={i} y1={110} y2={580} x1={210 + i * 60} x2={210 + i * 60} stroke="#E4EEF6" strokeWidth={3} />
        ))}
      </P>
      <path d={path} fill="none" stroke={C.blue} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} opacity={p > 0 ? 1 : 0} />
      <P d={2} k="pop" o={[640, 250]}>
        <g transform={`translate(${p * 60} ${-p * 40}) rotate(40 650 400)`}>
          <rect x={632} y={150} width={40} height={220} fill={C.yellow} />
          <rect x={632} y={130} width={40} height={30} rx={8} fill={C.red} />
          <path d="M632 370h40l-20 46z" fill={C.wood} />
          <path d="M644 398h16l-8 18z" fill={C.ink} />
        </g>
      </P>
      <P d={12} k="pop" o={[450, 530]}>
        <Dim x1={250} y1={520} x2={650} y2={520} label="3.00 m" />
      </P>
    </g>
  );
};

const BigCheck: React.FC<Kids> = ({ children }) => (
  <g>
    {children}
    <P d={6} k="pop" o={[450, 330]}>
      <Check x={450} y={330} r={130} />
    </P>
  </g>
);

const Doc = () => (
  <g>
    <P d={0} k="pop">
      <rect x={250} y={70} width={400} height={540} rx={16} fill={C.white} stroke={C.topLine} strokeWidth={4} />
      <T x={450} y={150} s={40}>
        COTIZACIÓN
      </T>
      {range(4).map((i) => (
        <rect key={i} x={300} y={200 + i * 62} width={i % 2 ? 220 : 300} height={20} rx={10} fill={C.wall} />
      ))}
      <rect x={300} y={470} width={300} height={70} rx={14} fill={C.cab} />
      <T x={450} y={518} s={32} fill={C.white}>
        Sin compromiso
      </T>
    </P>
    <P d={6} k="pop" o={[660, 110]}>
      <Check x={690} y={80} r={70} />
    </P>
  </g>
);

// ---------- Plantas (vista desde arriba) ----------

type PlanKind = "lineal" | "L" | "U";
const Room: React.FC<Kids & { x: number; y: number; s?: number; kind?: PlanKind; label?: string; d?: number }> = ({
  x,
  y,
  s = 1,
  kind = "lineal",
  label,
  d = 0,
  children,
}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <P d={d} k="fade">
      <rect x={0} y={0} width={500} height={420} fill={C.top} stroke={C.ink} strokeWidth={10} />
    </P>
    <P d={d + 2} k="down">
      <rect x={10} y={10} width={480} height={90} fill={C.cab} />
    </P>
    {kind !== "lineal" ? (
      <P d={d + 4} k="left">
        <rect x={10} y={100} width={90} height={310} fill={C.cab} />
      </P>
    ) : null}
    {kind === "U" ? (
      <P d={d + 6} k="right">
        <rect x={400} y={100} width={90} height={310} fill={C.cab} />
      </P>
    ) : null}
    {children}
    {label ? (
      <P d={d + 5} k="fade">
        <T x={250} y={500} s={62}>
          {label}
        </T>
      </P>
    ) : null}
  </g>
);

const Island = () => (
  <Room x={200} y={90}>
    <P d={4} k="pop" o={[250, 270]}>
      <rect x={160} y={220} width={180} height={100} rx={6} fill={C.wood} />
    </P>
    <P d={8} k="fade">
      <Dim x1={250} y1={104} x2={250} y2={214} label="1 m" />
      <Dim x1={250} y1={326} x2={250} y2={410} />
      <Dim x1={14} y1={270} x2={154} y2={270} />
      <Dim x1={346} y1={270} x2={486} y2={270} />
    </P>
  </Room>
);

const Triangle: React.FC<{ check?: boolean }> = ({ check }) => {
  const p = useA(5, 1.2, Easing.inOut(Easing.quad));
  return (
    <Room x={200} y={90} kind="L">
      <path d="M250 56L56 300L400 300Z" fill="none" stroke={C.orange} strokeWidth={12} strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} opacity={p > 0 ? 1 : 0} />
      {(
        [
          [250, 56],
          [56, 300],
          [400, 300],
        ] as const
      ).map(([cx, cy], i) => (
        <P key={i} d={3 + i * 2} k="pop" o={[cx, cy]}>
          <circle cx={cx} cy={cy} r={36} fill={C.orange} />
          <T x={cx} y={cy + 15} s={42} fill={C.white}>
            {i + 1}
          </T>
        </P>
      ))}
      {check ? (
        <P d={14} k="pop" o={[250, 220]}>
          <Check x={250} y={220} r={64} />
        </P>
      ) : null}
    </Room>
  );
};

// ---------- Muebles compuestos ----------

const Bed: React.FC<{ stage: number }> = ({ stage }) => (
  <g>
    <P d={0} k="down">
      <rect x={250} y={170} width={400} height={330} rx={16} fill={C.wood} />
      {range(3).map((i) => (
        <line key={i} x1={350 + i * 100} x2={350 + i * 100} y1={180} y2={420} stroke={C.woodDark} strokeWidth={5} />
      ))}
    </P>
    <P d={2}>
      <rect x={262} y={470} width={376} height={150} rx={14} fill={C.top} stroke={C.topLine} strokeWidth={3} />
      <rect x={262} y={540} width={376} height={90} rx={10} fill={C.blue} />
      <rect x={290} y={420} width={140} height={70} rx={24} fill={C.white} stroke={C.topLine} strokeWidth={3} />
      <rect x={470} y={420} width={140} height={70} rx={24} fill={C.white} stroke={C.topLine} strokeWidth={3} />
      <rect x={270} y={630} width={24} height={30} fill={C.ink} />
      <rect x={606} y={630} width={24} height={30} fill={C.ink} />
    </P>
    {stage >= 2 ? (
      <>
        <P d={stage === 2 ? 5 : 0} k="left">
          <rect x={90} y={170} width={160} height={330} rx={16} fill={C.wood} />
          <Cab x={100} y={470} w={140} h={80} dr={1} />
        </P>
        <P d={stage === 2 ? 7 : 0} k="right">
          <rect x={650} y={170} width={160} height={330} rx={16} fill={C.wood} />
          <Cab x={660} y={470} w={140} h={80} dr={1} />
        </P>
      </>
    ) : null}
    {stage === 3 ? (
      <>
        <P d={4} k="pop" o={[170, 380]}>
          <rect x={140} y={350} width={60} height={76} rx={10} fill={C.white} stroke={C.ink} strokeWidth={4} />
          <circle cx={160} cy={378} r={5} fill={C.ink} />
          <circle cx={180} cy={378} r={5} fill={C.ink} />
          <circle cx={160} cy={400} r={5} fill={C.ink} />
          <circle cx={180} cy={400} r={5} fill={C.ink} />
        </P>
        <P d={7} k="fade">
          <path d="M690 250l-50 210h180l-50-210z" fill={C.yellow} opacity={0.55} />
          <rect x={680} y={214} width={100} height={40} rx={12} fill={C.cab} />
        </P>
      </>
    ) : null}
    {stage === 4 ? (
      <P d={5} k="pop" o={[450, 110]}>
        <Dim x1={94} y1={120} x2={806} y2={120} label="a tu pared" />
      </P>
    ) : null}
  </g>
);

const Vanity: React.FC<Kids & { float?: boolean; open?: boolean; d?: number }> = ({ float, open, d = 0, children }) => {
  const slide = useA(5, 0.7);
  const yb = float ? H - 110 : H;
  return (
    <g>
      <P d={d} k="down">
        <rect x={330} y={60} width={240} height={250} rx={120} fill={C.blue} stroke={C.steel} strokeWidth={12} />
      </P>
      <P d={d + 1}>
        <Cab x={250} y={yb - 190} w={400} h={190} n={2} dr={2} />
        <rect x={236} y={yb - 210} width={428} height={22} rx={4} fill={C.top} stroke={C.topLine} strokeWidth={2} />
        <ellipse cx={450} cy={yb - 212} rx={110} ry={26} fill={C.white} stroke={C.topLine} strokeWidth={3} />
        <path d={`M450 ${yb - 232}v-50a26 26 0 0 1 52 0v10`} fill="none" stroke={C.steelDark} strokeWidth={12} strokeLinecap="round" />
      </P>
      {open ? (
        <g transform={`translate(0 ${slide * 46})`} opacity={slide}>
          <rect x={254} y={yb - 196} width={192} height={50} fill={C.cabLine} />
          <rect x={270} y={yb - 190} width={36} height={40} rx={6} fill={C.orange} />
          <rect x={316} y={yb - 184} width={30} height={34} rx={6} fill={C.green} />
          <rect x={356} y={yb - 190} width={60} height={40} rx={6} fill={C.top} />
          <Cab x={250} y={yb - 150} w={200} h={95} dr={1} />
        </g>
      ) : null}
      {children}
    </g>
  );
};

const Bookcase: React.FC<Kids & { books?: boolean; doors?: boolean }> = ({ books, doors, children }) => {
  const cols = [C.orange, C.blue, C.red, C.green, C.yellow, C.cab];
  return (
    <g>
      <P d={0}>
        <rect x={90} y={20} width={720} height={640} fill={C.wood} />
        {range(3).map((c) =>
          range(doors ? 3 : 4).map((r) => <rect key={`${c}${r}`} x={104 + c * 236} y={34 + r * 156} width={220} height={142} fill={C.wall} />),
        )}
      </P>
      {doors ? (
        <P d={3}>
          <Cab x={104} y={502} w={692} h={144} n={3} />
        </P>
      ) : null}
      {books
        ? range(3).map((c) =>
            range(doors ? 3 : 4).map((r) => (
              <P key={`${c}${r}`} d={4 + c + r * 2} k="pop" o={[214 + c * 236, 120 + r * 156]}>
                {range(5).map((b) => {
                  const bh = 80 + ((c * 7 + r * 5 + b * 11) % 5) * 11;
                  return <rect key={b} x={116 + c * 236 + b * 34} y={176 + r * 156 - bh} width={28} height={bh} rx={3} fill={cols[(c + r + b) % 6]} />;
                })}
              </P>
            )),
          )
        : null}
      {children}
    </g>
  );
};

const Hanger: React.FC<{ x: number; y: number; c: string; h?: number }> = ({ x, y, c, h = 150 }) => (
  <g>
    <path d={`M${x} ${y}v14l-34 22h68l-34-22`} fill="none" stroke={C.ink} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    <path d={`M${x - 36} ${y + 36}h72l8 ${h}h-88z`} fill={c} />
  </g>
);

const ClosetOpen: React.FC<Kids & { rodY?: number; wide?: boolean }> = ({ rodY = 110, wide, children }) => {
  const x = wide ? 70 : 200;
  const w = wide ? 760 : 500;
  const cols = [C.orange, C.blue, C.red, C.green, C.yellow, C.cab, C.orange, C.blue];
  return (
    <g>
      <P d={0}>
        <rect x={x} y={30} width={w} height={630} fill={C.wood} />
        <rect x={x + 16} y={46} width={w - 32} height={598} fill={C.wall} />
        <rect x={x + 16} y={500} width={w - 32} height={14} fill={C.wood} />
        <Cab x={x + w - 190} y={514} w={174} h={130} dr={2} />
      </P>
      <P d={2} k="fade">
        <rect x={x + 16} y={rodY} width={w - 32} height={12} rx={6} fill={C.steelDark} />
        {range(wide ? 8 : 5).map((i) => (
          <Hanger key={i} x={x + 70 + i * 86} y={rodY + 6} c={cols[i]} h={110 + (i % 3) * 30} />
        ))}
      </P>
      {children}
    </g>
  );
};

const Bin: React.FC<{ x: number; y: number; w?: number; h?: number; c?: string }> = ({ x, y, w = 110, h = 160, c = C.steelDark }) => (
  <g>
    <path d={`M${x} ${y}h${w}l-10 ${h}h-${w - 20}z`} fill={c} />
    <rect x={x - 8} y={y - 16} width={w + 16} height={18} rx={6} fill={C.cab} />
  </g>
);

/** Cajón del bote que se abre: el frente baja y deja ver los botes. */
const TrashDrawer: React.FC<{ two?: boolean; open?: boolean }> = ({ two, open = true }) => {
  const p = useA(5, 0.8);
  const s = open ? p : 0;
  return (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} />
      </P>
      <rect x={272} y={H - 250} width={176} height={220} fill={C.cabLine} opacity={s} />
      <g opacity={s} transform={`translate(0 ${(1 - s) * 60})`}>
        {two ? (
          <>
            <Bin x={284} y={H - 215} w={72} h={130} c={C.green} />
            <Bin x={366} y={H - 215} w={72} h={130} c={C.blue} />
          </>
        ) : (
          <Bin x={305} y={H - 220} w={110} h={140} />
        )}
      </g>
      <g transform={`translate(0 ${s * 110})`} opacity={s > 0 ? 1 : 0}>
        <Cab x={270} y={H - 250} w={180} h={220} />
      </g>
    </g>
  );
};

const Door: React.FC<{ x: number; w?: number; hd?: "bar" | "none" | "groove"; rot?: number }> = ({ x, w = 260, hd = "bar", rot = 0 }) => (
  <g transform={`rotate(${rot} ${x} 110)`}>
    <rect x={x} y={110} width={w} height={480} rx={6} fill={C.cab} />
    {hd === "bar" ? <rect x={x + w - 56} y={250} width={16} height={200} rx={8} fill={C.gold} /> : null}
    {hd === "groove" ? <rect x={x} y={110} width={w} height={34} fill={C.cabLine} /> : null}
  </g>
);

const Hinge: React.FC<{ arrows?: boolean }> = ({ arrows }) => {
  const frame = useCurrentFrame();
  const wob = Math.sin(frame / 6) * 10;
  return (
    <g>
      <P d={0} k="fade">
        <rect x={90} y={60} width={300} height={540} fill={C.wood} />
        <rect x={470} y={60} width={340} height={540} fill={C.cab} />
      </P>
      <P d={2} k="pop">
        <rect x={250} y={250} width={300} height={150} rx={18} fill={C.steel} stroke={C.steelDark} strokeWidth={5} />
        <circle cx={600} cy={325} r={86} fill={C.steel} stroke={C.steelDark} strokeWidth={5} />
        <circle cx={600} cy={325} r={46} fill={C.steelDark} />
      </P>
      {(
        [
          [320, 325, C.orange, "1"],
          [450, 325, C.green, "2"],
        ] as const
      ).map(([cx, cy, c, n], i) => (
        <P key={i} d={5 + i * 3} k="pop" o={[cx, cy]}>
          <circle cx={cx} cy={cy} r={44} fill={c} />
          <path d={`M${cx - 22} ${cy}h44M${cx} ${cy - 22}v44`} stroke={C.white} strokeWidth={9} strokeLinecap="round" />
          <T x={cx} y={cy - 62} s={44} fill={c}>
            {n}
          </T>
        </P>
      ))}
      {arrows ? (
        <>
          <P d={8} k="fade">
            <g transform={`translate(${wob} 0)`}>
              <path d="M230 500h180M230 500l26-22M230 500l26 22M410 500l-26-22M410 500l-26 22" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
            </g>
            <T x={320} y={570} s={36} fill={C.orange}>
              lado a lado
            </T>
          </P>
          <P d={14} k="fade">
            <g transform={`translate(0 ${wob})`}>
              <path d="M620 450v110M620 450l-22 26M620 450l22 26M620 560l-22-26M620 560l22-26" stroke={C.green} strokeWidth={10} strokeLinecap="round" fill="none" />
            </g>
            <T x={720} y={520} s={36} fill={C.green}>
              adentro
            </T>
            <T x={720} y={560} s={36} fill={C.green}>
              o afuera
            </T>
          </P>
        </>
      ) : null}
    </g>
  );
};

const Table: React.FC<{ x: number; w?: number }> = ({ x, w = 300 }) => (
  <g>
    <rect x={x} y={H - 250} width={w} height={24} rx={8} fill={C.wood} />
    <rect x={x + 20} y={H - 226} width={18} height={226} fill={C.woodDark} />
    <rect x={x + w - 38} y={H - 226} width={18} height={226} fill={C.woodDark} />
  </g>
);

const Chair: React.FC<{ x: number; flip?: boolean }> = ({ x, flip }) => (
  <g transform={flip ? `translate(${2 * x} 0) scale(-1 1)` : undefined}>
    <path d={`M${x - 40} ${H - 360}v360M${x - 40} ${H - 170}h90v170`} fill="none" stroke={C.ink} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
    <rect x={x - 46} y={H - 186} width={104} height={24} rx={8} fill={C.orange} />
  </g>
);

const Person: React.FC<{ x: number; y: number; c: string; s?: number }> = ({ x, y, c, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <circle cx={0} cy={-150} r={34} fill="#E9B98F" />
    <path d="M-44 0v-70a44 44 0 0 1 88 0v70z" fill={c} />
  </g>
);

const Bench: React.FC<Kids & { lid?: boolean }> = ({ lid, children }) => {
  const p = useA(4, 0.8);
  return (
    <g>
      <P d={0}>
        <rect x={110} y={H - 380} width={560} height={200} rx={14} fill={C.orange} />
        <rect x={110} y={H - 160} width={560} height={160} fill={C.cab} />
        {lid ? (
          <>
            <rect x={124} y={H - 150} width={532} height={100} fill={C.cabLine} />
            <rect x={150} y={H - 130} width={120} height={80} rx={8} fill={C.top} />
            <rect x={290} y={H - 120} width={150} height={70} rx={8} fill={C.blue} />
            <circle cx={520} cy={H - 90} r={42} fill={C.white} stroke={C.topLine} strokeWidth={4} />
            <rect x={110} y={H - 50} width={560} height={50} fill={C.cab} />
          </>
        ) : null}
      </P>
      <g transform={lid ? `rotate(${-p * 38} 110 ${H - 160})` : undefined}>
        <P d={0}>
          <rect x={100} y={H - 190} width={580} height={32} rx={8} fill={C.wood} />
        </P>
      </g>
      {children}
    </g>
  );
};

const Bottle: React.FC<{ x: number; y: number; c: string }> = ({ x, y, c }) => (
  <path d={`M${x - 8} ${y - 110}h16v34c14 8 18 18 18 30v46h-52v-46c0-12 4-22 18-30z`} fill={c} />
);
const Glass: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <path d={`M${x - 20} ${y - 62}h40l-6 34a14 14 0 0 1-10 10v12h10v6h-28v-6h10v-12a14 14 0 0 1-10-10z`} fill={C.blue} />
);

const BarCab: React.FC<{ closed?: boolean }> = ({ closed }) => {
  const cols = [C.green, C.orange, C.red, C.cab, C.green];
  return (
    <g>
      <P d={0}>
        <rect x={230} y={90} width={440} height={570} fill={C.wood} />
        <rect x={246} y={106} width={408} height={250} fill={C.wall} />
        <rect x={246} y={226} width={408} height={12} fill={C.wood} />
        <Cab x={246} y={372} w={408} h={272} n={2} />
      </P>
      {closed ? (
        <P d={4} k="down">
          <Cab x={246} y={106} w={408} h={250} n={2} hp="bottom" />
        </P>
      ) : (
        <>
          {cols.map((c, i) => (
            <P key={i} d={3 + i} k="pop" o={[290 + i * 80, 200]}>
              <Bottle x={290 + i * 80} y={226} c={c} />
            </P>
          ))}
          {range(5).map((i) => (
            <P key={i} d={8 + i} k="pop" o={[290 + i * 80, 330]}>
              <Glass x={290 + i * 80} y={356} />
            </P>
          ))}
        </>
      )}
    </g>
  );
};

const Reception: React.FC<{ logo?: boolean }> = ({ logo }) => (
  <g>
    <P d={0}>
      <rect x={110} y={H - 330} width={680} height={330} fill={C.cab} />
      <rect x={110} y={H - 330} width={680} height={60} fill={C.wood} />
      <rect x={90} y={H - 350} width={720} height={24} rx={6} fill={C.top} stroke={C.topLine} strokeWidth={2} />
      <rect x={130} y={H - 30} width={640} height={30} fill={C.cabLine} />
    </P>
    <P d={3} k="pop" o={[450, 130]}>
      <rect x={300} y={70} width={300} height={130} rx={14} fill={C.top} stroke={C.topLine} strokeWidth={4} />
      <T x={450} y={150} s={44} fill={logo ? C.orange : C.steelDark}>
        {logo ? "TU LOGO" : "RECEPCIÓN"}
      </T>
    </P>
    {logo ? (
      <P d={6} k="pop" o={[450, 520]}>
        <rect x={330} y={H - 220} width={240} height={130} rx={12} fill={C.orange} />
        <T x={450} y={H - 138} s={40} fill={C.white}>
          TU LOGO
        </T>
      </P>
    ) : null}
  </g>
);

const Desk: React.FC<Kids> = ({ children }) => (
  <g>
    <P d={0}>
      <rect x={130} y={H - 270} width={560} height={26} rx={6} fill={C.wood} />
      <rect x={150} y={H - 244} width={20} height={244} fill={C.woodDark} />
      <Cab x={500} y={H - 244} w={170} h={244} dr={3} />
    </P>
    {children}
  </g>
);

// ---------- Escenas ----------

export const ILLOS: Record<string, React.FC> = {
  // genéricas
  truck: Truck,
  shield: Shield,
  clock: Clock,
  calendar: () => <Calendar head="LUNES A SÁBADO" />,
  calNew: () => (
    <Stars>
      <P d={3} k="pop">
        <rect x={250} y={190} width={400} height={300} rx={24} fill={C.top} stroke={C.topLine} strokeWidth={4} />
        <path d="M250 270v-56a24 24 0 0 1 24-24h352a24 24 0 0 1 24 24v56z" fill={C.red} />
        <T x={450} y={250} s={40} fill={C.white}>
          ENERO
        </T>
        <T x={450} y={440} s={150}>
          1
        </T>
      </P>
    </Stars>
  ),
  calRemodel: () => <Calendar head="INICIO DE AÑO" big="1" />,
  saw: Saw,
  pin: () => <Pin />,
  phone: () => <Phone />,
  phoneFree: () => <Phone a="¿Cuánto cuesta cotizar?" b="Nada. Es gratis" />,
  phoneWhen: () => <Phone a="¿Me pueden cotizar?" b="¡Claro que sí!" />,
  phoneOk: () => <Phone a="Algo no quedó bien" b="Lo revisamos" />,
  phoneDirect: () => <Phone a="¿Quién lo fabrica?" b="Nosotros mismos" />,
  heart: () => <Heart />,
  heartLocal: () => <Heart label="LOCAL" />,
  heartSame: () => <Heart label="IGUAL" />,
  house: () => <House />,
  houseDeliver: () => (
    <House>
      <P d={5} k="pop" o={[690, 560]}>
        <Check x={700} y={540} r={80} />
      </P>
    </House>
  ),
  key: Key,
  tag: Tag,
  swatches: () => <Swatches />,
  swatchesOk: () => <Swatches check />,
  tape: BigTape,
  logo: () => <Logo />,
  logoRoof: () => <Logo roof />,
  plan: Plan,
  doc: Doc,
  check: () => <BigCheck />,
  laser: () => <Laser />,
  laserLogo: () => <Laser text="TU LOGO" />,
  laserTepa: () => <Laser text="Para ti" />,
  boxNames: () => <Box text="Ana & Luis" />,
  boxDate: () => <Box text="14 · 02" text2="Siempre juntos" />,
  boxWedding: () => <Box text="Ana & Luis" text2="12 · 10" />,
  boxBrand: () => (
    <g>
      <Box text="TU MARCA" />
      <P d={9} k="pop" o={[690, 190]}>
        <path d={HEART} fill={C.red} transform="translate(690 180) scale(0.22) translate(-450 -340)" />
      </P>
    </g>
  ),
  boxes: () => (
    <g>
      <Box x={250} y={470} s={0.55} d={0} />
      <Box x={650} y={470} s={0.55} d={2} />
      <Box x={450} y={250} s={0.55} d={4} />
      <P d={9} k="pop" o={[760, 140]}>
        <circle cx={760} cy={140} r={74} fill={C.orange} />
        <T x={760} y={160} s={56} fill={C.white}>
          ×50
        </T>
      </P>
    </g>
  ),
  boxesGuests: () => (
    <BigCheck>
      <Box x={250} y={470} s={0.55} d={0} />
      <Box x={650} y={470} s={0.55} d={2} />
      <Box x={450} y={220} s={0.55} d={4} />
    </BigCheck>
  ),
  rings: () => (
    <g>
      <P d={0} k="pop" o={[360, 360]}>
        <circle cx={360} cy={380} r={150} fill="none" stroke={C.gold} strokeWidth={36} />
      </P>
      <P d={3} k="pop" o={[540, 360]}>
        <circle cx={540} cy={380} r={150} fill="none" stroke={C.gold} strokeWidth={36} />
      </P>
      <P d={7} k="pop" o={[450, 130]}>
        <path d={HEART} fill={C.red} transform="translate(450 120) scale(0.26) translate(-450 -340)" />
      </P>
    </g>
  ),
  building: () => (
    <Building>
      <P d={5} k="pop" o={[720, 170]}>
        <Q x={720} y={170} r={76} />
      </P>
    </Building>
  ),
  valentine: () => (
    <g>
      <Calendar head="FEBRERO" big="14" />
      <P d={7} k="pop" o={[720, 140]}>
        <path d={HEART} fill={C.red} transform="translate(730 130) scale(0.3) translate(-450 -340)" />
      </P>
    </g>
  ),
  kitchen: () => <Kit />,
  rooms: () => (
    <g>
      <P d={0}>
        <Base x={60} w={250} n={2} />
        <Upper x={60} w={250} n={2} y={150} h={130} />
      </P>
      <P d={3}>
        <Cab x={350} y={150} w={220} h={510} n={2} hp="mid" />
      </P>
      <P d={6}>
        <rect x={610} y={250} width={240} height={150} rx={8} fill={C.ink} />
        <Cab x={600} y={H - 150} w={260} h={120} n={2} />
      </P>
    </g>
  ),

  // 01 isla
  isla1: () => (
    <g>
      <P d={0}>
        <Base x={230} w={440} n={3} />
      </P>
      <P d={5} k="pop" o={[450, 200]}>
        <Q x={450} y={200} r={90} />
      </P>
    </g>
  ),
  isla2: Island,
  isla3: () => (
    <g>
      <P d={0} k="left">
        <rect x={90} y={0} width={30} height={H} fill={C.floor} />
        <rect x={120} y={H - 330} width={460} height={28} rx={6} fill={C.wood} />
        <path d={`M120 ${H - 302}h120l-120 110z`} fill={C.cab} />
      </P>
      <P d={3}>
        <Stool x={300} h={220} />
      </P>
      <P d={5}>
        <Stool x={470} h={220} />
      </P>
      <P d={9} k="pop" o={[700, 220]}>
        <Check x={700} y={220} r={80} />
      </P>
    </g>
  ),

  // 02 alacenas
  alac1: () => (
    <Kit>
      <P d={6} k="pop" o={[450, 320]}>
        <Dim x1={330} y1={246} x2={330} y2={388} />
        <Q x={450} y={318} r={62} />
      </P>
    </Kit>
  ),
  alac2: () => (
    <Kit>
      <P d={6} k="pop" o={[450, 320]}>
        <Dim x1={300} y1={246} x2={300} y2={388} label="50 a 60 cm" s={50} />
      </P>
    </Kit>
  ),
  alac3: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} />
      </P>
      <P d={2} k="down">
        <Upper x={90} w={340} n={2} y={190} h={150} />
        <T x={260} y={170} s={40} fill={C.red}>
          MUY BAJA
        </T>
      </P>
      <P d={5} k="pop" o={[260, 265]}>
        <Cross x={260} y={265} r={50} />
      </P>
      <P d={9} k="down">
        <Upper x={470} w={340} n={2} y={4} h={150} />
        <T x={640} y={210} s={40} fill={C.red}>
          MUY ALTA
        </T>
      </P>
      <P d={12} k="pop" o={[640, 80]}>
        <Cross x={640} y={80} r={50} />
      </P>
    </g>
  ),
  alac4: () => (
    <Kit>
      <P d={6} k="pop" o={[450, 318]}>
        <Check x={450} y={318} r={64} />
      </P>
    </Kit>
  ),

  // 03 distribución
  lay0: () => (
    <g>
      <Room x={40} y={200} s={0.5} kind="lineal" d={0} />
      <Room x={325} y={200} s={0.5} kind="L" d={3} />
      <Room x={610} y={200} s={0.5} kind="U" d={6} />
      <P d={12} k="pop" o={[450, 100]}>
        <Q x={450} y={100} r={66} />
      </P>
    </g>
  ),
  lay1: () => <Room x={200} y={60} kind="lineal" label="LINEAL" />,
  lay2: () => <Room x={200} y={60} kind="L" label="EN L" />,
  lay3: () => <Room x={200} y={60} kind="U" label="EN U" />,

  // 04 aparatos
  apa1: () => (
    <g>
      <P d={0}>
        <Fridge x={150} w={200} />
      </P>
      <P d={2}>
        <Stove x={520} w={220} />
      </P>
      <P d={5} k="left">
        <Tape x={130} y={130} w={240} />
      </P>
      <P d={8} k="left">
        <Tape x={500} y={320} w={260} />
      </P>
    </g>
  ),
  apa2: () => (
    <g>
      <P d={0}>
        <Fridge x={120} w={170} h={400} />
        <Dim x1={120} y1={230} x2={290} y2={230} label="70 cm" />
      </P>
      <P d={4} k="pop" o={[450, 400]}>
        <T x={440} y={440} s={120} fill={C.red}>
          ≠
        </T>
      </P>
      <P d={6}>
        <Fridge x={560} w={240} h={470} />
        <Dim x1={560} y1={160} x2={800} y2={160} label="90 cm" />
      </P>
    </g>
  ),
  apa3: function Apa3() {
    const p = useA(6, 0.5);
    const shake = Math.sin(useCurrentFrame() / 2) * (p > 0.99 ? 0 : 6);
    return (
      <g>
        <P d={0}>
          <Base x={60} w={260} n={2} />
          <Base x={540} w={300} n={2} />
          <Cab x={320} y={30} w={220} h={120} n={2} hp="bottom" />
        </P>
        <g transform={`translate(${shake} ${(1 - p) * -40})`} opacity={useA(4, 0.2)}>
          <Fridge x={300} w={260} h={500} />
        </g>
        <P d={11} k="pop" o={[430, 330]}>
          <Cross x={430} y={330} r={80} />
        </P>
      </g>
    );
  },
  apa4: () => (
    <g>
      <P d={0}>
        <Base x={60} w={280} n={2} />
        <Cab x={340} y={30} w={220} h={170} n={2} hp="bottom" />
      </P>
      <P d={3} k="down">
        <Fridge x={348} w={204} h={452} />
      </P>
      <P d={5}>
        <Stove x={590} w={200} />
      </P>
      <P d={9} k="pop" o={[200, 220]}>
        <Check x={200} y={220} r={76} />
      </P>
    </g>
  ),

  // 05 microondas
  mic1: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} />
      </P>
      <P d={3} k="down">
        <Micro x={150} y={H - 390} w={330} h={124} />
      </P>
      <P d={7} k="pop" o={[315, 180]}>
        <Dim x1={98} y1={220} x2={452} y2={220} label="media cubierta" color={C.red} />
      </P>
    </g>
  ),
  mic2: () => (
    <g>
      <P d={0}>
        <Cab x={310} y={20} w={280} h={230} n={2} hp="bottom" />
        <rect x={310} y={250} width={280} height={140} fill={C.cabLine} />
        <Cab x={310} y={390} w={280} h={270} n={2} />
      </P>
      <P d={4} k="pop" o={[450, 320]}>
        <Micro x={330} y={262} w={240} h={116} />
      </P>
      <P d={8} k="right">
        <path d="M740 320H620M620 320l26-22M620 320l26 22" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
        <T x={745} y={270} s={44} fill={C.orange}>
          altura
        </T>
        <T x={745} y={395} s={44} fill={C.orange}>
          del pecho
        </T>
      </P>
    </g>
  ),
  mic3: () => (
    <g>
      <P d={0}>
        <Cab x={310} y={20} w={280} h={120} n={2} hp="bottom" />
        <rect x={310} y={140} width={280} height={330} fill={C.cabLine} />
        <Cab x={310} y={470} w={280} h={190} dr={2} />
      </P>
      <P d={4} k="pop" o={[450, 210]}>
        <Micro x={330} y={152} w={240} h={116} />
      </P>
      <P d={7} k="pop" o={[450, 370]}>
        <Oven x={330} y={282} w={240} h={176} />
      </P>
    </g>
  ),
  libre: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} />
      </P>
      <P d={4} k="pop" o={[250, 300]}>
        <Sparkle x={220} y={310} r={46} />
      </P>
      <P d={6} k="pop" o={[680, 250]}>
        <Sparkle x={690} y={260} r={60} fill={C.yellow} />
      </P>
      <P d={8} k="pop" o={[450, 220]}>
        <Check x={450} y={230} r={90} />
      </P>
    </g>
  ),

  // 06 bote
  bote1: function Bote1() {
    const f = useCurrentFrame();
    return (
      <g>
        <P d={0}>
          <Base x={90} w={480} n={3} />
        </P>
        <P d={3} k="pop" o={[690, 520]}>
          <Bin x={620} y={H - 230} w={160} h={230} />
        </P>
        {range(3).map((i) => (
          <P key={i} d={6 + i * 2} k="fade">
            <path d={`M${650 + i * 50} ${H - 270}c-20-30 20-40 0-70s20-40 0-70`} fill="none" stroke="#8A9A5B" strokeWidth={10} strokeLinecap="round" transform={`translate(0 ${Math.sin(f / 8 + i) * 8})`} />
          </P>
        ))}
      </g>
    );
  },
  bote2: () => <TrashDrawer />,
  bote3: () => (
    <g>
      <TrashDrawer open={false} />
      <P d={5} k="pop" o={[250, 250]}>
        <Sparkle x={230} y={260} r={56} fill={C.yellow} />
      </P>
      <P d={7} k="pop" o={[700, 200]}>
        <Sparkle x={690} y={220} r={44} />
      </P>
      <P d={9} k="pop" o={[450, 220]}>
        <Check x={450} y={230} r={86} />
      </P>
    </g>
  ),
  bote4: () => <TrashDrawer two />,

  // 07 zoclo
  zoc1: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} />
      </P>
      <P d={5} k="pop" o={[450, 220]}>
        <Q x={450} y={200} r={86} />
      </P>
    </g>
  ),
  zoc2: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} zc={C.orange} />
      </P>
      <P d={5} k="pop" o={[450, 560]}>
        <rect x={300} y={480} width={300} height={90} rx={45} fill={C.orange} />
        <T x={450} y={544} s={54} fill={C.white}>
          ZOCLO
        </T>
        <path d="M450 570v40M450 622l-22-24M450 622l22-24" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
      </P>
    </g>
  ),
  zoc3: function Zoc3() {
    const sw = Math.sin(useCurrentFrame() / 7) * 60;
    return (
      <g>
        <P d={0}>
          <Base x={90} w={720} n={4} zc={C.orange} />
        </P>
        <P d={4} k="fade">
          <g transform={`translate(${sw} 0)`}>
            <line x1={560} y1={250} x2={420} y2={630} stroke={C.wood} strokeWidth={16} strokeLinecap="round" />
            <rect x={340} y={620} width={160} height={40} rx={14} fill={C.blue} />
          </g>
          <ellipse cx={420} cy={656} rx={240} ry={8} fill={C.blue} opacity={0.5} />
        </P>
      </g>
    );
  },
  zoc4: () => (
    <g>
      <P d={0}>
        <Base x={90} w={720} n={4} zoclo={false} />
      </P>
      <P d={4} k="fade">
        <path d={`M90 ${H}c40-70 100-40 180-60s120 30 180 0 140-30 180 10 120-10 180 50z`} fill={C.woodDark} />
        <ellipse cx={450} cy={H - 4} rx={400} ry={12} fill={C.blue} />
        <Drop x={200} y={560} />
        <Drop x={700} y={570} />
      </P>
      <P d={9} k="pop" o={[450, 250]}>
        <Cross x={450} y={240} r={86} />
      </P>
    </g>
  ),

  // 08 jaladera
  jal1: () => (
    <g>
      <P d={0} k="left">
        <Door x={110} />
      </P>
      <P d={2} k="right">
        <Door x={530} hd="none" />
      </P>
      <P d={6} k="pop" o={[450, 350]}>
        <Q x={450} y={350} r={76} />
      </P>
    </g>
  ),
  jal2: () => (
    <g>
      <P d={0}>
        <Door x={290} w={320} />
      </P>
      <P d={5} k="pop" o={[560, 350]}>
        <circle cx={562} cy={350} r={130} fill="none" stroke={C.orange} strokeWidth={10} strokeDasharray="20 16" />
      </P>
    </g>
  ),
  jal3: () => (
    <g>
      <P d={0}>
        <Door x={290} w={320} hd="groove" />
      </P>
      <P d={5} k="pop" o={[450, 130]}>
        <path d="M450 40v50M450 100l-22-24M450 100l22-24" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
        <T x={700} y={140} s={44} fill={C.orange}>
          uñero
        </T>
      </P>
    </g>
  ),
  jal4: function Jal4() {
    const f = useCurrentFrame();
    const r = ((f % 30) / 30) * 110;
    return (
      <g>
        <P d={0}>
          <Door x={290} w={320} hd="none" />
        </P>
        <P d={4} k="fade">
          <circle cx={450} cy={350} r={20 + r} fill="none" stroke={C.orange} strokeWidth={10} opacity={1 - r / 110} />
          <circle cx={450} cy={350} r={24} fill={C.orange} />
        </P>
        <P d={8} k="pop" o={[720, 350]}>
          <T x={740} y={340} s={50} fill={C.orange}>
            push
          </T>
        </P>
      </g>
    );
  },

  // 09 triángulo
  tri1: () => <Triangle />,
  tri2: () => (
    <g>
      <P d={0}>
        <Stove x={70} w={190} />
        <T x={165} y={340} s={38} fill={C.orange}>
          1 ESTUFA
        </T>
      </P>
      <P d={4}>
        <Base x={340} w={220} n={2} />
        <Sink x={375} />
        <T x={450} y={250} s={34} fill={C.orange}>
          2 FREGADERO
        </T>
      </P>
      <P d={8}>
        <Fridge x={650} w={180} h={430} />
        <T x={740} y={200} s={38} fill={C.orange}>
          3 REFRI
        </T>
      </P>
    </g>
  ),
  tri3: () => <Triangle check />,

  // 10 café
  cafe1: Cup,
  cafe2: () => (
    <g>
      <P d={0}>
        <Base x={230} w={440} n={2} />
      </P>
      <P d={3} k="down">
        <rect x={230} y={130} width={440} height={18} fill={C.wood} />
        {range(4).map((i) => (
          <g key={i}>
            <rect x={262 + i * 100} y={76} width={56} height={54} rx={8} fill={[C.orange, C.blue, C.red, C.green][i]} />
            <path d={`M${318 + i * 100} 90h14v24h-14`} fill="none" stroke={[C.orange, C.blue, C.red, C.green][i]} strokeWidth={8} />
          </g>
        ))}
      </P>
      <P d={6} k="pop" o={[450, 300]}>
        <rect x={370} y={220} width={160} height={174} rx={14} fill={C.cab} />
        <rect x={392} y={300} width={116} height={94} fill={C.cabLine} />
        <rect x={424} y={340} width={52} height={54} rx={6} fill={C.top} />
        <circle cx={410} cy={258} r={12} fill={C.red} />
        <rect x={436} y={248} width={72} height={20} rx={6} fill={C.steelDark} />
      </P>
    </g>
  ),
  cafe3: function Cafe3() {
    const s = useA(4, 0.8);
    return (
      <g>
        <P d={0}>
          <Base x={230} w={440} n={1} dr={3} />
        </P>
        <g transform={`translate(0 ${s * 60})`} opacity={s}>
          <rect x={236} y={H - 256} width={428} height={70} fill={C.cabLine} />
          <rect x={260} y={H - 250} width={84} height={64} rx={8} fill="#5A3B1A" />
          <rect x={360} y={H - 250} width={84} height={64} rx={8} fill={C.white} />
          <path d={`M470 ${H - 240}v50M500 ${H - 240}v50M530 ${H - 240}v50`} stroke={C.steel} strokeWidth={12} strokeLinecap="round" />
          <rect x={570} y={H - 250} width={70} height={64} rx={8} fill={C.orange} />
          <Cab x={230} y={H - 186} w={440} h={74} dr={1} />
        </g>
      </g>
    );
  },

  // 11 banca
  ban1: () => (
    <g>
      <P d={0}>
        <Table x={300} />
      </P>
      <P d={2} k="left">
        <Chair x={200} />
      </P>
      <P d={4} k="right">
        <Chair x={700} flip />
      </P>
      <P d={8} k="pop" o={[450, 180]}>
        <Dim x1={150} y1={200} x2={750} y2={200} label="¡apretado!" color={C.red} />
      </P>
    </g>
  ),
  ban2: () => (
    <g>
      <P d={0} k="fade">
        <rect x={90} y={0} width={24} height={H} fill={C.floor} />
      </P>
      <Bench />
      <P d={4} k="right">
        <Table x={520} w={280} />
      </P>
    </g>
  ),
  ban3: () => (
    <Bench>
      {[C.blue, C.red, C.green, C.yellow].map((c, i) => (
        <P key={i} d={4 + i * 2} k="pop" o={[190 + i * 135, 300]}>
          <Person x={190 + i * 135} y={H - 190} c={c} />
        </P>
      ))}
      <P d={13} k="pop" o={[780, 200]}>
        <circle cx={780} cy={200} r={66} fill={C.green} />
        <T x={780} y={222} s={64} fill={C.white}>
          +2
        </T>
      </P>
    </Bench>
  ),
  ban4: () => <Bench lid />,

  // 12 cabecera
  cab1: () => <Bed stage={1} />,
  cab2: () => <Bed stage={2} />,
  cab3: () => <Bed stage={3} />,
  cab4: () => <Bed stage={4} />,

  // 13 baño
  bath1: function Bath1() {
    const f = useCurrentFrame();
    return (
      <Vanity>
        {range(4).map((i) => {
          const y = ((f * 6 + i * 70) % 260) + 330;
          return <Drop key={i} x={180 + i * 180} y={y} r={18} />;
        })}
      </Vanity>
    );
  },
  bath2: () => (
    <g>
      <P d={0}>
        <rect x={150} y={380} width={600} height={120} rx={10} fill={C.wood} />
        <rect x={150} y={380} width={600} height={24} rx={10} fill={C.cab} />
        <rect x={150} y={476} width={600} height={24} rx={10} fill={C.cab} />
        <T x={450} y={456} s={40} fill={C.white}>
          RESISTE LA HUMEDAD
        </T>
      </P>
      {range(3).map((i) => (
        <P key={i} d={3 + i * 2} k="down">
          <Drop x={270 + i * 180} y={330} r={34} />
        </P>
      ))}
      <P d={10} k="pop" o={[450, 180]}>
        <Check x={450} y={150} r={76} />
      </P>
    </g>
  ),
  bath3: () => (
    <Vanity float>
      <P d={6} k="pop" o={[450, 600]}>
        <Dim x1={450} y1={H - 104} x2={450} y2={H - 6} label="libre" />
      </P>
    </Vanity>
  ),
  bath4: () => <Vanity float open />,

  // 14 niños
  nin1: function Nin1() {
    const p = useA(4, 1.4, Easing.inOut(Easing.quad));
    return (
      <g>
        <P d={0}>
          <rect x={620} y={60} width={70} height={600} rx={8} fill={C.yellow} />
          {range(12).map((i) => (
            <line key={i} x1={620} x2={i % 2 ? 650 : 664} y1={110 + i * 46} y2={110 + i * 46} stroke={C.ink} strokeWidth={5} />
          ))}
        </P>
        <P d={2} k="fade">
          <g transform={`translate(380 ${H}) scale(${1.3 + p * 1.1})`}>
            <circle cx={0} cy={-150} r={34} fill="#E9B98F" />
            <path d="M-44 0v-70a44 44 0 0 1 88 0v70z" fill={C.orange} />
          </g>
          <path d={`M560 ${H - 250 - p * 190}h50`} stroke={C.red} strokeWidth={10} strokeLinecap="round" />
        </P>
      </g>
    );
  },
  nin2: function Nin2() {
    const m = Math.sin(useCurrentFrame() / 9) * 26;
    return (
      <Desk>
        <P d={3} k="fade">
          <rect x={150} y={60} width={16} height={300} fill={C.steelDark} />
          <rect x={654} y={60} width={16} height={300} fill={C.steelDark} />
          <rect x={150} y={90} width={520} height={18} fill={C.wood} />
          <g transform={`translate(0 ${m})`}>
            <rect x={150} y={230} width={520} height={18} fill={C.orange} />
            <rect x={200} y={150} width={30} height={80} fill={C.blue} />
            <rect x={236} y={166} width={30} height={64} fill={C.red} />
            <rect x={272} y={140} width={30} height={90} fill={C.green} />
          </g>
          <path d="M750 180v120M750 180l-22 26M750 180l22 26M750 300l-22-26M750 300l22-26" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
        </P>
      </Desk>
    );
  },
  nin3: function Nin3() {
    const s = useA(6, 0.8);
    return (
      <g>
        <P d={0}>
          <rect x={90} y={H - 420} width={40} height={420} rx={10} fill={C.wood} />
          <rect x={770} y={H - 300} width={40} height={300} rx={10} fill={C.wood} />
          <rect x={130} y={H - 290} width={640} height={90} rx={16} fill={C.blue} />
          <rect x={150} y={H - 340} width={170} height={70} rx={26} fill={C.white} stroke={C.topLine} strokeWidth={3} />
          <Cab x={130} y={H - 200} w={640} h={200} n={2} dr={1} />
        </P>
        <g transform={`translate(0 ${s * 30})`} opacity={s}>
          <rect x={136} y={H - 200} width={308} height={60} fill={C.cabLine} />
          <circle cx={200} cy={H - 176} r={30} fill={C.red} />
          <rect x={250} y={H - 196} width={56} height={56} rx={8} fill={C.yellow} />
          <path d={`M340 ${H - 140}l34-60 34 60z`} fill={C.green} />
          <Cab x={130} y={H - 140} w={320} h={140} dr={1} />
        </g>
      </g>
    );
  },
  nin4: function Nin4() {
    const p = useA(8, 1.2, Easing.inOut(Easing.quad));
    return (
      <g>
        <P d={0}>
          <rect x={200} y={30} width={500} height={630} fill={C.wood} />
          <rect x={216} y={46} width={468} height={598} fill={C.wall} />
        </P>
        <P d={3} k="fade">
          <rect x={216} y={110} width={468} height={10} rx={5} fill="none" stroke={C.steelDark} strokeWidth={4} strokeDasharray="14 12" />
          <g transform={`translate(0 ${-p * 200})`}>
            <rect x={216} y={310} width={468} height={12} rx={6} fill={C.steelDark} />
            {[C.orange, C.blue, C.red, C.green].map((c, i) => (
              <Hanger key={i} x={290 + i * 110} y={316} c={c} h={90} />
            ))}
          </g>
          <path d="M780 330V130M780 130l-24 28M780 130l24 28" stroke={C.orange} strokeWidth={10} strokeLinecap="round" fill="none" />
        </P>
      </g>
    );
  },

  // 15 librero
  lib1: () => (
    <g>
      <P d={0} k="fade">
        <rect x={90} y={20} width={720} height={640} fill="none" stroke={C.steelDark} strokeWidth={6} strokeDasharray="24 18" />
      </P>
      <P d={4} k="pop">
        <Q x={450} y={330} r={100} />
      </P>
    </g>
  ),
  lib2: () => (
    <Bookcase>
      <P d={5} k="pop">
        <rect x={250} y={270} width={400} height={130} rx={20} fill={C.orange} />
        <T x={450} y={326} s={40} fill={C.white}>
          DE PISO A TECHO
        </T>
        <T x={450} y={374} s={34} fill={C.white} w={700}>
          de lado a lado
        </T>
      </P>
    </Bookcase>
  ),
  lib3: () => <Bookcase books doors />,
  lib4: () => (
    <g>
      <P d={0}>
        <rect x={110} y={120} width={24} height={150} fill={C.wood} />
        <rect x={766} y={120} width={24} height={150} fill={C.wood} />
        <path d="M134 230Q450 320 766 230v22Q450 342 134 252z" fill={C.wood} />
        {range(9).map((i) => (
          <rect key={i} x={170 + i * 62} y={130 + Math.sin((i / 8) * Math.PI) * 44} width={50} height={104} rx={4} fill={[C.orange, C.blue, C.red, C.green][i % 4]} />
        ))}
      </P>
      <P d={4} k="pop" o={[450, 80]}>
        <Cross x={450} y={70} r={50} />
      </P>
      <P d={8}>
        <rect x={110} y={420} width={24} height={150} fill={C.wood} />
        <rect x={766} y={420} width={24} height={150} fill={C.wood} />
        <rect x={134} y={530} width={632} height={22} fill={C.wood} />
        <rect x={438} y={552} width={24} height={108} fill={C.orange} />
        {range(9).map((i) => (
          <rect key={i} x={170 + i * 62} y={426} width={50} height={104} rx={4} fill={[C.green, C.red, C.blue, C.orange][i % 4]} />
        ))}
      </P>
      <P d={12} k="pop" o={[450, 380]}>
        <Check x={450} y={376} r={50} />
      </P>
    </g>
  ),

  // 16 vestidor
  ves1: () => (
    <g>
      <P d={0} k="left">
        <Cab x={90} y={150} w={300} h={510} n={2} hp="mid" />
      </P>
      <P d={3} k="right">
        <g transform="translate(450 110) scale(0.6 0.834)">
          <ClosetOpen />
        </g>
      </P>
      <P d={7} k="pop" o={[450, 110]}>
        <T x={450} y={150} s={130} fill={C.red}>
          ≠
        </T>
      </P>
    </g>
  ),
  ves2: () => (
    <g>
      <P d={0} k="fade">
        <rect x={90} y={20} width={720} height={640} fill={C.top} stroke={C.topLine} strokeWidth={4} />
      </P>
      <P d={2}>
        <Cab x={170} y={90} w={560} h={570} n={3} hp="mid" />
      </P>
      <P d={7} k="pop" o={[450, 60]}>
        <T x={450} y={70} s={40} fill={C.orange}>
          dentro de la pared
        </T>
      </P>
    </g>
  ),
  ves3: () => <ClosetOpen wide />,
  ves4: function Ves4() {
    const p = useA(5, 0.9);
    return (
      <g>
        <P d={0}>
          <rect x={280} y={80} width={340} height={580} fill={C.wood} />
          <rect x={300} y={100} width={300} height={560} fill={C.yellow} opacity={0.5} />
        </P>
        <P d={3} k="fade">
          <Hanger x={450} y={250} c={C.orange} h={170} />
        </P>
        <g transform={`translate(300 0) scale(${1 - p * 0.72} 1) translate(-300 0)`}>
          <P d={1}>
            <rect x={300} y={100} width={300} height={560} fill={C.cab} />
            <circle cx={570} cy={390} r={14} fill={C.gold} />
          </P>
        </g>
        <P d={10} k="pop" o={[720, 180]}>
          <Sparkle x={720} y={180} r={60} />
        </P>
      </g>
    );
  },

  // 17 bar
  bar1: function Bar1() {
    const p = useA(3, 0.6, Easing.out(Easing.back(2)));
    return (
      <g>
        <g transform={`rotate(${p * 16} 330 600)`}>
          <P d={0}>
            <path d="M240 160h180l-20 190a70 70 0 0 1-140 0z" fill={C.blue} />
            <path d="M250 250h160l-10 100a70 70 0 0 1-140 0z" fill={C.orange} />
            <rect x={320} y={420} width={20} height={150} fill={C.steelDark} />
            <rect x={260} y={570} width={140} height={20} rx={10} fill={C.steelDark} />
          </P>
        </g>
        <g transform={`rotate(${-p * 16} 570 600)`}>
          <P d={1}>
            <path d="M480 160h180l-20 190a70 70 0 0 1-140 0z" fill={C.blue} />
            <path d="M490 250h160l-10 100a70 70 0 0 1-140 0z" fill={C.orange} />
            <rect x={560} y={420} width={20} height={150} fill={C.steelDark} />
            <rect x={500} y={570} width={140} height={20} rx={10} fill={C.steelDark} />
          </P>
        </g>
        <P d={7} k="pop" o={[450, 110]}>
          <Sparkle x={450} y={100} r={70} fill={C.yellow} />
        </P>
      </g>
    );
  },
  bar2: () => <BarCab />,
  bar3: () => <BarCab closed />,
  bar4: () => (
    <g>
      <P d={0}>
        <rect x={150} y={H - 330} width={480} height={330} fill={C.cab} />
        <rect x={130} y={H - 352} width={620} height={26} rx={6} fill={C.wood} />
      </P>
      <P d={3} k="pop" o={[300, 250]}>
        <Bottle x={250} y={H - 352} c={C.green} />
        <Glass x={330} y={H - 352} />
        <Glass x={390} y={H - 352} />
      </P>
      <P d={5}>
        <Stool x={700} h={230} />
      </P>
      <P d={8} k="pop" o={[450, 160]}>
        <Dim x1={130} y1={170} x2={750} y2={170} label="a tu espacio" />
      </P>
    </g>
  ),

  // 18 oficina
  ofi1: () => <Reception />,
  ofi2: () => <Reception logo />,
  ofi3: () => (
    <g>
      <P d={0}>
        <Cab x={90} y={H - 420} w={170} h={420} dr={4} fill={C.steelDark} />
      </P>
      <P d={2}>
        <Cab x={280} y={H - 420} w={170} h={420} dr={4} fill={C.steelDark} />
      </P>
      <P d={5}>
        <g transform="translate(480 250) scale(0.46 0.62)">
          <rect x={90} y={20} width={720} height={640} fill={C.wood} />
          {range(3).map((c) =>
            range(4).map((r) => <rect key={`${c}${r}`} x={104 + c * 236} y={34 + r * 156} width={220} height={142} fill={C.wall} />),
          )}
          {range(3).map((c) =>
            range(4).map((r) =>
              range(5).map((b) => (
                <rect key={`${c}${r}${b}`} x={116 + c * 236 + b * 34} y={76 + r * 156} width={28} height={100} fill={[C.orange, C.blue, C.red, C.green, C.yellow][(c + r + b) % 5]} />
              )),
            ),
          )}
        </g>
      </P>
    </g>
  ),
  ofi4: () => (
    <Desk>
      <P d={3} k="pop" o={[330, 300]}>
        <rect x={220} y={H - 440} width={230} height={140} rx={10} fill={C.ink} />
        <rect x={232} y={H - 428} width={206} height={116} fill={C.blue} />
        <rect x={322} y={H - 300} width={26} height={30} fill={C.steelDark} />
      </P>
      <P d={6} k="left">
        <g transform="translate(-10 0)">
          <Chair x={130} />
        </g>
      </P>
    </Desk>
  ),

  // 19 bisagra
  bis1: function Bis1() {
    const p = useA(4, 0.6, Easing.out(Easing.back(2)));
    return (
      <g>
        <P d={0}>
          <Door x={170} w={270} />
        </P>
        <g transform={`rotate(${p * 5} 460 110)`}>
          <P d={1}>
            <rect x={460} y={110} width={270} height={480} rx={6} fill={C.cab} />
            <rect x={476} y={250} width={16} height={200} rx={8} fill={C.gold} />
          </P>
        </g>
        <P d={9} k="pop" o={[600, 350]}>
          <Cross x={610} y={350} r={70} />
        </P>
      </g>
    );
  },
  bis2: () => <Hinge />,
  bis3: () => <Hinge arrows />,
  bis4: () => (
    <g>
      <P d={0}>
        <Door x={170} w={270} />
        <g transform="translate(900 0) scale(-1 1)">
          <Door x={170} w={270} />
        </g>
      </P>
      <P d={5} k="pop" o={[450, 350]}>
        <Check x={450} y={350} r={90} />
      </P>
    </g>
  ),
};
