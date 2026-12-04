// Base de cama con cama individual que se saca (nido) y cajones: por un lado sale la individual con ruedas y por el otro
// el espacio que sobra son cajones. Melamina con los costos de «Mis costos» (hoja, canto, correderas, ruedas, horas).
import { packSheets, type BPiece } from './bases'
import type { QuoterConfig } from './quoter'
import type { Shape, Sketch } from './sketch'

export type NidoSpec = {
  /** Colchón de la cama grande (cm). */
  colchonA: number; colchonL: number
  /** Colchón de la individual que se saca (cm). */
  indA: number; indL: number
  /** Alto de la base sin cabecera (cm). */
  alto: number
  cajones: number
  cabecera: boolean
  /** Alto de la cabecera sobre la base (cm). */
  altoCabecera: number
  /** Lleva la individual que se saca. Falta = sí (las cotizaciones de antes siempre la llevaban); false = base sencilla. */
  individual?: boolean
  /** Base sencilla: los cajones van por un lado (falta o 1) o por los dos (2; `cajones` es por lado). */
  cajonesLados?: 1 | 2
  /** Melamina; MDF pintado; o madera: triplay en lo de adentro y madera sólida en lo que se ve. */
  material?: NidoMaterial
  /** Triplay y madera: precio del pie tablar ($); la hoja de triplay se cobra por sus pies tablares. */
  precioPt?: number
}
export type NidoMaterial = 'melamina' | 'mdf' | 'triplay' | 'madera'
export const NIDO_MATERIAL: Record<NidoMaterial, string> = { melamina: 'Melamina', mdf: 'MDF pintado', triplay: 'Triplay', madera: 'Madera (triplay y sólida)' }
export const DEFAULT_NIDO: NidoSpec = { colchonA: 193, colchonL: 203, indA: 100, indL: 190, alto: 40, cajones: 3, cabecera: true, altoCabecera: 90, material: 'melamina', precioPt: 45 }
/** Base sencilla: sin individual y sin cajones (se agregan aparte). */
export const DEFAULT_BASE: NidoSpec = { ...DEFAULT_NIDO, individual: false, cajones: 0, alto: 35 }
export const hasIndividual = (s: NidoSpec) => s.individual !== false
export const NIDO_SIZES: [string, number, number][] = [['King', 193, 203], ['Queen', 152, 203], ['Matrimonial', 137, 190], ['Individual', 100, 190]]

export type NidoResult = {
  baseL: number; baseA: number; alto: number; nidoProf: number; cajonProf: number; cajonAncho: number
  piezas: BPiece[]; hojas: number; cantoM: number
  /** Precio por el estándar del taller (m² de tablero), por base; sin él, costo + ganancia. */
  precio?: number
  /** Madera: piezas de madera sólida y sus pies tablares. */
  solidas: BPiece[]; pt: number
  /** Lo que se ve (para pintar o barnizar), en m². */
  vistaM2: number
  materialPesos: number; horas: number
  notas: string[]
}

const mm = (cm: number) => Math.round(cm * 10)

