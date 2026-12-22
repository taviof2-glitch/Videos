// Mesa de picnic de madera maciza (bancas pegadas, patas en «A»): de las personas salen las medidas, las piezas, los
// pies tablares y el costo. Medidas comerciales en pulgadas (nominales, como se compra y se cobra el pie tablar).

export type PicnicSpec = {
  personas: number
  /** Precio del pie tablar ($). */
  precioPt: number
  /** % de desperdicio en cortes. */
  desperdicio: number
  tornilleria: number
  barniz: number
  /** Horas para una mesa de 6 (se ajusta al largo). */
  horas6: number
  /** Cubierta de tablas de 2×8 o 2×6; 4 = toda la mesa con puro 2×4. */
  tablaCubierta: 4 | 6 | 8
  /** Todo en 2×4: largo de la tabla que se compra (cm). */
  largoTabla?: number
  /** Todo en 2×4: precio de cada tabla ($); 0 o vacío = sale del pie tablar. */
  precioTabla?: number
}
/** Lo que es precio o costumbre del taller (se guarda con el negocio); las personas y el tipo de cubierta son de cada mesa. */
export const PICNIC_PRICES = { precioPt: 35, desperdicio: 10, tornilleria: 250, barniz: 350, horas6: 10, largoTabla: 220, precioTabla: 0 }
export const DEFAULT_PICNIC: PicnicSpec = { personas: 6, tablaCubierta: 8, ...PICNIC_PRICES }

/** Cómo sale cada tabla comprada: los cortes y lo que sobra (cm). */
export type Board = { cuts: number[]; sobra: number }
export type BoardPlan = { largoTabla: number; tablas: number; precioTabla: number; grupos: (Board & { veces: number })[]; uniones: string[] }
const SIERRA = 0.3

/** Acomoda los cortes en tablas del largo que se compra (de la pieza más larga a la más corta, donde quepa). */
export function packBoards(cuts: number[], largo: number): Board[] {
  const boards: { cuts: number[]; libre: number }[] = []
  for (const c of [...cuts].sort((a, b) => b - a)) {
    const b = boards.find((x) => x.libre + 1e-6 >= c + (x.cuts.length ? SIERRA : 0))
    if (b) { b.libre -= c + (b.cuts.length ? SIERRA : 0); b.cuts.push(c) }
    else boards.push({ cuts: [c], libre: largo - c })
  }
  return boards.map((b) => ({ cuts: b.cuts, sobra: Math.round(b.libre * 10) / 10 }))
}

export type PicnicPiece = { n: string; q: number; grueso: number; ancho: number; largoCm: number; pt: number }
export type PicnicResult = {
  largoCm: number; anchoCubiertaCm: number; anchoTotalCm: number; altoCm: number
  piezas: PicnicPiece[]
  pt: number; maderaPesos: number; materialPesos: number; horas: number
  notas: string[]
  /** Todo en 2×4: cuántas tablas comprar y qué se corta de cada una. */
  plan?: BoardPlan
}

const IN = 2.54
const pt = (grueso: number, ancho: number, largoCm: number) => (grueso * ancho * (largoCm / 30.48)) / 12
const r1 = (x: number) => Math.round(x * 10) / 10

