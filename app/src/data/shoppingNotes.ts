// «Lo que yo apunté»: la lista de compras que el dueño escribe a mano, como en el blog de notas. Cada renglón es su propia
// fila de `doc` (kind 'compra'), así dos teléfonos que apuntan o palomean al mismo tiempo no se borran lo del otro.
// El texto se guarda y se enseña como se escribió; la cantidad y la unidad se entienden aparte (`readShop`), sin cambiarlo.
// Este archivo no carga el cotizador: la lista abre al instante.
import { db } from './db'
import { restoreDoc, type Doc } from './docs'
import { rememberBase } from './noteMerge'
import { normalizeNumber } from './number'

export interface ShopLine {
  id: string
  /** Como se escribió. */
  text: string
  /** Lugar en la lista: el número mayor va arriba (lo último que se apuntó). */
  order: number
  /** Cuándo se compró. */
  done?: string
  jobId?: string
  supplier?: string
  /** Se parece a algo que calcula la app, pero el dueño dijo que es aparte. */
  apart?: boolean
  /** El gasto con el que se anotó esta compra. */
  expenseId?: string
  /** El dueño no quiso anotar el gasto: ya no se le pregunta. */
  noExpense?: boolean
  /** En otro teléfono lo corrigieron distinto al mismo tiempo: lo que decía allá, para escoger. */
  other?: string
}

// ---------- Leer un renglón ----------

/** Plural con el que se guarda, singular y otras formas de escribirla. */
const UNITS: [string, string, string[]][] = [
  ['hojas', 'hoja', []], ['piezas', 'pieza', ['pza', 'pzas', 'pz', 'pzs']], ['pares', 'par', []], ['cajas', 'caja', []],
  ['metros', 'metro', ['m', 'mt', 'mts', 'ml']], ['litros', 'litro', ['l', 'lt', 'lts']], ['kilos', 'kilo', ['kg', 'kgs']],
  ['rollos', 'rollo', []], ['bolsas', 'bolsa', []], ['tramos', 'tramo', []], ['juegos', 'juego', []], ['botes', 'bote', []],
  ['cubetas', 'cubeta', []], ['latas', 'lata', []], ['paquetes', 'paquete', ['paq']], ['sacos', 'saco', []],
  ['galones', 'galon', []], ['tiras', 'tira', []], ['pies', 'pie', []],
]
const UNIT = new Map(UNITS.flatMap(([many, one, more]) => [many, one, ...more].map((w) => [w, many] as const)))
/** «Dos docenas de bisagras» son 24 piezas. */
const PACK: Record<string, number> = { docena: 12, docenas: 12, ciento: 100, cientos: 100, millar: 1000, millares: 1000 }
/** Después del número: es una medida, no cuántos («15 mm blanco», «2 x 4 de pino», «1/2 pulgada»). */
const SIZE = /^(mm|cm|pulgadas?|pulg|plg|in|["'”’%°×]|x\s*\d|por\s+\d|m2|m²|(?:mts?|metros?)\s?(?:2|²|cuadrados?)|watts?|w|volts?|v|grados?|milimetros?|centimetros?)(?![a-z])/

const WORDS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuna: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000, medio: 0.5, media: 0.5,
}
for (const w of Object.keys(WORDS)) if (w.endsWith('cientos') || w === 'quinientos') WORDS[w.replace(/os$/, 'as')] = WORDS[w]
/** Un número dicho con palabras al principio: «mil quinientas», «doscientos cincuenta», «treinta y dos». `from`: lo que ya va («2 mil»). */
function spokenNumber(p: string, from?: number): { n: number; end: number } | undefined {
  let total = 0, cur = from ?? 0, end = 0, thousands = false, full = false
  for (;;) {
    const m = /^( y)?( ?)([a-z]+)(?= |$)/.exec(p.slice(end)), w = m?.[3] ?? '', v = WORDS[w]
    if (!m || !v || v < 1 || (end > 0 && !m[2]) || full) break
    if (m[1]) { if (!(cur % 100 >= (v > 5 ? 10 : 20) && cur % 10 === 0 && v < 10) || !p[end + m[0].length]) break; cur += v }
    else if (v === 1000) { if (thousands) break; total = (cur || 1) * 1000; cur = 0; thousands = true }
    else if (from !== undefined && !thousands) break
    // «Un ciento de pijas» es un paquete de cien; «ciento veinte», un número.
    else if (w === 'ciento' && !WORDS[/^ ([a-z]+)/.exec(p.slice(end + m[0].length))?.[1] ?? '']) break
    else if (v >= 100 ? cur === 0 : cur % 100 === 0) { cur += v; full = w === 'cien' && !/^ mil /.test(p.slice(end + m[0].length)) }
    else break
    end += m[0].length
  }
  return end ? { n: total + cur, end } : undefined
}
const GLYPH: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 }

