// Tercer grupo de cálculos de taller. Medidas en mm salvo que se diga otra cosa.
const r1 = (x: number) => Math.round(x * 10) / 10

// ── Puerta de tambor con su marco ───────────────────────────────────────────────────────────────────────────────────
export type DrumDoorInput = {
  /** Qué se midió: el hueco del muro (vano) o la luz por dentro del marco ya puesto. */
  mide: 'vano' | 'luz'
  ancho: number
  alto: number
  /** Grueso de la madera del marco. */
  grosorMarco: number
  /** Grueso del muro (para el ancho de las piezas del marco). */
  muro: number
  /** Claro total de la puerta a lo ancho (se reparte en los dos lados). */
  claroAncho: number
  /** Claro total de la puerta a lo alto (arriba y abajo). */
  claroAlto: number
  /** Lo que se le suma al grueso del muro para el ancho del marco. */
  claroMuro: number
  /** Ancho de los largueros del bastidor de la puerta. */
  bastidor: number
}
export type DrumDoor = {
  puerta: { w: number; h: number }
  cabecera: { largo: number; ancho: number }
  marcos: { largo: number; ancho: number; q: 2 }
  luz: { w: number; h: number }
  bastidor: { n: string; l: number; a: number; q: number }[]
  notes: string[]
}

/**
 * La cabecera va completa (de orilla a orilla) y los marcos de los lados son los que se rebajan: se cortan al alto
 * menos el grueso de la cabecera. La puerta es la luz del marco menos el claro.
 */
export function drumDoor(i: DrumDoorInput): DrumDoor | undefined {
  const g = Math.max(0, i.grosorMarco)
  const luzW = i.mide === 'vano' ? i.ancho - 2 * g : i.ancho
  const luzH = i.mide === 'vano' ? i.alto - g : i.alto
  const totalW = luzW + 2 * g
  const w = r1(luzW - i.claroAncho), h = r1(luzH - i.claroAlto)
  if (!(w > 100 && h > 100)) return undefined
  const anchoMarco = r1(i.muro + i.claroMuro)
  const b = Math.max(20, i.bastidor)
  const peinazo = r1(w - 2 * b)
  const medios = h > 1500 ? 3 : 2
  const notes = [
    `La puerta lleva ${r1(i.claroAncho / 2)} mm de claro por lado. A lo alto son ${i.claroAlto} mm en total: deja 3 mm arriba y lo demás abajo.`,
    'La cabecera va completa encima de los dos marcos; los marcos se cortan al alto de la luz.',
    `Bisagras: 3 de 3" en puerta de hasta 2.10 m (a 20 cm de arriba, 25 cm de abajo y una al centro).`,
  ]
  if (w > 950) notes.push('Puerta de más de 95 cm de ancho: ponle un peinazo más y cuarta bisagra.')
  return {
    puerta: { w, h }, luz: { w: r1(luzW), h: r1(luzH) },
    cabecera: { largo: r1(totalW), ancho: anchoMarco },
    marcos: { largo: r1(luzH), ancho: anchoMarco, q: 2 },
    bastidor: [
      { n: 'Largueros (parados)', l: h, a: b, q: 2 },
      { n: 'Peinazos de arriba y abajo', l: peinazo, a: b, q: 2 },
      { n: 'Peinazos intermedios', l: peinazo, a: Math.min(b, 40), q: medios },
      { n: 'Refuerzo para la chapa', l: 400, a: b, q: 1 },
      { n: 'Caras de triplay o MDF de 3 mm', l: h, a: w, q: 2 },
    ],
    notes,
  }
}

// ── Puerta de marco y tablero ───────────────────────────────────────────────────────────────────────────────────────
export function panelDoor(i: { ancho: number; alto: number; larguero: number; ranura: number }): { n: string; l: number; a: number; q: number }[] | undefined {
  const inW = i.ancho - 2 * i.larguero, inH = i.alto - 2 * i.larguero
  if (!(inW > 30 && inH > 30)) return undefined
  return [
    { n: 'Largueros (parados)', l: i.alto, a: i.larguero, q: 2 },
    { n: 'Peinazos (con espiga a cada lado)', l: r1(inW + 2 * i.ranura), a: i.larguero, q: 2 },
    { n: 'Tablero del centro (con 3 mm de holgura)', l: r1(inH + 2 * i.ranura - 3), a: r1(inW + 2 * i.ranura - 3), q: 1 },
  ]
}

