import { TAPIZ_KINDS, type TapizKind } from '../data/tapiz'

type Dims = { kind: TapizKind; ancho: number; fondo: number; alto: number; asiento: number; capitonado?: boolean }

const WOOD = '#96683f'
const WOOD_TOP = '#b07f55'
const WOOD_SIDE = '#7a5233'
const FAB = '#d5deda'
const FAB_TOP = '#e8eeec'
const FAB_SIDE = '#b9c5c1'
const LINE = '#5d564c'

/** Boceto en perspectiva del mueble tapizado con sus proporciones (y las medidas si `labels`). */
export default function TapizSketch({ spec: s, size = 160, labels = false }: { spec: Dims; size?: number; labels?: boolean }) {
  const k = s.kind
  const cab = k === 'cabecera'
  const A = s.ancho, H = s.alto, F = cab ? 8 : s.fondo, S = cab ? 0 : s.asiento
  const brazos = k === 'silla_brazos' || k === 'sillon' || k === 'loveseat'
  const respaldo = !cab && k !== 'banca'
  const grande = k === 'sillon' || k === 'loveseat'
  const leg = grande || k === 'banca' || k === 'banca_resp' ? 6 : 4.5
  const eA = grande ? 14 : 9
  const brazoAlto = S + (grande ? 20 : 18)
  // Perspectiva caballera: el fondo va hacia arriba a la derecha, a la mitad.
  const cx = Math.cos(Math.PI / 6) * 0.5, cy = Math.sin(Math.PI / 6) * 0.5
  const pt = (x: number, y: number, z: number): [number, number] => [x + z * cx, -y - z * cy]
  const faces: { d: string; fill: string }[] = []
  const dots: [number, number][] = []
  const poly = (ps: [number, number][], fill: string) => faces.push({ d: `M${ps.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, fill })
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: [string, string, string]) => {
    poly([pt(x0, y1, z0), pt(x1, y1, z0), pt(x1, y1, z1), pt(x0, y1, z1)], c[0])
    poly([pt(x1, y0, z0), pt(x1, y0, z1), pt(x1, y1, z1), pt(x1, y1, z0)], c[2])
    poly([pt(x0, y0, z0), pt(x1, y0, z0), pt(x1, y1, z0), pt(x0, y1, z0)], c[1])
  }
  const wood: [string, string, string] = [WOOD_TOP, WOOD, WOOD_SIDE]
  const fab: [string, string, string] = [FAB_TOP, FAB, FAB_SIDE]
  const tuft = (x0: number, x1: number, y0: number, y1: number, z: number, top = false) => {
    if (s.capitonado === false) return
    const nx = Math.max(2, Math.round((x1 - x0) / 13)), ny = Math.max(2, Math.round((y1 - y0) / 13))
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = x0 + ((i + 0.5 + (j % 2 ? 0.25 : -0.25)) * (x1 - x0)) / nx
      const v = y0 + ((j + 0.5) * (y1 - y0)) / ny
      dots.push(top ? pt(x, z, v) : pt(x, v, z))
    }
  }
  if (cab) {
    box(0, 5, 0, H, 2, 8, wood)
    box(A - 5, A, 0, H, 2, 8, wood)
    box(5, A - 5, 40, H - 4, 0, 6, fab)
    tuft(8, A - 8, 44, H - 8, 0)
    box(0, A, H - 4, H, 0, 8, wood)
  } else {
    const legY = brazos ? brazoAlto : S - eA
    const backTop = respaldo ? H : S - eA
    // Patas traseras y respaldo, luego el asiento, los brazos y las patas de enfrente.
    box(0, leg, 0, backTop, F - leg, F, wood)
    box(A - leg, A, 0, backTop, F - leg, F, wood)
    if (respaldo) {
      box(leg, A - leg, S, H - 2, F - leg - 7, F - leg, fab)
      tuft(leg + 3, A - leg - 3, S + 6, H - 6, F - leg - 7)
    }
    box(0, A, S - eA - 7, S - eA, 0, F, wood)
    box(0, A, S - eA, S, 0, F - (respaldo ? leg + 7 : 0), fab)
    if (!respaldo) tuft(4, A - 4, 4, F - 4, S, true)
    if (A > 150) box(A / 2 - leg / 2, A / 2 + leg / 2, 0, S - eA - 7, 0, leg, wood)
    if (brazos) {
      box(-1, leg + 1, brazoAlto - 4, brazoAlto, -2, F, wood)
      box(A - leg - 1, A + 1, brazoAlto - 4, brazoAlto, -2, F, wood)
    }
    box(0, leg, 0, legY, 0, leg, wood)
    box(A - leg, A, 0, legY, 0, leg, wood)
  }
  const all = faces.flatMap((f) => f.d.slice(1, -1).split('L').map((p) => p.split(' ').map(Number)))
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1])
  const pad = labels ? 22 : 4
  const x0 = Math.min(...xs) - pad - 4, y0 = Math.min(...ys) - 4, w = Math.max(...xs) - x0 + 8, h = Math.max(...ys) - y0 + (labels ? 16 : 6)
  const sw = Math.max(w, h) / 160
  const name = TAPIZ_KINDS[k]?.n ?? 'Mueble tapizado'
  return (
    <svg viewBox={`${x0} ${y0} ${w} ${h}`} width={size} height={(size * h) / w} role="img" aria-label={`Boceto: ${name}`} style={{ display: 'block', maxWidth: '100%' }}>
      <ellipse cx={A / 2 + (F * cx) / 2} cy={-(F * cy) / 2 + 1} rx={A * 0.56 + F * cx * 0.5} ry={Math.max(3, F * 0.16)} fill="#000" opacity={0.1} />
      {faces.map((f, i) => {
        const soft = f.fill === FAB || f.fill === FAB_TOP || f.fill === FAB_SIDE
        // La tela lleva un contorno grueso de su mismo color: redondea las esquinas y se ve acojinada.
        return <path key={i} d={f.d} fill={f.fill} stroke={soft ? f.fill : LINE} strokeWidth={(soft ? 3.2 : 0.6) * sw} strokeLinejoin="round" paintOrder="stroke" />
      })}
      {faces.filter((f) => f.fill === FAB).map((f, i) => <path key={`o${i}`} d={f.d} fill="none" stroke="#9aa8a4" strokeWidth={0.5 * sw} strokeLinejoin="round" opacity={0.7} transform="translate(0 0)" />)}
      {dots.map(([x, y], i) => <circle key={`d${i}`} cx={x} cy={y} r={0.9 * sw} fill={LINE} opacity={0.55} />)}
      {labels && (
        <g fill="currentColor" fontSize={9 * sw} textAnchor="middle">
          <text x={A / 2} y={8 * sw + 4}>{A} cm</text>
          <text x={-12 * sw} y={-H / 2} transform={`rotate(-90 ${-12 * sw} ${-H / 2})`}>{H} cm</text>
          {!cab && <text x={A + (F * cx) / 2 + 6 * sw} y={-(F * cy) / 2 + 4 * sw} textAnchor="start">{F}</text>}
        </g>
      )}
    </svg>
  )
}