/** Sin acentos ni mayúsculas y del mismo largo, para poder cortar el texto original en el mismo lugar. */
const plain = (s: string) => [...s].map((c) => { const p = c.normalize('NFD')[0].toLowerCase(); return p.length === c.length ? p : c }).join('')
const round = (n: number) => Math.round(n * 1000) / 1000

export type ShopRead = { /** Cuántos; no viene si no se dijo o no es seguro. */ qty?: number; unit?: string; /** Qué es, sin la cantidad ni la unidad. */ name: string }

/** El número con el que empieza el texto y dónde acaba. `part`: es una fracción suelta. `dot`: «1.500», que puede ser mil quinientos. */
function leadingNumber(p: string): { n: number; end: number; part?: boolean; dot?: boolean } | undefined {
  const quarter = /^(?:(un )?cuarto|(tres cuartos|3\/4|¾)|(medio|1\/2|½)) de (?=(litro|kilo|galon)\b)/.exec(p)
  if (quarter) return { n: quarter[2] ? 0.75 : quarter[3] ? 0.5 : 0.25, end: quarter[0].length }
  // «2 y media hojas», «una y media hojas».
  const andHalf = /^(\d{1,3}|[a-z]+) y medi[oa](?= [a-z])/.exec(p), whole = andHalf ? Number(andHalf[1]) || WORDS[andHalf[1]] || 0 : 0
  if (andHalf && whole >= 1) return { n: whole + 0.5, end: andHalf[0].length }
  const frac = /^(?:(\d+)\s+)?(\d+)\/(\d+)(?![\d/])/.exec(p)
  if (frac && Number(frac[3])) return { n: round(Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3])), end: frac[0].length, part: !frac[1] }
  const digits = /^(\d[\d.,]*\d|\d)\s*([½¼¾])?/.exec(p)
  if (digits) {
    const clean = normalizeNumber(digits[1])
    if (clean === null) return undefined
    const n = round(Number(clean) + (digits[2] ? GLYPH[digits[2]] : 0)), end = digits[0].trimEnd().length
    // «2 mil pijas».
    const more = /^ mil(?= )/.test(p.slice(end)) ? spokenNumber(p.slice(end), n) : undefined
    return more ? { n: more.n, end: end + more.end } : { n, end, ...(/^\d{1,3}\.\d{3}$/.test(digits[1]) && { dot: true }) }
  }
  if (GLYPH[p[0]]) return { n: GLYPH[p[0]], end: 1, part: true }
  const half = /^(medio|media)(?= |$)/.exec(p)
  return half ? { n: 0.5, end: half[0].length, part: true } : spokenNumber(p)
}