/** Medidas, piezas, hojas y costo. Devuelve el porqué si no cabe. */
export function nido(s: NidoSpec, cfg: QuoterConfig): NidoResult | { error: string } {
  const e = cfg.esp || 15
  // Base 2 cm más grande que el colchón; la individual con 2 cm de holgura por lado.
  const L = mm(s.colchonL) + 20, A = mm(s.colchonA) + 20, H = mm(s.alto)
  if (!hasIndividual(s)) return sencilla(s, cfg)
  const n = Math.max(1, Math.min(6, Math.round(s.cajones)))
  const nidoL = mm(s.indL) + 20, nidoA = mm(s.indA) + 20
  const libreL = L - 2 * e
  if (nidoL > libreL - 20) return { error: `La individual de ${s.indL} cm no cabe a lo largo de una base de ${s.colchonL} cm: pon una individual más corta.` }
  const nidoProf = nidoA + 20
  const cajonProf = A - 2 * e - e - nidoProf
  if (cajonProf < 300) return { error: `Del lado de los cajones solo quedan ${Math.round(cajonProf / 10)} cm de fondo: con una base tan angosta no caben cajones.` }
  if (H < 300) return { error: 'La base debe medir al menos 30 cm de alto para que quepa la individual.' }
  // Alto útil bajo la tapa: 3 cm de piso libre para ruedas y correderas.
  const hUtil = H - e - 30
  const hNido = hUtil - 20
  const hueco = (libreL - (n - 1) * e) / n
  const frenteCajon = Math.round(hueco - 6)
  const hCaja = Math.round(hUtil - 60)
  const profCaja = Math.floor((cajonProf - cfg.holgCajon) / 50) * 50
  const anchoCaja = Math.round(hueco - 26 - 2 * e)
  const pz: BPiece[] = [
    { n: 'Cabecera y piecera', l: A, a: H, q: 2, e: 'D---' },
    { n: 'Larguero del lado de la individual', l: libreL, a: H - hNido - 30, q: 1, e: 'D---' },
    { n: 'Larguero del lado de los cajones', l: libreL, a: H - hUtil, q: 1, e: 'D---' },
    { n: 'Divisor al centro', l: libreL, a: hUtil, q: 1, e: '----' },
    { n: 'Separadores de cajones', l: cajonProf, a: hUtil, q: n - 1, e: '----' },
    { n: 'Tapa (donde va el colchón)', l: L, a: Math.round(A / 2), q: 2, e: '----' },
    // Cama individual que se saca.
    { n: 'Individual: plataforma', l: nidoL, a: nidoA, q: 1, e: '----' },
    { n: 'Individual: costados', l: nidoL, a: hNido - 30, q: 2, e: 'D---' },
    { n: 'Individual: cabeceras', l: nidoA - 2 * e, a: hNido - 30, q: 2, e: 'D---' },
    { n: 'Individual: frente', l: libreL - 6, a: hNido + 10, q: 1, e: 'DDDD' },
    // Cajones.
    { n: 'Frentes de cajón', l: frenteCajon, a: hUtil - 6, q: n, e: 'DDDD' },
    { n: 'Costados de cajón', l: profCaja, a: hCaja, q: 2 * n, e: 'D---' },
    { n: 'Frente y trasero de caja', l: anchoCaja, a: hCaja, q: 2 * n, e: 'D---' },
    { n: 'Fondo de cajón', l: profCaja, a: anchoCaja + 2 * e, q: n, e: '----' },
  ]
  const ruedas = nidoL > 1600 ? 6 : 4
  return finish(s, cfg, pz, { L, A, H, n, ruedas, nidoProf, cajonProf, frenteCajon, notas: (matText) => [
    `Base de ${Math.round(L / 10)} × ${Math.round(A / 10)} cm y ${s.alto} cm de alto para colchón de ${s.colchonA} × ${s.colchonL}.`,
    `Por un lado sale la individual (${s.indA} × ${s.indL} cm) con ${ruedas} ruedas; ocupa ${Math.round(nidoProf / 10)} cm de fondo.`,
    `Por el otro lado: ${n} cajones de ${Math.round(frenteCajon / 10)} cm de ancho y ${Math.round(profCaja / 10)} cm de fondo (correderas de ${profCaja / 10} cm).`,
    `Colchón de la individual de máximo ${Math.round((hNido - 40) / 10)} cm de grueso para que entre.`,
    `${matText}, ${n} pares de correderas y ${ruedas} ruedas.`,
  ] })
}

