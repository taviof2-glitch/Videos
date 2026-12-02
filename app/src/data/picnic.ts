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
  /** Cubierta de tablas de 2×8 (o 2×6). */
  tablaCubierta: 6 | 8
}
export const DEFAULT_PICNIC: PicnicSpec = { personas: 6, precioPt: 35, desperdicio: 10, tornilleria: 250, barniz: 350, horas6: 10, tablaCubierta: 8 }

export type PicnicPiece = { n: string; q: number; grueso: number; ancho: number; largoCm: number; pt: number }
export type PicnicResult = {
  largoCm: number; anchoCubiertaCm: number; anchoTotalCm: number; altoCm: number
  piezas: PicnicPiece[]
  pt: number; maderaPesos: number; materialPesos: number; horas: number
  notas: string[]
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
  const realCub = s.tablaCubierta === 8 ? 7.25 : 5.5
  const tablasCub = s.tablaCubierta === 8 ? 4 : 5
  const anchoCub = Math.round(tablasCub * realCub * IN + (tablasCub - 1) * 0.6)
  const asiento = Math.round(2 * 5.5 * IN + 0.6)
  const separacion = 18
  const anchoTotal = anchoCub + 2 * (separacion + asiento)
  const alto = 76
  // Juegos de patas: dos, o tres si la mesa pasa de 2 m.
  const marcos = largo > 200 ? 3 : 2
  const pata = Math.round(alto / Math.cos((22 * Math.PI) / 180) + 4)
  const piezas: PicnicPiece[] = [
    { n: 'Tablas de la cubierta', q: tablasCub, grueso: 2, ancho: s.tablaCubierta, largoCm: largo },
    { n: 'Tablas de las bancas', q: 4, grueso: 2, ancho: 6, largoCm: largo },
    { n: 'Patas (corte a 22°)', q: marcos * 2, grueso: 2, ancho: 6, largoCm: pata },
    { n: 'Travesaño bajo la cubierta', q: marcos, grueso: 2, ancho: 4, largoCm: anchoCub - 4 },
    { n: 'Travesaño de las bancas', q: marcos, grueso: 2, ancho: 6, largoCm: anchoTotal },
    { n: 'Diagonales de refuerzo', q: 2, grueso: 2, ancho: 4, largoCm: Math.round(Math.hypot(largo / 2 - 30, 40)) },
  ].map((p) => ({ ...p, pt: r1(pt(p.grueso, p.ancho, p.largoCm) * p.q) }))
  const ptTotal = r1(piezas.reduce((a, p) => a + p.pt, 0) * (1 + Math.max(0, s.desperdicio) / 100))
  const madera = Math.round(ptTotal * s.precioPt)
  const escala = largo / 180
  return {
    largoCm: largo, anchoCubiertaCm: anchoCub, anchoTotalCm: anchoTotal, altoCm: alto, piezas,
    pt: ptTotal, maderaPesos: madera,
    materialPesos: madera + Math.round(s.tornilleria * escala) + Math.round(s.barniz * escala),
    horas: r1(s.horas6 * escala),
    notas: [
      `Para ${n} personas: ${porLado} de cada lado, ${largo} cm de largo (60 cm por persona).`,
      `Cubierta de ${tablasCub} tablas de 2×${s.tablaCubierta}: ${anchoCub} cm de ancho; mesa a ${alto} cm y bancas a 45 cm.`,
      `De banca a banca mide ${anchoTotal} cm. ${marcos === 3 ? 'Lleva un tercer juego de patas al centro por el largo.' : ''}`.trim(),
      'Los pies tablares son con medidas comerciales (2×8, 2×6, 2×4), como se compran.',
    ],
  }
}

export const picnicTitle = (s: PicnicSpec, r: PicnicResult) => `Mesa de picnic para ${Math.round(s.personas)} personas (${r.largoCm} × ${r.anchoTotalCm} cm, madera maciza)`

/** Resumen corto para la cotización y el mensaje: personas, medidas y madera. */
export function picnicSummary(s: PicnicSpec): string {
  const r = picnic(s)
  return r ? `para ${Math.round(s.personas)} personas, ${r.largoCm} × ${r.anchoTotalCm} cm, cubierta de 2×${s.tablaCubierta}, madera maciza` : `para ${Math.round(s.personas)} personas`
}
