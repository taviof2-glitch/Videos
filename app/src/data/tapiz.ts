// Muebles tapizados con estructura de madera sólida: sillas con o sin brazos, periquera, sillón, love seat, bancas y
// cabecera. De las medidas salen las piezas de madera (pies tablares), la tela, la espuma, el triplay del asiento y
// respaldo, los botones del capitonado, el barniz y las horas. Cada tipo trae medidas estándar que se pueden cambiar.
import type { QuoterConfig } from './quoter'
import type { Shape, Sketch } from './sketch'

export type TapizKind = 'silla_brazos' | 'silla' | 'periquera' | 'sillon' | 'loveseat' | 'banca' | 'banca_resp' | 'cabecera'

export type TapizSpec = {
  kind: TapizKind
  /** Medidas en cm. En la cabecera, `fondo` y `asiento` no se usan. */
  ancho: number; fondo: number; alto: number; asiento: number
  capitonado: boolean
  /** Precio del pie tablar de la madera ($). */
  precioPt: number
  /** Tela por metro lineal de 1.40 m de ancho ($). */
  telaM: number
  /** Hule espuma: $ por m² por cada cm de grueso. */
  espuma: number
  /** Hoja de triplay de 12 mm para asiento y respaldo ($). */
  triplayHoja: number
  boton: number
  /** Grapas, pegamento, cinchos, guata y tornillos, por mueble ($). */
  insumos: number
  /** % de desperdicio de la madera. */
  desperdicio: number
  /** Horas por pieza de madera (cortar, ensamblar y lijar). */
  hPieza: number
  /** Horas de tapicería por m² tapizado. */
  hTapizM2: number
  hBoton: number
}

type Base = { n: string; ancho: number; fondo: number; alto: number; asiento: number; capitonado: boolean; /** Ajuste de horas de este mueble (1 = normal). */ fh?: number }
export const TAPIZ_KINDS: Record<TapizKind, Base> = {
  silla_brazos: { n: 'Silla con brazos tapizada', ancho: 55, fondo: 58, alto: 88, asiento: 47, capitonado: true, fh: 0.82 },
  silla: { n: 'Silla tapizada sin brazos', ancho: 46, fondo: 52, alto: 95, asiento: 47, capitonado: true },
  periquera: { n: 'Periquera tapizada', ancho: 44, fondo: 46, alto: 105, asiento: 75, capitonado: true },
  sillon: { n: 'Sillón individual tapizado', ancho: 75, fondo: 78, alto: 85, asiento: 43, capitonado: true },
  loveseat: { n: 'Love seat (2 plazas) tapizado', ancho: 140, fondo: 80, alto: 85, asiento: 43, capitonado: true },
  banca: { n: 'Banca capitonada', ancho: 120, fondo: 40, alto: 46, asiento: 46, capitonado: true },
  banca_resp: { n: 'Banca tapizada con respaldo', ancho: 120, fondo: 48, alto: 85, asiento: 46, capitonado: true },
  cabecera: { n: 'Cabecera capitonada', ancho: 160, fondo: 0, alto: 120, asiento: 0, capitonado: true },
}
export const CABECERA_SIZES: [string, number][] = [['Individual', 100], ['Matrimonial', 140], ['Queen', 160], ['King', 200]]

export const TAPIZ_PRICES = { precioPt: 45, telaM: 180, espuma: 38, triplayHoja: 650, boton: 2.5, insumos: 60, desperdicio: 15, hPieza: 0.28, hTapizM2: 1.8, hBoton: 0.03 }
export const tapizOf = (kind: TapizKind, prev?: Partial<TapizSpec>): TapizSpec => {
  const { n: _n, fh: _fh, ...b } = TAPIZ_KINDS[kind]
  return { ...TAPIZ_PRICES, ...prev, ...b, kind }
}
export const DEFAULT_TAPIZ: TapizSpec = tapizOf('silla_brazos')

