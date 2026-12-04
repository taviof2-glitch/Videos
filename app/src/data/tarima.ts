// Muebles de madera de tarima (recuperada): bancas, sillón, mesas, jardinera y cabecera. La madera sale de tarimas que
// se desarman: tablas (≈ 9 × 1.8 cm) y barrotes (≈ 9 × 4 cm). De las medidas salen las piezas, cuántas tablas y barrotes
// se ocupan, cuántas tarimas hay que conseguir, el material y las horas (desarmar, cortar, armar, lijar y barnizar).
import { packBoards } from './picnic'
import type { QuoterConfig } from './quoter'

export type TarimaKind = 'banca_resp' | 'banca' | 'sillon' | 'mesa_centro' | 'mesa' | 'jardinera' | 'cabecera'
export type TarimaSpec = {
  kind: TarimaKind
  /** Medidas en cm. En la cabecera el fondo no se usa. */
  ancho: number; fondo: number; alto: number
  /** Rústico = lijado ligero y sin barniz; barniz = bien lijado, sellado y barnizado. */
  acabado: 'rustico' | 'barniz'
  /** Lo que cuesta cada tarima ($). */
  precioTarima: number
  /** Tablas y barrotes buenos que salen de una tarima. */
  tablasPorTarima: number; barrotesPorTarima: number
  /** Largo aprovechable de la tabla y del barrote (cm). */
  largoTabla: number; largoBarrote: number
  /** % de tablas que se rajan al desarmar o salen malas. */
  desperdicio: number
  /** Tornillos y pegamento, y lijas, por mueble ($). */
  tornilleria: number; lija: number
  /** Horas por tarima para desarmar y sacar clavos. */
  hDesarmar: number
  /** Horas por pieza (cortar y armar). */
  hPieza: number
  /** Horas de lijado por m² de madera. */
  hLijadoM2: number
}

type Base = { n: string; ancho: number; fondo: number; alto: number }
export const TARIMA_KINDS: Record<TarimaKind, Base> = {
  banca_resp: { n: 'Banca de tarima con respaldo', ancho: 100, fondo: 50, alto: 85 },
  banca: { n: 'Banca de tarima sin respaldo', ancho: 100, fondo: 35, alto: 45 },
  sillon: { n: 'Sillón de tarima', ancho: 70, fondo: 65, alto: 80 },
  mesa_centro: { n: 'Mesa de centro de tarima', ancho: 100, fondo: 60, alto: 40 },
  mesa: { n: 'Mesa de tarima', ancho: 150, fondo: 80, alto: 76 },
  jardinera: { n: 'Jardinera de tarima', ancho: 80, fondo: 30, alto: 40 },
  cabecera: { n: 'Cabecera de tarima', ancho: 160, fondo: 0, alto: 120 },
}
export const TARIMA_SHORT: Record<TarimaKind, string> = { banca_resp: 'Banca con respaldo', banca: 'Banca', sillon: 'Sillón', mesa_centro: 'Mesa de centro', mesa: 'Mesa', jardinera: 'Jardinera', cabecera: 'Cabecera' }

export const TARIMA_PRICES = { acabado: 'barniz' as const, precioTarima: 80, tablasPorTarima: 9, barrotesPorTarima: 3, largoTabla: 100, largoBarrote: 120, desperdicio: 15, tornilleria: 60, lija: 50, hDesarmar: 0.5, hPieza: 0.12, hLijadoM2: 0.6 }
export const tarimaOf = (kind: TarimaKind, prev?: Partial<TarimaSpec>): TarimaSpec => {
  const { n: _n, ...b } = TARIMA_KINDS[kind]
  return { ...TARIMA_PRICES, ...prev, ...b, kind }
}
export const DEFAULT_TARIMA: TarimaSpec = tarimaOf('banca_resp')

/** Ancho y grueso (cm) de la tabla y del barrote de tarima. */
export const TABLA = { ancho: 9, grueso: 1.8 }
export const BARROTE = { ancho: 9, grueso: 4 }
/** Alto del asiento (cm). */
export const seatOf = (s: Pick<TarimaSpec, 'kind' | 'alto'>) => (s.kind === 'banca' ? s.alto : s.kind === 'sillon' ? Math.min(40, s.alto) : s.kind === 'banca_resp' ? Math.min(43, s.alto) : 0)
/** Cuántas tablas caben en ese ancho, con 1 cm de separación. */
export const slats = (cm: number) => Math.max(1, Math.round(cm / (TABLA.ancho + 1)))