// ── Cortes en barras y tablones ─────────────────────────────────────────────────────────────────────────────────────
export type Bar = { cuts: number[]; left: number }
/** Acomoda las piezas en barras del mismo largo (de la más larga a la más corta, en la primera barra donde quepa). */
export function linearCut(pieces: { largo: number; cant: number }[], barra: number, sierra: number): { bars: Bar[]; tooLong: number[]; usedPct: number } {
  const all = pieces.flatMap((p) => Array.from({ length: Math.max(0, Math.round(p.cant)) }, () => p.largo)).filter((l) => l > 0).sort((a, b) => b - a)
  const bars: Bar[] = []
  const tooLong: number[] = []
  for (const l of all) {
    if (l > barra) { tooLong.push(l); continue }
    const bar = bars.find((b) => b.left >= l)
    if (bar) { bar.cuts.push(l); bar.left = r1(bar.left - l - sierra) }
    else bars.push({ cuts: [l], left: r1(barra - l - sierra) })
  }
  for (const b of bars) b.left = Math.max(0, b.left)
  const used = all.filter((l) => l <= barra).reduce((s, l) => s + l, 0)
  return { bars, tooLong, usedPct: bars.length ? Math.round((used / (bars.length * barra)) * 100) : 0 }
}

// ── Cubierta de madera maciza ───────────────────────────────────────────────────────────────────────────────────────
/** Tablas para encolar una cubierta: medidas de la cubierta en cm, tabla en pulgadas (grueso y ancho nominal). */
export function solidTop(i: { largoCm: number; anchoCm: number; gruesoIn: number; tablaIn: number; precioPt: number }): { tablas: number; largoTablaFt: number; pt: number; cost: number; anchoUtilCm: number } | undefined {
  // Al cantear y cepillar se pierde como 1 cm de ancho por tabla; de largo se dejan 10 cm para despuntar.
  const util = i.tablaIn * 2.54 - 1
  if (!(util > 1) || !(i.anchoCm > 0) || !(i.largoCm > 0)) return undefined
  const tablas = Math.ceil(i.anchoCm / util)
  const ft = Math.ceil(((i.largoCm + 10) / 30.48) * 2) / 2
  const pt = Math.round(((i.gruesoIn * i.tablaIn * ft) / 12) * tablas * 100) / 100
  return { tablas, largoTablaFt: ft, pt, cost: Math.round(pt * i.precioPt * 100) / 100, anchoUtilCm: r1(util) }
}

// ── Movimiento de la madera ─────────────────────────────────────────────────────────────────────────────────────────
/** Cuánto cambia de ancho por cada 1 % de humedad (corte plano, aproximado). */
export const WOOD_MOVE: Record<string, { label: string; k: number }> = {
  parota: { label: 'Parota', k: 0.0015 }, cedro: { label: 'Cedro rojo', k: 0.0021 }, pino: { label: 'Pino', k: 0.0026 },
  nogal: { label: 'Nogal', k: 0.0027 }, encino: { label: 'Encino', k: 0.0037 }, caoba: { label: 'Caoba', k: 0.0017 },
}
export const woodMovement = (i: { ancho: number; madera: string; cambio: number }) => r1(i.ancho * (WOOD_MOVE[i.madera]?.k ?? 0.0025) * Math.abs(i.cambio))

// ── Tornillo y unión ────────────────────────────────────────────────────────────────────────────────────────────────
export const SCREW_LENGTHS = [12, 16, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80]
export type JointInput = { atraviesa: number; recibe: number; tipo: 'canto' | 'cara'; largoUnion: number }
export type Joint = { tornillo: number; calibre: string; guia: number; tornillos: number; tarugo: number; tarugos: number; marks: number[]; notes: string[] }