/** Entiende cuántos y de qué: «10 pijas 2 pulgadas» → 10 piezas; «2 hojas blanco 15» → 2 hojas; «resistol» → sin cantidad. */
export function readShop(text: string): ShopRead {
  const src = text.trim().replace(/\s+/g, ' ')
  const p = plain(src)
  const only: ShopRead = { name: src }
  const lead = leadingNumber(p)
  if (lead && lead.n > 0) {
    let at = lead.end
    while (p[at] === ' ') at++
    let rest = p.slice(at)
    // «2x4», «3/4-16», «10mm»: pegado a otra cosa que no es unidad, es una medida o un modelo.
    if (!rest || SIZE.test(rest)) return only
    const word = /^([a-z]+)\.?(?= |$)/.exec(rest)
    const glued = at === lead.end
    let { n } = lead
    let unit: string | undefined
    if (word && (UNIT.has(word[1]) || PACK[word[1]])) {
      if (PACK[word[1]]) { n = round(n * PACK[word[1]]); unit = 'piezas' } else unit = UNIT.get(word[1])
      at += word[0].length
      const half = /^ y (medio|media)\b/.exec(p.slice(at))
      if (half && !PACK[word[1]]) { n = round(n + 0.5); at += half[0].length }
    } else if (glued || lead.part) return only
    // De lo que se cuenta entero, «1.500» son mil quinientas; «1.500 litros» sí es litro y medio.
    if (lead.dot && (!unit || ['piezas', 'hojas', 'cajas', 'pares'].includes(unit))) n = Math.round(n * 1000)
    rest = p.slice(at)
    at += /^ *(?:(?:de|del) )?/.exec(rest)![0].length
    const name = src.slice(at).trim()
    // «2 litros» sin decir de qué: se queda el texto completo como nombre.
    return { qty: n, unit: unit ?? 'piezas', name: name || src }
  }
  // «Litro y medio de thinner», «docena de bisagras».
  const bare = /^([a-z]+)( y (?:medio|media))? de /.exec(p)
  if (bare && (PACK[bare[1]] || (UNITS.some(([, one]) => one === bare[1]) && bare[2]))) {
    const pack = PACK[bare[1]]
    return { qty: pack ? pack * (bare[2] ? 1.5 : 1) : 1.5, unit: pack ? 'piezas' : UNIT.get(bare[1]), name: src.slice(bare[0].length).trim() || src }
  }
  // La cantidad al final: «resistol 2 litros», «bisagras x 10», «bisagras (10)». «Tubo de 3 metros» es su medida.
  const tail = /^(.*[^\s\d.,/])\s+(\d[\d.,]*)\s*([a-z]+)\.?$/.exec(p)
  if (tail && UNIT.has(tail[3]) && !/ (de|por|x|a|con|del)$/.test(tail[1]) && !UNIT.has(tail[1].split(' ')[0])) {
    const n = Number(normalizeNumber(tail[2]) ?? 0)
    if (n > 0) return { qty: round(n), unit: UNIT.get(tail[3]), name: src.slice(0, tail[1].length).trim() }
  }
  const times = /^(.*[a-z])\s*(?:(?:\s[x×]\s?|:\s*)(\d+)|\((\d+)\))$/.exec(p)
  const n = Number(times?.[2] ?? times?.[3] ?? 0)
  return times && n > 0 ? { qty: n, unit: 'piezas', name: src.slice(0, times[1].length).trim() } : only
}

/** «10 piezas», «1 hoja», «0.5 litros»; vacío si no se dijo cuántos. */
export function shopAmount(r: ShopRead): string {
  if (!r.qty || !r.unit) return ''
  const one = UNITS.find(([many]) => many === r.unit)?.[1].replace('galon', 'galón')
  return `${r.qty} ${r.qty === 1 && one ? one : r.unit}`
}

const BOLD = /(?<=^|\s)([*_~])(\S(?:[^*_~]*\S)?)\1(?=$|[\s.,:;])/g
const NUMBERED = /^\s*(\d{1,3})(?:[.)]|\s?[-–])\s+(?=\p{L}|\d)/u
/**
 * Un texto pegado, en renglones. Solo se quitan los adornos: viñetas, guiones, casillas, las negritas de WhatsApp y los números de
 * una lista numerada (1, 2, 3…). Nunca palabras; un «3. brochas» solo se queda como está.
 */
export function splitLines(text: string): string[] {
  let lines = text.split(/\r\n|[\r\n\u2028\u2029]/).map((l) => l.replace(BOLD, '$2'))
  const nums = lines.flatMap((l) => { const m = NUMBERED.exec(l); return m ? [Number(m[1])] : [] })
  if (nums.length > 1 && nums.every((n, i) => n === i + 1)) lines = lines.map((l) => l.replace(NUMBERED, ''))
  return lines.map((l) => l.replace(/^\s*(?:(?:[-–—*•·▪◦‣☐☑✓✔]|\[[ xX]?\])\s*)+(?=\S)/u, '').trim()).filter((l) => /[\p{L}\p{N}]/u.test(l))
}