export type TarimaPiece = { n: string; q: number; de: 'tabla' | 'barrote'; largoCm: number }
export type TarimaResult = {
  piezas: TarimaPiece[]
  tablas: number; barrotes: number; tarimas: number
  maderaM2: number; materialPesos: number; horas: number
  notas: string[]
}

const r1 = (x: number) => Math.round(x * 10) / 10

/** Piezas, tarimas, material y horas de un mueble de tarima. Devuelve el porqué si las medidas no sirven. */
export function tarima(s: TarimaSpec, cfg: Pick<QuoterConfig, 'barnizM2' | 'hBarniz'>): TarimaResult | { error: string } {
  const A = s.ancho, F = s.fondo, H = s.alto, k = s.kind
  const cab = k === 'cabecera'
  if (!(A >= 30) || A > 300) return { error: 'Pon un ancho entre 30 y 300 cm.' }
  if (!(H >= 20) || H > 220) return { error: 'Pon un alto entre 20 y 220 cm.' }
  if (!cab && (!(F >= 20) || F > 150)) return { error: 'Pon un fondo entre 20 y 150 cm.' }
  const S = seatOf(s)
  if ((k === 'banca_resp' || k === 'sillon') && H - S < 25) return { error: 'Para que lleve respaldo, el alto total debe ser de al menos 70 cm.' }
  if (cab && H < 80) return { error: 'La cabecera debe medir al menos 80 cm de alto desde el piso.' }
  const T = (n: string, q: number, largoCm: number): TarimaPiece => ({ n, q, de: 'tabla', largoCm: Math.round(largoCm) })
  const B = (n: string, q: number, largoCm: number): TarimaPiece => ({ n, q, de: 'barrote', largoCm: Math.round(largoCm) })
  const centro = A > 120 ? 1 : 0
  let piezas: TarimaPiece[]
  if (k === 'banca' || k === 'banca_resp' || k === 'sillon') {
    const resp = k !== 'banca', brazos = k === 'sillon'
    piezas = [
      B(brazos ? 'Patas delanteras (suben al brazo)' : 'Patas delanteras', 2, brazos ? S + 20 : S - TABLA.grueso),
      B(resp ? 'Patas traseras (suben al respaldo)' : 'Patas traseras', 2, resp ? H : S - TABLA.grueso),
      B('Largueros del asiento', 2, A),
      B('Travesaños del asiento', 2 + centro, F - 2 * BARROTE.grueso),
      T('Tablas del asiento', slats(F), A),
      T('Chambrana de abajo', 1, A),
      ...(resp ? [T('Tablas del respaldo', Math.max(2, slats(H - S - 12) - 1), A), T('Copete del respaldo', 1, A)] : []),
      ...(brazos ? [T('Brazos', 2, F + 4)] : []),
    ]
  } else if (k === 'mesa' || k === 'mesa_centro') {
    piezas = [
      B('Patas', 4, H - TABLA.grueso),
      B('Largueros bajo la cubierta', 2, A - 10),
      B('Travesaños', 2 + centro, F - 10 - 2 * BARROTE.grueso),
      T('Tablas de la cubierta', slats(F), A),
      ...(k === 'mesa_centro' ? [T('Tablas del entrepaño de abajo', Math.max(2, slats(F) - 2), A - 10), T('Soportes del entrepaño', 2, F - 10)] : [T('Chambranas de los costados', 2, F - 10)]),
    ]
  } else if (k === 'jardinera') {
    const filas = slats(H)
    piezas = [
      B('Postes de las esquinas', 4, H),
      T('Tablas del frente y de atrás', filas * 2, A),
      T('Tablas de los costados', filas * 2, F - 2 * TABLA.grueso),
      T('Tablas del fondo', slats(A), F - 2 * TABLA.grueso),
      T('Remate de arriba (largo)', 2, A + 4), T('Remate de arriba (costados)', 2, F + 4),
    ]
  } else {
    const filas = slats(H - 40)
    piezas = [
      B('Postes', 2, H),
      T('Tablas del panel', filas, A),
      T('Refuerzos por atrás', 2 + (A > 150 ? 1 : 0), H - 40),
      T('Remate de arriba', 1, A + 4),
    ]
  }
  if (piezas.some((p) => p.largoCm < 5)) return { error: 'Con esas medidas no salen las piezas. Revisa el fondo y el alto.' }
  const lt = Math.max(40, s.largoTabla || 100), lb = Math.max(40, s.largoBarrote || 120)
  // Las piezas más largas que la tabla van en tramos iguales unidos sobre un travesaño.
  const uniones: string[] = []
  const cuts = (de: 'tabla' | 'barrote', largo: number) => {
    const out: number[] = []
    for (const p of piezas.filter((x) => x.de === de)) {
      const tramos = Math.ceil(p.largoCm / largo)
      const each = Math.round((p.largoCm / tramos) * 10) / 10
      if (tramos > 1) uniones.push(`${p.n}: de ${p.largoCm} cm, van en ${tramos} tramos de ${each} cm unidos sobre un travesaño.`)
      for (let i = 0; i < p.q * tramos; i++) out.push(each)
    }
    return out
  }
  const extra = 1 + Math.max(0, s.desperdicio) / 100
  const tablas = Math.ceil(packBoards(cuts('tabla', lt), lt).length * extra)
  const barrotes = Math.ceil(packBoards(cuts('barrote', lb), lb).length * extra)
  const tarimas = Math.max(1, Math.ceil(tablas / Math.max(1, s.tablasPorTarima)), Math.ceil(barrotes / Math.max(1, s.barrotesPorTarima)))
  const maderaM2 = r1(piezas.reduce((t, p) => { const d = p.de === 'tabla' ? TABLA : BARROTE; return t + p.q * 2 * (d.ancho + d.grueso) * p.largoCm }, 0) / 1e4)
  const barniz = s.acabado === 'barniz'
  const nPiezas = piezas.reduce((t, p) => t + p.q, 0)
  const materialPesos = Math.round(tarimas * s.precioTarima + s.tornilleria + s.lija + (barniz ? maderaM2 * cfg.barnizM2 : 0))
  const horas = r1(tarimas * s.hDesarmar + nPiezas * s.hPieza + maderaM2 * s.hLijadoM2 * (barniz ? 1 : 0.5) + (barniz ? maderaM2 * cfg.hBarniz : 0) + 0.3)
  return {
    piezas, tablas, barrotes, tarimas, maderaM2, materialPesos, horas,
    notas: [
      cab ? `${TARIMA_KINDS[k].n} de ${A} cm de ancho y ${H} cm de alto desde el piso.` : `${TARIMA_KINDS[k].n}: ${A} cm de ancho, ${F} de fondo y ${H} de alto${S && k !== 'banca' ? `; asiento a ${S} cm` : ''}.`,
      `Se ocupan ${tablas} tablas y ${barrotes} barrotes (ya con ${s.desperdicio} % de tablas que salen malas): ${tarimas} ${tarimas === 1 ? 'tarima' : 'tarimas'}.`,
      barniz ? 'Bien lijada, sellada y barnizada.' : 'Acabado rústico: lijado ligero para que no astille, sin barniz.',
      ...uniones,
      ...(uniones.length ? [`Si consigues tarimas de tabla más larga, cambia el largo en los precios y salen de una pieza.`] : []),
    ],
  }
}