/** Pieza de madera: grueso × ancho en pulgadas comerciales y largo en cm. */
export type TapizPiece = { n: string; q: number; grueso: number; ancho: number; largoCm: number; pt: number }
export type TapizResult = {
  piezas: TapizPiece[]; pt: number
  /** Tapizado (asiento y respaldo, m²), tela (metros lineales), botones. */
  tapizM2: number; telaM: number; botones: number
  /** Hule espuma por grueso (cm → m²) y m² de triplay de 12 mm. */
  espumas: { cm: number; m2: number }[]; triplayM2: number
  materialPesos: number; horas: number
  notas: string[]
}

const r1 = (x: number) => Math.round(x * 10) / 10
const pt = (g: number, a: number, cm: number) => (g * a * (cm / 30.48)) / 12
// Medida real de la madera cepillada (cm) para el barniz.
const real = (inch: number) => (inch <= 1 ? 2 : inch * 2.54 - 0.6)

/** Piezas, materiales y horas de un mueble tapizado. Devuelve el porqué si las medidas no sirven. */
export function tapiz(s: TapizSpec, cfg: Pick<QuoterConfig, 'barnizM2' | 'hBarniz'>): TapizResult | { error: string } {
  const A = s.ancho, F = s.fondo, H = s.alto, S = s.asiento
  const k = s.kind
  const cab = k === 'cabecera'
  if (!(A >= 30) || A > 300) return { error: 'Pon un ancho entre 30 y 300 cm.' }
  if (!(H >= 30) || H > 200) return { error: 'Pon un alto entre 30 y 200 cm.' }
  const brazos = k === 'silla_brazos' || k === 'sillon' || k === 'loveseat'
  const respaldo = !cab && k !== 'banca'
  if (!cab) {
    if (!(F >= 25) || F > 120) return { error: 'Pon un fondo entre 25 y 120 cm.' }
    if (!(S >= 20) || S > H) return { error: 'El alto del asiento debe ser menor o igual al alto total.' }
    if (respaldo && H - S < 20) return { error: 'Para que lleve respaldo, el alto total debe ser al menos 20 cm más que el asiento.' }
  }
  const grande = k === 'sillon' || k === 'loveseat' || k === 'banca' || k === 'banca_resp'
  const pata: [number, number] = grande ? [2, 3] : [2, 2]
  const brazoAlto = S + (grande ? 20 : 18)
  const centro = !cab && A > 150
  const pz: Omit<TapizPiece, 'pt'>[] = cab
    ? [
        { n: 'Postes del marco', q: 2, grueso: 2, ancho: 3, largoCm: H },
        { n: 'Travesaño de arriba', q: 1, grueso: 1, ancho: 4, largoCm: A },
        { n: 'Travesaños del panel', q: 2, grueso: 1, ancho: 3, largoCm: A },
      ]
    : [
        { n: 'Patas delanteras', q: 2, grueso: pata[0], ancho: pata[1], largoCm: brazos ? brazoAlto : S - 5 },
        { n: respaldo ? 'Patas traseras (suben al respaldo)' : 'Patas traseras', q: 2, grueso: pata[0], ancho: pata[1], largoCm: respaldo ? H : S - 5 },
        { n: 'Faldón de frente y atrás', q: 2, grueso: 1, ancho: 3, largoCm: A },
        { n: 'Faldón de los costados', q: 2, grueso: 1, ancho: 3, largoCm: F },
        { n: k === 'periquera' ? 'Chambranas y reposapiés' : 'Chambranas de abajo', q: k === 'periquera' ? 4 : 2, grueso: 1, ancho: 2, largoCm: F },
        ...(k === 'banca' || k === 'banca_resp' || k === 'loveseat' ? [{ n: 'Chambrana a lo largo', q: 1, grueso: 1, ancho: 2, largoCm: A }] : []),
        ...(brazos ? [{ n: 'Brazos', q: 2, grueso: 1, ancho: grande ? 4 : 3, largoCm: F + 5 }] : []),
        ...(respaldo ? [{ n: 'Travesaños del respaldo', q: 2, grueso: 1, ancho: 3, largoCm: A }] : []),
        ...(centro ? [{ n: 'Patas al centro', q: 2, grueso: pata[0], ancho: pata[1], largoCm: S - 5 }, { n: 'Travesaño al centro', q: 1, grueso: 1, ancho: 3, largoCm: F }] : []),
      ]
  const piezas = pz.map((p) => ({ ...p, pt: r1(pt(p.grueso, p.ancho, p.largoCm) * p.q) }))
  const ptTotal = r1(piezas.reduce((t, p) => t + p.pt, 0) * (1 + Math.max(0, s.desperdicio) / 100))
  // Tapizado: asiento y respaldo (o el panel de la cabecera), con su espuma.
  const eAsiento = cab ? 0 : k === 'sillon' || k === 'loveseat' ? 12 : 8
  const eResp = cab ? 5 : k === 'sillon' || k === 'loveseat' ? 10 : 5
  const asientoM2 = cab ? 0 : (A * F) / 1e4
  const hResp = cab ? H - 40 : respaldo ? Math.max(0, H - S - 8) : 0
  const respM2 = (A * hResp) / 1e4
  const tapizM2 = r1((asientoM2 + respM2) * 100) / 100
  // Tela: cada cara con su grueso y 10 cm para engrapar; el respaldo además se forra por detrás.
  const cara = (a: number, b: number, e: number) => ((a + 2 * e + 10) * (b + 2 * e + 10)) / 1e4
  const telaM2 = (cab ? 0 : cara(A, F, eAsiento)) + (hResp ? cara(A, hResp, eResp) + respM2 : 0)
  const telaM = Math.ceil(((telaM2 * 1.15) / 1.4) * 10) / 10
  const espumaM2cm = asientoM2 * eAsiento + respM2 * eResp
  // Capitonado: en el respaldo (o en el asiento si no lleva), un botón cada 12 cm.
  const capArea = respM2 > 0 ? respM2 : asientoM2
  const botones = s.capitonado ? Math.max(4, Math.round((capArea * 1e4) / 144)) : 0
  const triplay = ((asientoM2 + respM2) * s.triplayHoja) / 2.977
  const maderaM2 = piezas.reduce((t, p) => t + p.q * (2 * (real(p.grueso) + real(p.ancho)) * p.largoCm), 0) / 1e4
  const barniz = maderaM2 * cfg.barnizM2
  const materialPesos = Math.round(ptTotal * s.precioPt + telaM * s.telaM + espumaM2cm * s.espuma + triplay + botones * s.boton + s.insumos + barniz)
  const nPiezas = piezas.reduce((t, p) => t + p.q, 0)
  const horas = r1((TAPIZ_KINDS[k].fh ?? 1) * (nPiezas * s.hPieza + maderaM2 * cfg.hBarniz + (asientoM2 + respM2) * s.hTapizM2 + botones * s.hBoton + 0.3))
  const nombre = TAPIZ_KINDS[k].n
  return {
    piezas, pt: ptTotal, tapizM2, telaM, botones, materialPesos, horas,
    espumas: [{ cm: eAsiento, m2: asientoM2 }, { cm: eResp, m2: respM2 }].filter((e) => e.m2 > 0).reduce<{ cm: number; m2: number }[]>((a, e) => { const x = a.find((y) => y.cm === e.cm); if (x) x.m2 += e.m2; else a.push({ ...e }); return a }, []),
    triplayM2: asientoM2 + respM2,
    notas: [
      cab ? `${nombre} de ${A} cm de ancho y ${H} cm de alto desde el piso; el panel tapizado mide ${A} × ${hResp} cm.` : `${nombre}: ${A} cm de ancho, ${F} de fondo y ${H} de alto; asiento a ${S} cm${brazos ? ` y brazos a ${brazoAlto} cm` : ''}.`,
      `Madera sólida: ${ptTotal} pies tablares (con ${s.desperdicio} % de desperdicio), barnizada.`,
      `Tela: ${telaM} m de 1.40 m de ancho. Espuma: ${cab ? '' : `asiento de ${eAsiento} cm`}${!cab && hResp ? ' y ' : ''}${hResp ? `respaldo de ${eResp} cm` : ''}, sobre triplay de 12 mm.`,
      s.capitonado ? `Capitonado con ${botones} botones forrados.` : 'Tapizado liso, sin capitonado.',
      ...(centro ? ['Por el largo lleva un par de patas al centro.'] : []),
    ],
  }
}