/** Después de la «y» sigue otra cosa de la misma: su color, cómo es. «Jaladera blanca y negra» es un renglón. */
const SAME_THING = /^(medi[oa]|blanc[oa]s?|negr[oa]s?|gris(es)?|cafes?|nogal|natural(es)?|encino|roble|maple|cromad[oa]s?|dorad[oa]s?|platead[oa]s?|satinad[oa]s?|mate|brillantes?|larg[oa]s?|cort[oa]s?|chic[oa]s?|grandes?|grues[oa]s?|delgad[oa]s?|cerrar|hembras?|machos?|derech[oa]s?|izquierd[oa]s?|roj[oa]s?|azul(es)?|verdes?|amarill[oa]s?)$/
const apart = (before: string, next: string) => !SAME_THING.test(next) && !/ (con|para|entre) /.test(` ${before} `)
/** Lo que se pide contado: donde empieza otra cantidad de una de estas, empieza otro renglón. */
const COUNTED = /^(bisagras|correderas|extensiones|jaladeras|manijas|tiradores|rieles|tubos|soportes|pistones|patas|niveladores|pijas|tornillos|clavos|taquetes|chapas|cerraduras|candados|brocas|lijas|brochas|rodillos|escuadras|ruedas|rodajas|llantas|lamparas|focos|contactos|apagadores|repisas|puertas)$/
/** Sin pausa entre una cosa y otra: «diez pijas de dos pulgadas dos hojas de blanco» son dos renglones. */
function splitCounted(s: string): string[] {
  const p = plain(s)
  for (const m of p.matchAll(/ (?=(\S+) ([a-z]+)(?: ([a-z]+))?)/g)) {
    const before = p.slice(0, m.index), prev = before.split(' ').pop()!, read = readShop(before)
    if (!(/^\d/.test(m[1]) || (WORDS[m[1]] ?? 0) >= 1) || !read.qty || read.name === before || UNIT.has(plain(read.name))) continue
    // «Tres hojas de blanco dos de nogal»: el dos son hojas; «blanco quince de Arauco» es el grueso.
    const n = Number(m[1]) || WORDS[m[1]], more = m[2] === 'de' && !!m[3] && !WORDS[m[3]] && !SIZE.test(m[3]) && read.unit === 'hojas' && n <= 50 && ![5.5, 6, 9, 12, 15, 16, 18, 19, 25, ...(/\b(fondos?|mdf|triplay)\b/.test(before) ? [3] : [])].includes(n)
    if (!UNIT.has(m[2]) && !COUNTED.test(m[2]) && !more) continue
    // «Blanco quince tres litros»: el quince es el grueso de la hoja. En lo demás, dos números seguidos son uno solo.
    if (/^(de|del|por|x|a|con|y|entre|cada)$/.test(prev) || ((WORDS[prev] || /\d$/.test(prev)) && read.unit !== 'hojas')) continue
    return [s.slice(0, m.index), ...splitCounted(s.slice(m.index + 1))]
  }
  return [s]
}
/**
 * Lo dictado de corrido, en renglones: corta en comas, puntos, «siguiente», en la «y» que va antes de otra cosa («diez pijas y
 * resistol») y donde empieza otra cantidad. «Treinta y dos», «litro y medio» y «blanca y negra» no se parten.
 */
export function splitSpoken(text: string): string[] {
  const parts = text.split(/\s*[,;](?!\d)\s*|\s*\.(?=\s|$)\s*|\s+(?:siguiente|punto y aparte)(?=\s|$)\s*|\n+/iu)
  const out: string[] = []
  for (const part of parts) {
    let from = 0
    for (const m of part.matchAll(/\s+y\s+(?=(\S+))/giu)) {
      const next = plain(m[1]), prev = plain(part.slice(from, m.index)).trim().split(/\s+/).pop() ?? ''
      const number = /^\d/.test(next) || (WORDS[next] ?? 0) >= 1
      if (number ? WORDS[prev] || /^\d+$/.test(prev) : !apart(plain(part.slice(from, m.index)), next)) continue
      out.push(part.slice(from, m.index))
      from = m.index + m[0].length
    }
    out.push(part.slice(from))
  }
  return splitLines(out.flatMap((s) => splitCounted(s.trim().replace(/^y\s+/i, ''))).join('\n'))
}

// ---------- ¿Se parece a lo que ya calcula la app? ----------

const FAMILY: [string, RegExp][] = [
  ['fondo', /\bfondos?\b/], ['canto', /\b((cubre|tapa|chapa)[ -]?)?cantos?\b|\bchapa[ -]?cintas?\b|\bvistas?\b/], ['bisagra', /\bbisagras?\b/], ['corredera', /\bcorrederas?\b|\briel(es)? telescop\w*|\bextensiones\b(?! (electric|de luz|de corriente))/],
  ['jaladera', /\b(jaladeras?|manijas?|tirador(es)?)\b/], ['led', /\bleds?\b/], ['soporte', /\bsoportes?\b/], ['tubo', /\btubos?\b/], ['riel', /\briel(es)?\b/],
  ['piston', /\bpiston(es)?\b/], ['push', /\bpush\b/], ['pata', /\b(patas?|niveladora?s?|nivelador(es)?)\b/], ['tela', /\btelas?\b/], ['espuma', /\bespumas?\b/],
  ['triplay', /\btriplay\b/], ['mdf', /\bmdf\b/], ['lambrin', /\blambrin\b/], ['tablero', /\b(melaminas?|tableros?|hojas?)\b/],
]
const BOARDS = ['fondo', 'mdf', 'tablero', 'triplay']
const FILL = new Set(['para', 'con', 'del', 'los', 'las', 'una', 'por', 'color', 'acabado', 'tono', 'mas', 'hoja', 'tablero', 'melamina', 'pulgada', 'metro', 'pieza', 'sencillo', 'normal', 'colgar', 'puerta', 'corrediza', 'mdf'].map((w) => stem(w)))
function stem(w: string): string { return w.length > 3 ? w.replace(/(es|s)$/, '').replace(/[aeo]$/, '') : w }