export function jointFor(i: JointInput): Joint {
  // De cara a canto el tornillo entra a lo largo del tablero: unas 2.5 veces lo que atraviesa. De cara a cara no debe salirse.
  const max = i.tipo === 'cara' ? i.atraviesa + i.recibe - 3 : i.atraviesa * 3.4
  const want = i.tipo === 'cara' ? i.atraviesa + i.recibe * 0.7 : i.atraviesa * 3
  const tornillo = [...SCREW_LENGTHS].reverse().find((l) => l <= want && l <= max) ?? SCREW_LENGTHS[0]
  const fine = Math.min(i.atraviesa, i.recibe) <= 12
  const n = Math.max(2, Math.ceil(i.largoUnion / 200) + 1)
  const first = Math.min(50, i.largoUnion / 4)
  const marks = Array.from({ length: n }, (_, k) => Math.round(first + (k * (i.largoUnion - 2 * first)) / (n - 1)))
  const tarugo = Math.min(i.atraviesa, i.recibe) >= 18 ? 10 : Math.min(i.atraviesa, i.recibe) >= 12 ? 8 : 6
  const notes = [`Barreno guía de ${fine ? 2.5 : 3} mm y avellanado para que la cabeza quede al ras.`]
  if (i.tipo === 'canto' && i.recibe < 15) notes.push('El tablero que recibe es delgado: atornilla exactamente al centro del canto para que no se abra.')
  if (i.tipo === 'cara' && tornillo >= i.atraviesa + i.recibe - 3) notes.push('Va justo: revisa que la punta no asome por el otro lado.')
  return { tornillo, calibre: fine ? '3.5 mm (#6)' : '4 mm (#8)', guia: fine ? 2.5 : 3, tornillos: n, tarugo, tarugos: n, marks, notes }
}

// ── Escaleras ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function stairs(i: { altura: number; fondo: number }): { escalones: number; peralte: number; huella: number; largo: number; ok: boolean; notes: string[] } | undefined {
  if (!(i.altura > 200)) return undefined
  const n = Math.max(2, Math.round(i.altura / 175))
  const peralte = i.altura / n
  // Regla de comodidad: 2 peraltes + 1 huella = 63 cm.
  let huella = 630 - 2 * peralte
  const notes: string[] = []
  const largo = (n - 1) * huella
  let ok = true
  if (i.fondo > 0 && largo > i.fondo) {
    huella = i.fondo / (n - 1)
    ok = huella >= 250
    notes.push(ok ? 'Se ajustó la huella al espacio que tienes; queda un poco más parada que lo ideal.' : 'No cabe una escalera cómoda en ese espacio: hazla en L o con descanso, o dale más fondo.')
  }
  if (peralte > 190) notes.push('El escalón queda alto (más de 19 cm): agrega uno más si puedes.')
  return { escalones: n, peralte: r1(peralte), huella: r1(huella), largo: Math.round((n - 1) * huella), ok, notes }
}

// ── Zoclos y molduras ───────────────────────────────────────────────────────────────────────────────────────────────
/** Muros en metros («3.2, 4, 3.2, 4»), puertas en metros de ancho. */
export function baseboards(i: { muros: number[]; puertas: number[]; barra: number }): { metros: number; piezas: number; esquinas: number } {
  const total = i.muros.reduce((s, m) => s + Math.max(0, m), 0) - i.puertas.reduce((s, m) => s + Math.max(0, m), 0)
  const metros = Math.max(0, Math.round(total * 100) / 100)
  return { metros, piezas: i.barra > 0 ? Math.ceil((metros * 1.1) / i.barra) : 0, esquinas: i.muros.filter((m) => m > 0).length }
}

// ── Mesas y arcos ───────────────────────────────────────────────────────────────────────────────────────────────────
/** Personas que caben cómodas (60 cm por persona). Medidas en cm; redonda: solo el largo como diámetro. */
export function tableSeats(i: { largo: number; ancho: number; redonda: boolean }): { personas: number; canto: number } {
  if (i.redonda) return { personas: Math.max(0, Math.floor((Math.PI * i.largo) / 60)), canto: r1((Math.PI * i.largo) / 100) }
  const lados = Math.floor(i.largo / 60) * 2
  const cabeceras = i.ancho >= 80 ? 2 : 0
  return { personas: Math.max(0, lados + cabeceras), canto: r1((2 * (i.largo + i.ancho)) / 100) }
}
/** Radio de un arco a partir de su ancho (cuerda) y su altura (flecha). */
export const arcRadius = (ancho: number, flecha: number) => (flecha > 0 ? r1((ancho * ancho) / (8 * flecha) + flecha / 2) : 0)