export const tarimaName = (s: TarimaSpec) => TARIMA_KINDS[s.kind]?.n ?? 'Mueble de tarima'
export const tarimaSummary = (s: TarimaSpec) => `${s.kind === 'cabecera' ? `${s.ancho} × ${s.alto} cm` : `${s.ancho} × ${s.fondo} × ${s.alto} cm`}, madera de tarima ${s.acabado === 'barniz' ? 'lijada y barnizada' : 'en acabado rústico'}`

/** Lo que hay que conseguir para `q` muebles iguales. */
export function tarimaItems(s: TarimaSpec, cfg: Pick<QuoterConfig, 'barnizM2' | 'hBarniz'>, q = 1): { name: string; qty: number; unit: string }[] {
  const r = tarima(s, cfg)
  if ('error' in r) return []
  const n = Math.max(1, Math.round(q))
  const tarimas = Math.max(1, Math.ceil((r.tablas * n) / Math.max(1, s.tablasPorTarima)), Math.ceil((r.barrotes * n) / Math.max(1, s.barrotesPorTarima)))
  return [
    { name: 'Tarima de madera', qty: tarimas, unit: 'pza' },
    { name: 'Tornillos y pegamento para tarima', qty: n, unit: 'juego' },
    ...(s.acabado === 'barniz' ? [{ name: 'Barniz o sellador', qty: r1(r.maderaM2 * n), unit: 'm²' }] : []),
  ]
}
