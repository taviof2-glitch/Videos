// Anuncios y logos con luz LED: placa con luz por atrás y letras en relieve, letras 3D sueltas, letras con halo de
// luz, caja de luz y neón LED. De las medidas, el texto y el logo salen los m² de cada material, los metros de corte
// (láser o router), los metros de LED, las fuentes, los separadores y las horas.

export type AnuncioKind = 'placa_luz' | 'letras' | 'letras_halo' | 'caja_luz' | 'neon'
export type AnuncioBase = 'acrilico' | 'pvc' | 'mdf'
export type AnuncioLetra = 'espejo' | 'acrilico' | 'pvc' | 'mdf'
export type AnuncioSpec = {
  kind: AnuncioKind
  /** Medida total del anuncio (cm). En letras sueltas sale del texto. */
  ancho: number; alto: number
  /** Texto principal y alto de su letra (cm). */
  texto: string; letraAlto: number
  /** Segundo renglón (opcional) y alto de su letra (cm). */
  texto2: string; letra2Alto: number
  /** Logo o emblema en relieve y su medida (cm). */
  logo: boolean; logoAncho: number; logoAlto: number
  /** De qué es la placa. */
  base: AnuncioBase
  /** De qué son las letras y el logo. */
  letras: AnuncioLetra
  /** Letras con cuerpo de PVC por atrás para que resalten más. */
  cuerpo: boolean
  /** Se coloca en el lugar. */
  instalar: boolean
  /** Precios por m² ($): acrílico de 3 mm, acrílico espejo (dorado o plata), PVC espumado de 10 mm, MDF, pintura. */
  acrilicoM2: number; espejoM2: number; pvcM2: number; mdfM2: number; pinturaM2: number
  /** Corte en láser o router, por metro de corte ($). */
  corteML: number
  /** Tira o módulos LED por metro ($), fuente c/u ($) y neón LED flexible por metro ($). */
  ledML: number; fuente: number; neonML: number
  /** Separador de pared c/u ($); pegamento, cinta, cable y taquetes por anuncio ($). */
  separador: number; insumos: number
  /** % de material que se pierde al cortar. */
  desperdicio: number
  /** Horas: pasar el diseño a corte, por letra, del logo, por m² de placa, por metro de LED e instalar. */
  hDiseno: number; hLetra: number; hLogo: number; hBaseM2: number; hLedM: number; hInstalar: number
}

export const ANUNCIO_KINDS: Record<AnuncioKind, { n: string; corto: string; base: boolean; luz: string }> = {
  placa_luz: { n: 'Anuncio de placa con luz LED por atrás y letras en relieve', corto: 'Placa con luz por atrás', base: true, luz: 'luz LED por atrás de la placa' },
  letras: { n: 'Letras 3D para pared', corto: 'Letras 3D sin luz', base: false, luz: '' },
  letras_halo: { n: 'Letras 3D con luz LED por atrás', corto: 'Letras con luz por atrás', base: false, luz: 'luz LED por atrás de cada letra' },
  caja_luz: { n: 'Caja de luz LED', corto: 'Caja de luz', base: true, luz: 'luz LED por dentro' },
  neon: { n: 'Anuncio de neón LED sobre acrílico', corto: 'Neón LED', base: true, luz: 'neón LED flexible' },
}
export const BASE_LABEL: Record<AnuncioBase, string> = { acrilico: 'Acrílico', pvc: 'PVC espumado', mdf: 'MDF pintado' }
export const LETRA_LABEL: Record<AnuncioLetra, string> = { espejo: 'Acrílico espejo (dorado o plata)', acrilico: 'Acrílico de color', pvc: 'PVC pintado', mdf: 'MDF pintado' }