/** Medidas y madera de la mesa: 60 cm por persona de cada lado, altura de mesa 76 cm y bancas a 45 cm. */
export function picnic(s: PicnicSpec): PicnicResult | null {
  const n = Math.round(s.personas)
  if (!(n >= 2) || n > 16) return null
  const porLado = Math.ceil(n / 2)
  const largo = Math.max(120, porLado * 60)
  // Ancho real de las tablas (una de 2×8 mide 7¼", una de 2×6 mide 5½").
  const solo4 = s.tablaCubierta === 4
  const realCub = s.tablaCubierta === 8 ? 7.25 : s.tablaCubierta === 6 ? 5.5 : 3.5
  const tablasCub = s.tablaCubierta === 8 ? 4 : s.tablaCubierta === 6 ? 5 : 8
  const anchoCub = Math.round(tablasCub * realCub * IN + (tablasCub - 1) * 0.6)
  // Bancas: 2 tablas de 2×6 o 3 de 2×4 (casi el mismo ancho).
  const tablasBanca = solo4 ? 3 : 2
  const asiento = Math.round(tablasBanca * (solo4 ? 3.5 : 5.5) * IN + (tablasBanca - 1) * 0.6)
  const separacion = 18
  const anchoTotal = anchoCub + 2 * (separacion + asiento)
  const alto = 76
  // Juegos de patas: dos, o tres si la mesa pasa de 2 m.
  const marcos = largo > 200 ? 3 : 2
  const pata = Math.round(alto / Math.cos((22 * Math.PI) / 180) + 4)
  const w6 = solo4 ? 4 : 6
  const piezas: PicnicPiece[] = [
    { n: 'Tablas de la cubierta', q: tablasCub, grueso: 2, ancho: s.tablaCubierta, largoCm: largo },
    { n: 'Tablas de las bancas', q: tablasBanca * 2, grueso: 2, ancho: w6, largoCm: largo },
    { n: 'Patas (corte a 22°)', q: marcos * 2, grueso: 2, ancho: w6, largoCm: pata },
    { n: 'Travesaño bajo la cubierta', q: marcos, grueso: 2, ancho: 4, largoCm: anchoCub - 4 },
    { n: 'Travesaño de las bancas', q: marcos, grueso: 2, ancho: w6, largoCm: anchoTotal },
    { n: 'Diagonales de refuerzo', q: 2, grueso: 2, ancho: 4, largoCm: Math.round(Math.hypot(largo / 2 - 30, 40)) },
  ].map((p) => ({ ...p, pt: r1(pt(p.grueso, p.ancho, p.largoCm) * p.q) }))
  let ptTotal = r1(piezas.reduce((a, p) => a + p.pt, 0) * (1 + Math.max(0, s.desperdicio) / 100))
  let madera = Math.round(ptTotal * s.precioPt)
  let plan: BoardPlan | undefined
  if (solo4) {
    // Todo en 2×4: las piezas más largas que la tabla van en tramos iguales unidos (sobre un travesaño).
    const lt = Math.max(60, s.largoTabla || 220)
    const cuts: number[] = []
    const uniones: string[] = []
    for (const p of piezas) {
      const tramos = Math.ceil(p.largoCm / (lt - SIERRA))
      const each = Math.round((p.largoCm / tramos) * 10) / 10
      if (tramos > 1) uniones.push(`${p.n}: cada una de ${p.largoCm} cm va en ${tramos} tramos de ${each} cm unidos encima de un travesaño (alterna las uniones de tabla a tabla).`)
      for (let i = 0; i < p.q * tramos; i++) cuts.push(each)
    }
    const boards = packBoards(cuts, lt)
    const key = (b: Board) => b.cuts.join('+')
    const grupos: (Board & { veces: number })[] = []
    for (const b of boards) { const g = grupos.find((x) => key(x) === key(b)); if (g) g.veces++; else grupos.push({ ...b, veces: 1 }) }
    const ptTabla = pt(2, 4, lt)
    const precioTabla = s.precioTabla && s.precioTabla > 0 ? s.precioTabla : Math.round(ptTabla * s.precioPt)
    plan = { largoTabla: lt, tablas: boards.length, precioTabla, grupos, uniones }
    ptTotal = r1(boards.length * ptTabla)
    madera = boards.length * precioTabla
  }
  const escala = largo / 180
  return {
    largoCm: largo, anchoCubiertaCm: anchoCub, anchoTotalCm: anchoTotal, altoCm: alto, piezas,
    pt: ptTotal, maderaPesos: madera, ...(plan && { plan }),
    materialPesos: madera + Math.round(s.tornilleria * escala) + Math.round(s.barniz * escala),
    horas: r1(s.horas6 * escala),
    notas: [
      `Para ${n} personas: ${porLado} de cada lado, ${largo} cm de largo (60 cm por persona).`,
      `Cubierta de ${tablasCub} tablas de 2×${s.tablaCubierta}: ${anchoCub} cm de ancho; bancas de ${tablasBanca} tablas (${asiento} cm); mesa a ${alto} cm y bancas a 45 cm.`,
      `De banca a banca mide ${anchoTotal} cm. ${marcos === 3 ? 'Lleva un tercer juego de patas al centro por el largo.' : ''}`.trim(),
      solo4 ? `Toda la mesa en 2×4: se compran ${plan!.tablas} tablas de ${(plan!.largoTabla / 100).toFixed(2)} m.` : 'Los pies tablares son con medidas comerciales (2×8, 2×6, 2×4), como se compran.',
    ],
  }
}

export const picnicTitle = (s: PicnicSpec, r: PicnicResult) => `Mesa de picnic para ${Math.round(s.personas)} personas (${r.largoCm} × ${r.anchoTotalCm} cm, madera maciza)`

/** Resumen corto para la cotización y el mensaje: personas, medidas y madera. */
export function picnicSummary(s: PicnicSpec): string {
  const r = picnic(s)
  return r ? `para ${Math.round(s.personas)} personas, ${r.largoCm} × ${r.anchoTotalCm} cm, ${s.tablaCubierta === 4 ? 'toda en 2×4' : `cubierta de 2×${s.tablaCubierta}`}, madera maciza` : `para ${Math.round(s.personas)} personas`
}