/** Base sencilla: cajón de cabecera, piecera y dos largueros con divisor al centro y tapa; cajones opcionales por un lado. */
function sencilla(s: NidoSpec, cfg: QuoterConfig): NidoResult | { error: string } {
  const e = cfg.esp || 15
  const L = mm(s.colchonL) + 20, A = mm(s.colchonA) + 20, H = mm(s.alto)
  const lados = s.cajonesLados === 2 ? 2 : 1
  const porLado = Math.max(0, Math.min(6, Math.round(s.cajones)))
  const n = porLado * (porLado ? lados : 1)
  if (H < 150) return { error: 'La base debe medir al menos 15 cm de alto.' }
  if (n > 0 && H < 250) return { error: 'Para que lleve cajones la base debe medir al menos 25 cm de alto.' }
  const libreL = L - 2 * e
  const hUtil = H - e - 30
  // Los cajones van por un lado y llegan hasta el divisor del centro.
  const cajonProf = n ? Math.round((A - 3 * e) / 2) : 0
  const hueco = n ? (libreL - (porLado - 1) * e) / porLado : 0
  const frenteCajon = Math.round(hueco - 6)
  const hCaja = Math.round(hUtil - 60)
  const profCaja = n ? Math.floor((cajonProf - cfg.holgCajon) / 50) * 50 : 0
  const anchoCaja = Math.round(hueco - 26 - 2 * e)
  const pz: BPiece[] = [
    { n: 'Cabecera y piecera', l: A, a: H, q: 2, e: 'D---' },
    ...(n && lados === 2 ? [] : [{ n: 'Larguero', l: libreL, a: H, q: n ? 1 : 2, e: 'D---' }]),
    ...(n ? [{ n: 'Larguero del lado de los cajones', l: libreL, a: H - hUtil, q: lados, e: 'D---' }] : []),
    { n: 'Divisor al centro', l: libreL, a: hUtil, q: 1, e: '----' },
    ...(n && lados === 2 ? [] : [{ n: 'Travesaños', l: Math.round((A - 3 * e) / 2), a: hUtil, q: n ? 2 : 4, e: '----' }]),
    { n: 'Tapa (donde va el colchón)', l: L, a: Math.round(A / 2), q: 2, e: '----' },
    ...(n ? [
      ...(porLado > 1 ? [{ n: 'Separadores de cajones', l: cajonProf, a: hUtil, q: (porLado - 1) * lados, e: '----' }] : []),
      { n: 'Frentes de cajón', l: frenteCajon, a: hUtil - 6, q: n, e: 'DDDD' },
      { n: 'Costados de cajón', l: profCaja, a: hCaja, q: 2 * n, e: 'D---' },
      { n: 'Frente y trasero de caja', l: anchoCaja, a: hCaja, q: 2 * n, e: 'D---' },
      { n: 'Fondo de cajón', l: profCaja, a: anchoCaja + 2 * e, q: n, e: '----' },
    ] : []),
  ]
  return finish(s, cfg, pz, { L, A, H, n, ruedas: 0, nidoProf: 0, cajonProf, frenteCajon, notas: (matText) => [
    `Base sencilla de ${Math.round(L / 10)} × ${Math.round(A / 10)} cm y ${s.alto} cm de alto para colchón de ${s.colchonA} × ${s.colchonL}.`,
    n ? `${n} ${n === 1 ? 'cajón' : 'cajones'} ${lados === 2 ? `(${porLado} por cada lado)` : 'por un lado'}, de ${Math.round(frenteCajon / 10)} cm de ancho y ${Math.round(profCaja / 10)} cm de fondo (correderas de ${profCaja / 10} cm).` : 'Sin cajones ni cama extra: solo la base.',
    `${matText}${n ? `, ${n} ${n === 1 ? 'par' : 'pares'} de correderas` : ''}.`,
  ] })
}