export const ANUNCIO_PRICES = { acrilicoM2: 750, espejoM2: 1300, pvcM2: 480, mdfM2: 250, pinturaM2: 180, corteML: 30, ledML: 70, fuente: 350, neonML: 130, separador: 12, insumos: 150, desperdicio: 20, hDiseno: 1.5, hLetra: 0.12, hLogo: 2, hBaseM2: 1.5, hLedM: 0.3, hInstalar: 2.5 }
export const DEFAULT_ANUNCIO: AnuncioSpec = { kind: 'placa_luz', ancho: 120, alto: 80, texto: '', letraAlto: 14, texto2: '', letra2Alto: 5, logo: false, logoAncho: 35, logoAlto: 35, base: 'acrilico', letras: 'espejo', cuerpo: true, instalar: true, ...ANUNCIO_PRICES }

/** Fondo de la caja de luz (cm) y cuántos metros de LED aguanta una fuente. */
export const CAJA_FONDO = 8
export const M_POR_FUENTE = 4
/** Hoja de acrílico o PVC (cm). */
const HOJA = { l: 244, a: 122 }

const r1 = (x: number) => Math.round(x * 10) / 10
const r2 = (x: number) => Math.round(x * 100) / 100
/** Letras que se cortan (sin espacios). */
export const letterCount = (t: string) => (t ?? '').replace(/\s/g, '').length
/** Ancho aproximado (cm) de un renglón con esa altura de letra. */
export const textWidth = (t: string, h: number) => { const s = (t ?? '').trim(); return Math.round((letterCount(s) * 0.72 + (s.length - letterCount(s)) * 0.35) * h) }

export type AnuncioPart = { n: string; qty: number; unit: string; pesos: number }
export type AnuncioResult = {
  partes: AnuncioPart[]
  /** Medida final (cm): la de la placa, o la que ocupan las letras en la pared. */
  ancho: number; alto: number
  letras: number; corteM: number; ledM: number; fuentes: number
  materialPesos: number; horas: number
  notas: string[]
}