// ── Medidas estándar ────────────────────────────────────────────────────────────────────────────────────────────────
/** Altura cómoda de la cubierta de cocina según la estatura de quien cocina (cm): al codo menos unos 12 cm. */
export const counterHeight = (estaturaCm: number) => Math.round(estaturaCm * 0.63 - 12)
/** Tele: a qué altura va el centro y la orilla de abajo, y a qué distancia se ve bien. Pulgadas y cm. */
export function tvPlacement(i: { pulgadas: number; ojosCm: number }): { centro: number; abajo: number; altoPantalla: number; anchoPantalla: number; distMin: number; distMax: number } {
  const alto = i.pulgadas * 2.54 * 0.49, ancho = i.pulgadas * 2.54 * 0.872
  return { centro: Math.round(i.ojosCm), abajo: Math.round(i.ojosCm - alto / 2), altoPantalla: Math.round(alto), anchoPantalla: Math.round(ancho), distMin: Math.round(i.pulgadas * 2.54 * 1.2), distMax: Math.round(i.pulgadas * 2.54 * 2.5) }
}
export const STANDARD_SIZES: [string, string][] = [
  ['Cubierta de cocina', '88 a 92 cm de alto, 60 cm de fondo'], ['Alacena sobre cubierta', 'empieza a 50–60 cm arriba de la cubierta; 30–35 cm de fondo'],
  ['Barra desayunador', '105–110 cm de alto con banco de 75 cm; o 90 cm con banco de 60–65 cm'], ['Entre asiento y barra', '25 a 30 cm'],
  ['Escritorio', '73–75 cm de alto, 60 cm de fondo; silla de 45 cm'], ['Mesa de comedor', '75 cm de alto; 60 cm de ancho por persona'],
  ['Closet', '60 cm de fondo; tubo a 100 y 200 cm (doble) o a 170 cm (vestidos)'], ['Buró', 'a la altura del colchón, 55–65 cm'],
  ['Mueble de baño', '80–85 cm de alto a la cubierta'], ['Zoclo', '10 cm de alto, metido 5–7 cm'],
  ['Pasillo entre muebles', 'mínimo 90 cm; en cocina 100–120 cm'], ['Repisa de libros', '25–30 cm de fondo, 30–35 cm entre repisas'],
]

// ── Mezcla de cemento ─────────────────────────────────────────────────────────────────────────────────────────────
export type MixPart = 'arena' | 'cemento' | 'agua' | 'bultos'
/**
 * Regla de tres con la receta de la mezcla (por ejemplo 5 paladas de arena, 3 cucharadas de cemento y 2 litros de agua):
 * de lo que vas a gastar de una cosa sale cuánto ocupas de lo demás. Con «cucharadas por bulto» también salen los bultos.
 */
export function mortarMix(i: { arena: number; cemento: number; agua: number; de: MixPart; cantidad: number; porBulto?: number }): { arena: number; cemento: number; agua: number; mezclas: number; bultos?: number } | null {
  if (!(i.arena > 0) || !(i.cemento > 0) || !(i.agua >= 0) || !(i.cantidad > 0)) return null
  const pb = i.porBulto && i.porBulto > 0 ? i.porBulto : undefined
  if (i.de === 'bultos' && !pb) return null
  const base = i.de === 'arena' ? i.arena : i.de === 'cemento' ? i.cemento : i.de === 'agua' ? i.agua : i.cemento / pb!
  if (!(base > 0)) return null
  const mezclas = i.cantidad / base
  const cemento = r1(i.cemento * mezclas)
  return { arena: r1(i.arena * mezclas), cemento, agua: r1(i.agua * mezclas), mezclas: r1(mezclas), ...(pb && { bultos: r1(cemento / pb) }) }
}