function traits(text: string, unit?: string) {
  // «Broca para bisagra» no es una bisagra: solo cuenta lo que va antes de «para».
  const full = plain(text)
  const p = full.split(' para ')[0]
  const family = FAMILY.find(([, re]) => re.test(p))?.[0] ?? (unit === 'hojas' ? 'tablero' : undefined)
  const re = FAMILY.find(([k]) => k === family)?.[1]
  const sizes = new Set([...p.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm|pulgadas?|pulg|plg|m)\b/g)].map((m) => `${Number(m[1])}${m[2][0] === 'p' ? 'pulg' : m[2]}`))
  // El grueso de una hoja se dice sin unidad: «blanco 15».
  if (family && BOARDS.includes(family) && !sizes.size) for (const m of p.matchAll(/(?<![\d.])(3|5\.5|6|9|12|15|16|18|19|25)(?![\d.])/g)) sizes.add(`${Number(m[1])}mm`)
  const words = new Set((re ? p.replace(new RegExp(re.source, 'g'), ' ') : p).split(/[^a-z]+/).filter((w) => w.length > 2).map(stem).filter((w) => !FILL.has(w)))
  return { family, sizes, words }
}
const meets = <T,>(a: Set<T>, b: Set<T>) => [...a].some((x) => b.has(x))

/**
 * Lo de la app que parece ser lo mismo que un renglón escrito: del mismo tipo y sin medida ni color que lo contradiga.
 * Es solo para avisar («se parece a…»): nunca se juntan ni se quitan solos.
 */
export function alike<T extends { name: string }>(text: string, items: T[]): T[] {
  const read = readShop(text)
  const a = traits(read.name, read.unit)
  const found = items.flatMap((it) => {
    const b = traits(it.name)
    // En el taller a la melamina también le dicen «mdf blanco»: con el mismo color es la misma hoja.
    const board = a.family === 'mdf' && b.family === 'tablero' && meets(a.words, b.words)
    if (a.family !== b.family && !board) return []
    if (a.sizes.size && b.sizes.size && !meets(a.sizes, b.sizes)) return []
    const both = meets(a.words, b.words)
    if (a.words.size && b.words.size && !both) return []
    // Sin un tipo conocido hacen falta las mismas palabras.
    if (!a.family && !([...a.words].every((w) => b.words.has(w)) || [...b.words].every((w) => a.words.has(w)))) return []
    if (!a.family && !both) return []
    return [{ it, score: (both ? 2 : 0) + (meets(a.sizes, b.sizes) ? 1 : 0) }]
  })
  const top = Math.max(...found.map((f) => f.score), 0)
  return found.filter((f) => f.score === top).map((f) => f.it)
}

/** El renglón calculado al que se parece este, si el dueño no ha dicho que es aparte. */
export const alikeCalc = <T extends { name: string }>(l: Pick<ShopLine, 'text' | 'apart'>, calc: T[]): T | undefined => (l.apart ? undefined : alike(l.text, calc)[0])

// ---------- Guardar ----------

const KIND = 'compra' as const
const nowIso = () => new Date().toISOString()

/** Toda la lista: lo último que se apuntó va arriba. */
export async function listShop(businessId: string): Promise<ShopLine[]> {
  const rows = await db.doc.where({ businessId, kind: KIND }).toArray()
  return rows.filter((d) => !d.deletedAt).map((d) => ({ ...(d.data as ShopLine), id: d.id })).sort((a, b) => b.order - a.order || a.id.localeCompare(b.id))
}

/** Lo que falta por comprar. */
export const pendingShop = (lines: ShopLine[]) => lines.filter((l) => !l.done)
/** Lo ya comprado, lo más reciente primero. */
export const doneShop = (lines: ShopLine[]) => lines.filter((l) => l.done).sort((a, b) => b.done!.localeCompare(a.done!))