/** Material, corte, LED y horas de un anuncio. Devuelve el porqué si los datos no sirven. */
export function anuncio(s: AnuncioSpec): AnuncioResult | { error: string } {
  const K = ANUNCIO_KINDS[s.kind]
  if (!K) return { error: 'Elige qué anuncio es.' }
  const neon = s.kind === 'neon', caja = s.kind === 'caja_luz'
  const n1 = letterCount(s.texto), n2 = letterCount(s.texto2)
  if (!n1 && !n2 && !s.logo) return { error: 'Escribe el texto del anuncio o marca que lleva logo.' }
  if (n1 && (!(s.letraAlto >= 2) || s.letraAlto > 150)) return { error: 'Pon el alto de la letra entre 2 y 150 cm.' }
  if (n2 && (!(s.letra2Alto >= 1.5) || s.letra2Alto > 150)) return { error: 'Pon el alto de la letra del segundo renglón entre 1.5 y 150 cm.' }
  if (s.logo && (!(s.logoAncho >= 5) || !(s.logoAlto >= 5) || s.logoAncho > 300 || s.logoAlto > 300)) return { error: 'Pon la medida del logo entre 5 y 300 cm.' }
  const h1 = n1 ? s.letraAlto : 0, h2 = n2 ? s.letra2Alto : 0
  const w1 = n1 ? textWidth(s.texto, h1) : 0, w2 = n2 ? textWidth(s.texto2, h2) : 0
  const lw = s.logo ? s.logoAncho : 0, lh = s.logo ? s.logoAlto : 0
  // Lo que ocupan letras y logo, con aire entre renglones.
  const needW = Math.max(w1, w2, lw), needH = Math.round(h1 + h2 + lh + (((n1 ? 1 : 0) + (n2 ? 1 : 0) + (s.logo ? 1 : 0)) - 1) * Math.max(3, h1 * 0.3))
  let A = needW, H = needH
  if (K.base) {
    if (!(s.ancho >= 20) || s.ancho > 500) return { error: 'Pon el ancho del anuncio entre 20 y 500 cm.' }
    if (!(s.alto >= 10) || s.alto > 300) return { error: 'Pon el alto del anuncio entre 10 y 300 cm.' }
    A = s.ancho; H = s.alto
    if (needW > A) return { error: `No cabe a lo ancho: el texto y el logo ocupan unos ${needW} cm y el anuncio mide ${A}. Haz la letra más chica o el anuncio más ancho.` }
    if (needH > H) return { error: `No cabe a lo alto: el texto y el logo ocupan unos ${needH} cm y el anuncio mide ${H}. Haz la letra más chica o el anuncio más alto.` }
  }
  const desp = 1 + Math.max(0, s.desperdicio) / 100
  const pM2: Record<AnuncioLetra | AnuncioBase, number> = { espejo: s.espejoM2, acrilico: s.acrilicoM2, pvc: s.pvcM2, mdf: s.mdfM2 }
  const partes: AnuncioPart[] = []
  const add = (n: string, qty: number, unit: string, pesos: number) => { if (qty > 0) partes.push({ n, qty: r2(qty), unit, pesos: Math.round(pesos) }) }
  const notas: string[] = []
  // Placa o caja.
  const baseM2 = K.base ? (A * H) / 1e4 : 0
  let corteM = 0
  if (K.base) {
    const mat: AnuncioBase = neon || caja ? 'acrilico' : s.base
    add(neon ? 'Acrílico transparente de la base' : caja ? 'Acrílico blanco del frente' : `${BASE_LABEL[mat]} de la placa`, baseM2 * desp, 'm²', baseM2 * desp * pM2[mat])
    if (mat !== 'acrilico') add('Pintura de la placa', baseM2, 'm²', baseM2 * s.pinturaM2)
    corteM += (2 * (A + H)) / 100
    if (caja) {
      const cuerpoM2 = (2 * (A + H) * CAJA_FONDO + A * H) / 1e4
      add('PVC de los costados y la tapa de atrás', cuerpoM2 * desp, 'm²', cuerpoM2 * desp * s.pvcM2)
      corteM += (4 * (A + H)) / 100
    }
    if (A > HOJA.l || H > HOJA.a) { if (A > HOJA.a && H > HOJA.a) notas.push(`La placa mide más que una hoja (${HOJA.l} × ${HOJA.a} cm): va en 2 partes con la unión disimulada.`); else if (A > HOJA.l) notas.push(`A lo largo pasa de la hoja de ${HOJA.l} cm: va en 2 partes.`) }
  }
  // Letras y logo (el neón no lleva letras cortadas: el tubo hace el dibujo).
  const letrasM2 = neon ? 0 : (n1 * 0.75 * h1 * h1 + n2 * 0.75 * h2 * h2) / 1e4
  const logoM2 = neon ? 0 : (lw * lh) / 1e4
  const cuerpo = !neon && (s.cuerpo || s.kind === 'letras_halo')
  const pintadas = s.letras === 'pvc' || s.letras === 'mdf'
  if (!neon) {
    const m2 = letrasM2 + logoM2
    add(`${LETRA_LABEL[s.letras]} de ${n1 + n2 ? 'las letras' : 'el logo'}${n1 + n2 && s.logo ? ' y el logo' : ''}`, m2 * desp, 'm²', m2 * desp * pM2[s.letras])
    if (cuerpo && s.letras !== 'pvc') add('PVC del cuerpo de las letras', m2 * desp, 'm²', m2 * desp * s.pvcM2)
    if (pintadas) add('Pintura de las letras', m2 * 2, 'm²', m2 * 2 * s.pinturaM2)
    const perim = (n1 * 4.5 * h1 + n2 * 4.5 * h2) / 100 + (s.logo ? (2 * (lw + lh) + (lw * lh) / 3) / 100 : 0)
    corteM += perim * (cuerpo && s.letras !== 'pvc' ? 2 : 1)
  }
  add('Corte en láser o router', corteM, 'm', corteM * s.corteML)
  // Luz.
  const trazo = (n1 * 2.4 * h1 + n2 * 2.4 * h2 + (s.logo ? 2 * (lw + lh) : 0)) / 100
  const ledM = s.kind === 'placa_luz' ? r1(((2 * (A + H)) / 100) * 0.85) : s.kind === 'letras_halo' ? r1(trazo) : caja ? r1((Math.max(1, Math.ceil(H / 12)) * Math.max(10, A - 6)) / 100) : neon ? r1(trazo) : 0
  const fuentes = ledM > 0 ? Math.ceil(ledM / M_POR_FUENTE) : 0
  if (neon) add('Neón LED flexible', ledM, 'm', ledM * s.neonML)
  else add('Tira o módulos LED', ledM, 'm', ledM * s.ledML)
  add('Fuente de poder', fuentes, 'pza', fuentes * s.fuente)
  const seps = s.kind === 'placa_luz' || neon ? 4 + 2 * Math.floor(Math.max(0, A - 100) / 60) : s.kind === 'letras_halo' ? (n1 + n2) * 3 + (s.logo ? 4 : 0) : 0
  add('Separadores de pared', seps, 'pza', seps * s.separador)
  add('Pegamento, cinta, cable y taquetes', 1, 'juego', s.insumos)
  const materialPesos = partes.reduce((t, p) => t + p.pesos, 0)
  const horas = r1(s.hDiseno + (neon ? 0 : (n1 + n2) * s.hLetra * (cuerpo ? 1.5 : 1) * (pintadas ? 1.4 : 1)) + (s.logo ? s.hLogo * (neon ? 0.5 : 1) : 0) + baseM2 * s.hBaseM2 * (caja ? 2 : 1) + ledM * s.hLedM + (s.instalar ? s.hInstalar : 0))
  notas.unshift(
    K.base ? `${K.corto} de ${A} × ${H} cm.` : `${K.corto}: en la pared ocupan unos ${A} cm de ancho por ${H} de alto.`,
    ...(n1 + n2 ? [`${n1 + n2} letras${n1 ? ` · renglón grande de ${h1} cm de alto (≈ ${w1} cm de largo)` : ''}${n2 ? ` · renglón chico de ${h2} cm (≈ ${w2} cm)` : ''}.`] : []),
    ...(ledM > 0 ? [`${ledM} m de ${neon ? 'neón LED' : 'LED'} y ${fuentes} ${fuentes === 1 ? 'fuente' : 'fuentes'} (una por cada ${M_POR_FUENTE} m). Hay que dejar un contacto cerca.`] : []),
    `${r1(corteM)} m de corte en láser o router.`,
  )
  if (!K.base && !s.instalar) notas.push('Se entregan con plantilla de papel para colocarlas derechas.')
  if (s.kind === 'placa_luz' && s.base !== 'acrilico') notas.push('Con placa de PVC o MDF la luz solo sale por la orilla (halo). Con acrílico blanco además se ilumina la placa.')
  return { partes, ancho: A, alto: H, letras: n1 + n2, corteM: r1(corteM), ledM, fuentes, materialPesos, horas, notas }
}