/** Lo común a las dos bases: hojas, canto, herrajes, acabado, horas y precio del material. */
function finish(s: NidoSpec, cfg: QuoterConfig, pz: BPiece[], o: { L: number; A: number; H: number; n: number; ruedas: number; nidoProf: number; cajonProf: number; frenteCajon: number; notas: (matText: string) => string[] }): NidoResult {
  const { L, A, H, n, ruedas, nidoProf, cajonProf, frenteCajon, notas } = o
  const e = cfg.esp || 15
  if (s.cabecera) pz.push({ n: 'Cabecera alta', l: A, a: mm(s.altoCabecera), q: 1, e: 'DDDD' })
  const piezas = pz.map((p) => (p.a > p.l ? { ...p, l: p.a, a: p.l } : p))
  const mat: NidoMaterial = s.material ?? 'melamina'
  // Lo que se ve: cabecera, piecera, largueros, frentes y la cabecera alta (las piezas con canto en el frente).
  const vista = (p: BPiece) => /Cabecera|Larguero|Frente|frente/.test(p.n) && !/caja/.test(p.n)
  // En madera, lo que se ve va de madera sólida (por pie tablar, 1" de grueso) y lo demás de triplay.
  const solidas = mat === 'madera' ? piezas.filter(vista) : []
  const hojaPiezas = piezas.filter((p) => !solidas.includes(p))
  const layout = packSheets(hojaPiezas, hojaPiezas.map((_, i) => i), { l: cfg.hojaL || 2440, a: cfg.hojaA || 1220, sierra: cfg.sierra || 4, refile: cfg.refile || 10 }, false)
  const hojas = layout.sheets.length + layout.tooBig.length
  // Canto solo en melamina (MDF se pinta y la madera se barniza).
  const cantoMM = mat === 'melamina' ? piezas.reduce((t, p) => t + p.q * [...p.e].reduce((a, c, i) => a + (c === 'D' ? (i < 2 ? p.l : p.a) : 0), 0), 0) : 0
  const cantoM = Math.round(cantoMM / 100) / 10
  const vistaM2 = Math.round(piezas.filter(vista).reduce((t, p) => t + p.q * p.l * p.a, 0) / 1e4) / 100
  const pt = Math.round(solidas.reduce((t, p) => t + p.q * ((1 * (p.a / 25.4) * (p.l / 304.8)) / 12), 0) * 1.15 * 10) / 10
  const piezasN = piezas.reduce((t, p) => t + p.q, 0)
  const herrajes = n * cfg.corr + (n + (ruedas ? 2 : 0)) * cfg.jal + ruedas * cfg.rueda + 6 * cfg.pata + piezasN * 6 * cfg.tor
  // Triplay por pie tablar: una hoja de 2.44 × 1.22 de 15 mm son unos 19 pies tablares.
  const pie = s.precioPt || 45
  const ptHoja = ((e / 25.4) * ((cfg.hojaA || 1220) / 25.4) * ((cfg.hojaL || 2440) / 304.8)) / 12
  const precioHoja = mat === 'mdf' ? cfg.hojaMdf : mat === 'madera' || mat === 'triplay' ? Math.round(ptHoja * pie) : cfg.hoja
  // Acabado: pintura en MDF (las caras que se ven y las de adentro del cajón no) o barniz en madera.
  // La madera y el triplay además se lijan y se sellan por todos lados (no solo lo que se ve).
  const todoM2 = piezas.reduce((t, p) => t + p.q * p.l * p.a, 0) / 1e6
  const esMadera = mat === 'madera' || mat === 'triplay'
  const acabado = mat === 'mdf' ? vistaM2 * 1.3 * cfg.pintM2 : esMadera ? vistaM2 * 1.3 * cfg.barnizM2 + todoM2 * cfg.barnizM2 * 0.4 : 0
  // El tablero se cobra por lo que se gasta (m² + desperdicio), no por hojas enteras: igual que en Bases.
  const hojaM2 = hojaPiezas.reduce((t, p) => t + p.q * p.l * p.a, 0) / 1e6
  const hojasUsadas = (hojaM2 / (((cfg.hojaL || 2440) * (cfg.hojaA || 1220)) / 1e6)) * (1 + cfg.desp / 100)
  const materialPesos = Math.round(hojasUsadas * precioHoja + cantoM * cfg.tcD + herrajes + pt * pie + acabado)
  const horasBase = piezasN * cfg.hPieza + (n + (ruedas ? 2 : 0)) * cfg.hCajon + cfg.hInst + (ruedas ? 2 : 1)
  const horasAcabado = mat === 'mdf' ? vistaM2 * 1.3 * cfg.hPint : mat === 'triplay' ? vistaM2 * 1.3 * cfg.hBarniz + todoM2 * 0.15 : mat === 'madera' ? vistaM2 * 1.3 * cfg.hBarniz + todoM2 * 0.15 + horasBase * 0.1 : 0
  const horas = Math.round((horasBase + horasAcabado) * 10) / 10
  // Estándar por m²: herrajes y trabajo de cajones hasta el tope; acabado, madera sólida y un tablero más caro, encima.
  let precio: number | undefined
  if (cfg.m2Precio > 0) {
    const perHour = (cfg.sueldo + cfg.gastos) / (cfg.dias * cfg.hDia || 1)
    const base = todoM2 * cfg.m2Precio
    const fino = n * cfg.corr + (n + (ruedas ? 2 : 0)) * cfg.jal + ruedas * cfg.rueda + 6 * cfg.pata + (n + (ruedas ? 2 : 0)) * cfg.hCajon * perHour
    const extra = acabado + pt * pie + Math.max(0, hojasUsadas * (precioHoja - cfg.hoja)) + horasAcabado * perHour
    precio = Math.max(cfg.m2Min, base + (1 + cfg.margen / 100) * (Math.max(0, fino - (base * cfg.m2Herr) / 100) + extra))
  }
  const matText = mat === 'melamina' ? `${hojas} hojas de melamina de ${e} mm y ${cantoM} m de canto` : mat === 'mdf' ? `${hojas} hojas de MDF y pintura para ${Math.round(vistaM2 * 1.3 * 10) / 10} m²` : mat === 'triplay' ? `${hojas} hojas de triplay y barniz para ${Math.round(vistaM2 * 1.3 * 10) / 10} m²` : `${hojas} hojas de triplay, ${pt} pies tablares de madera sólida (lo que se ve) y barniz para ${Math.round(vistaM2 * 1.3 * 10) / 10} m²`
  return { baseL: L, baseA: A, alto: H, nidoProf, cajonProf, cajonAncho: frenteCajon, piezas, hojas, cantoM, solidas, pt, vistaM2, materialPesos, horas, notas: notas(matText), ...(precio != null && { precio }) }
}