export const tapizName = (s: TapizSpec) => TAPIZ_KINDS[s.kind]?.n ?? 'Mueble tapizado'
export const tapizSummary = (s: TapizSpec) => s.kind === 'cabecera'
  ? `${s.ancho} × ${s.alto} cm, ${s.capitonado ? 'capitonada' : 'lisa'}, marco de madera sólida`
  : `${s.ancho} × ${s.fondo} × ${s.alto} cm (asiento a ${s.asiento} cm), madera sólida${s.capitonado ? ' y capitonado' : ''}`

/**
 * Boceto de frente (para el PDF de la cotización), con la geometría en cm y el eje y hacia abajo: madera en tono madera,
 * tapizado en tono tela y marcas del capitonado.
 */
export function tapizSketch(s: Pick<TapizSpec, 'kind' | 'ancho' | 'alto' | 'asiento' | 'capitonado'>): Sketch {
  const k = s.kind, cab = k === 'cabecera'
  const A = Math.max(30, s.ancho), H = Math.max(30, s.alto), S = cab ? 0 : Math.min(H, Math.max(20, s.asiento))
  const y = (h: number) => r1(H - h)
  const shapes: Shape[] = []
  const box = (x0: number, x1: number, h0: number, h1: number, role: 'top' | 'drawer') => shapes.push({ t: 'rect', x: r1(x0), y: y(h1), w: r1(x1 - x0), h: r1(h1 - h0), role })
  const tuft = (x0: number, x1: number, h0: number, h1: number) => {
    if (!s.capitonado) return
    const nx = Math.max(2, Math.round((x1 - x0) / 13)), ny = Math.max(2, Math.round((h1 - h0) / 13))
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cx = x0 + ((i + 0.5 + (j % 2 ? 0.25 : -0.25)) * (x1 - x0)) / nx, ch = h0 + ((j + 0.5) * (h1 - h0)) / ny
      shapes.push({ t: 'line', role: 'handle', x1: r1(cx - 0.6), y1: y(ch), x2: r1(cx + 0.6), y2: y(ch) })
    }
  }
  if (cab) {
    box(0, 5, 0, H, 'top'); box(A - 5, A, 0, H, 'top')
    box(5, A - 5, 40, H - 4, 'drawer'); tuft(8, A - 8, 44, H - 8)
    box(0, A, H - 4, H, 'top')
  } else {
    const grande = k === 'sillon' || k === 'loveseat'
    const brazos = k === 'silla_brazos' || grande
    const respaldo = k !== 'banca'
    const leg = grande || k === 'banca' || k === 'banca_resp' ? 6 : 4.5
    const eA = grande ? 14 : 9
    const brazo = S + (grande ? 20 : 18)
    box(0, leg, 0, respaldo ? H : S - eA, 'top'); box(A - leg, A, 0, respaldo ? H : S - eA, 'top')
    if (respaldo) { box(leg, A - leg, S, H - 2, 'drawer'); tuft(leg + 3, A - leg - 3, S + 6, H - 6) }
    box(0, A, S - eA - 7, S - eA, 'top')
    box(0, A, S - eA, S, 'drawer')
    if (!respaldo) tuft(4, A - 4, S - eA + 2, S - 2)
    if (k === 'periquera') box(leg, A - leg, 25, 28, 'top')
    if (A > 150) box(A / 2 - leg / 2, A / 2 + leg / 2, 0, S - eA - 7, 'top')
    if (brazos) { box(-1, leg + 2, S, brazo, 'drawer'); box(A - leg - 2, A + 1, S, brazo, 'drawer'); box(-1, leg + 2, brazo - 4, brazo, 'top'); box(A - leg - 2, A + 1, brazo - 4, brazo, 'top') }
  }
  shapes.push({ t: 'text', role: 'dim', x: r1(A / 2), y: r1(H) + 1, text: `${r1(s.ancho)} cm`, anchor: 'middle' })
  shapes.push({ t: 'text', role: 'dim', x: -2, y: r1(H / 2), text: `${r1(s.alto)} cm`, anchor: 'end' })
  const notes = cab ? [] : [`asiento a ${r1(S)} cm`]
  if (s.capitonado) notes.push('capitonado')
  return { w: A, h: H, shapes, notes, tapiz: true }
}