export const anuncioName = (s: AnuncioSpec) => ANUNCIO_KINDS[s.kind]?.n ?? 'Anuncio'
export function anuncioSummary(s: AnuncioSpec): string {
  const K = ANUNCIO_KINDS[s.kind]
  const r = anuncio(s)
  const txt = [s.texto.trim(), s.texto2.trim()].filter(Boolean).join(' / ')
  const size = 'error' in r ? '' : `${r.ancho} × ${r.alto} cm`
  // Un anuncio de puro logo no lleva letras: no se mencionan.
  const n1 = letterCount(s.texto), n2 = letterCount(s.texto2)
  const letras = s.kind === 'neon' || !(n1 + n2) ? '' : `letras de ${LETRA_LABEL[s.letras].replace(/ \(.*/, '').toLowerCase()} de ${n1 ? s.letraAlto : s.letra2Alto} cm`
  return [txt && `«${txt}»`, size, letras, s.logo && 'con logo en relieve', K?.luz, s.instalar ? 'instalado' : 'sin instalación'].filter(Boolean).join(', ')
}

/** Lo que hay que conseguir para `q` anuncios iguales. */
export function anuncioItems(s: AnuncioSpec, q = 1): { name: string; qty: number; unit: string }[] {
  const r = anuncio(s)
  if ('error' in r) return []
  const n = Math.max(1, Math.round(q))
  return r.partes.filter((p) => !/^Corte/.test(p.n)).map((p) => ({ name: p.n, qty: r2(p.qty * n), unit: p.unit }))
}