/** Lo comprado en los últimos días sin gasto anotado: se ofrece anotarlo una vez. */
export const unpaidShop = (lines: ShopLine[], now = Date.now()) => {
  const since = new Date(now - 7 * 86_400_000).toISOString()
  return doneShop(lines).filter((l) => !l.expenseId && !l.noExpense && l.done! >= since)
}

/** Apunta uno o varios renglones, en el orden en que vienen. Regresa sus ids (para «Deshacer»). */
export async function addShop(businessId: string, texts: string[], extra: Pick<ShopLine, 'jobId' | 'supplier'> = {}): Promise<string[]> {
  const clean = texts.map((t) => t.trim()).filter(Boolean)
  if (!clean.length) return []
  const at = nowIso()
  return db.transaction('rw', db.doc, async () => {
    const live = await listShop(businessId)
    // Siempre arriba de lo que ya está, aunque el reloj de otro teléfono vaya adelantado.
    const base = Math.max(Date.now(), live[0]?.order ?? 0)
    const rows: Doc[] = clean.map((text, i) => {
      const id = crypto.randomUUID()
      const data: ShopLine = { id, text, order: base + clean.length - i, ...(extra.jobId && { jobId: extra.jobId }), ...(extra.supplier?.trim() && { supplier: extra.supplier.trim() }) }
      return { id, businessId, kind: KIND, data, createdAt: at, updatedAt: at }
    })
    await db.doc.bulkPut(rows)
    return rows.map((r) => r.id)
  })
}

/**
 * Cambia algo de unos renglones leyendo lo último guardado: palomear no regresa el texto de antes. `undefined` quita el dato.
 * Lo que ya se borró se queda borrado.
 */
export async function changeShop(ids: string[], patch: Partial<Omit<ShopLine, 'id' | 'order'>>): Promise<void> {
  if (patch.text !== undefined && !patch.text.trim()) return // vacío no se guarda: para quitarlo está `removeShop`
  await db.transaction('rw', db.doc, db.outbox, db.syncState, async () => {
    for (const id of ids) {
      const d = await db.doc.get(id)
      if (!d || d.deletedAt || d.kind !== KIND) continue
      await rememberBase(d)
      const data = { ...(d.data as ShopLine), ...patch } as Record<string, unknown>
      for (const k of Object.keys(data)) if (data[k] === undefined || data[k] === '') delete data[k]
      await db.doc.update(id, { data, updatedAt: nowIso(), vv: undefined })
    }
  })
}

/** Palomear lo comprado, o quitarle la paloma. */
export const tickShop = (ids: string[], done: boolean) => changeShop(ids, done ? { done: nowIso() } : { done: undefined, noExpense: undefined })

/** Quita renglones (quedan borrados también en el otro teléfono). */
export async function removeShop(ids: string[]): Promise<void> {
  const now = nowIso()
  await db.transaction('rw', db.doc, db.outbox, db.syncState, async () => {
    for (const id of ids) {
      const d = await db.doc.get(id)
      if (!d || d.deletedAt) continue
      await rememberBase(d)
      await db.doc.update(id, { deletedAt: now, updatedAt: now, vv: undefined })
    }
  })
}

/** «Deshacer» de quitar: vuelven en su mismo lugar. */
export async function restoreShop(businessId: string, ids: string[]): Promise<void> {
  for (const id of ids) await restoreDoc(businessId, id)
}

// ---------- Agrupar ----------

export const sameSupplier = (a = '', b = '') => plain(a.trim()) === plain(b.trim())

export type ShopGroup = { key: string; title: string; lines: ShopLine[] }

/** Por proveedor o por obra; lo que no tiene va al final. `jobName` da el nombre de la obra (vacío si ya no existe). */
export function groupShop(lines: ShopLine[], by: 'supplier' | 'job', jobName: (id: string) => string = () => ''): ShopGroup[] {
  const map = new Map<string, ShopGroup>()
  for (const l of lines) {
    const title = by === 'supplier' ? l.supplier?.trim() ?? '' : l.jobId ? jobName(l.jobId) || 'Obra que ya no está' : ''
    const key = by === 'supplier' ? plain(title) : title && l.jobId ? l.jobId : ''
    const g = map.get(key) ?? { key, title: title || (by === 'supplier' ? 'Sin proveedor' : 'Sin obra'), lines: [] }
    g.lines.push(l)
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.title.localeCompare(b.title, 'es'))
}