export const nidoSummary = (s: NidoSpec) => `colchón ${s.colchonA} × ${s.colchonL} cm${hasIndividual(s) ? ` con individual de ${s.indA} × ${s.indL} que se saca y ${Math.round(s.cajones)} cajones` : Math.round(s.cajones) > 0 ? ` con ${Math.round(s.cajones) * (s.cajonesLados === 2 ? 2 : 1)} ${Math.round(s.cajones) === 1 && s.cajonesLados !== 2 ? 'cajón' : 'cajones'}${s.cajonesLados === 2 ? ' (por los dos lados)' : ''}` : ', sencilla'}${s.cabecera ? ', con cabecera' : ''}, de ${NIDO_MATERIAL[s.material ?? 'melamina'].toLowerCase()}`

/**
 * Boceto de la base vista por su lado largo (cm, y hacia abajo): cabecera a la izquierda, colchón encima en gris y,
 * abajo, los cajones o el frente de la cama extra que se saca.
 */
export function nidoSketch(s: NidoSpec): Sketch {
  const L = Math.max(60, s.colchonL + 2), H = Math.max(15, s.alto)
  const cab = s.cabecera ? Math.max(20, s.altoCabecera) : 0
  const col = 22 // grueso del colchón dibujado
  const top = Math.max(cab, col)
  const total = H + top
  const r1 = (n: number) => Math.round(n * 10) / 10
  const shapes: Shape[] = []
  const rect = (role: Extract<Shape, { t: 'rect' }>['role'], x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) shapes.push({ t: 'rect', role, x: r1(x), y: r1(y), w: r1(w), h: r1(h) }) }
  const pull = (x: number, y: number, w: number) => shapes.push({ t: 'line', role: 'handle', x1: r1(x - w / 2), y1: r1(y), x2: r1(x + w / 2), y2: r1(y) })
  const y0 = top // donde empieza la base
  if (cab) rect('top', -4, total - H - cab, 4, H + cab)
  rect('ghost', 1, y0 - col, L - 2, col)
  rect('body', 0, y0, L, H)
  rect('zoclo', 2, total - 3, L - 4, 3)
  const ind = hasIndividual(s)
  const n = Math.max(0, Math.min(6, Math.round(s.cajones)))
  const inner = { x: 2.5, y: y0 + 3, w: L - 5, h: H - 7 }
  if (ind) {
    // Se dibuja el lado por donde sale la individual: un frente largo con dos jaladeras.
    rect('door', inner.x, inner.y, inner.w, inner.h)
    pull(inner.x + inner.w * 0.28, inner.y + inner.h / 2, 14); pull(inner.x + inner.w * 0.72, inner.y + inner.h / 2, 14)
  } else if (n) {
    const w = inner.w / n
    for (let i = 0; i < n; i++) { rect('drawer', inner.x + i * w + 0.5, inner.y, w - 1, inner.h); pull(inner.x + i * w + w / 2, inner.y + inner.h / 2, Math.min(16, w / 3)) }
  }
  shapes.push({ t: 'text', role: 'dim', x: r1(L / 2), y: r1(total) + 1, text: `${r1(s.colchonL + 2)} cm`, anchor: 'middle' })
  // El alto va en nota: la cota vertical del dibujo abarcaría también la cabecera o el colchón.
  const notes = [`base de ${r1(s.alto)} cm de alto`, `${r1(s.colchonA + 2)} cm de ancho`]
  if (ind) notes.push(`sale cama de ${s.indA} × ${s.indL}`, `${n} cajones del otro lado`)
  else if (n) notes.push(s.cajonesLados === 2 ? `${n} cajones por cada lado` : `${n} cajones`)
  if (cab) notes.push(`cabecera de ${r1(cab)} cm`)
  return { w: L, h: total, shapes, notes }
}
