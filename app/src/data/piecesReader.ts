// Lee listas de piezas como las escribe, pega o dicta la gente: «720x560 2 lateral», una tabla de Excel, o «dos laterales de
// 720 por 560, canto un largo». Lo que se puede entender de dos formas sale con `duda`; lo que no se entiende va a `malas`.
// El orden escrito se respeta: lo primero es el largo, y el largo va con la veta. Todo sale en mm.
import type { Edges } from './bases'

export type ReadPiece = { l: number; a: number; q: number; n: string; e: Edges; material?: string; lock?: boolean; fiel: true; duda?: string; /** Venía bajo un título de fondo («Fondo», «Fondo triplay 6 mm»). */ fondo?: true; /** Renglón del texto (el primero es 1). */ fila: number }
export type BadRow = { fila: number; texto: string; motivo: string; /** Un renglón sin medidas que no se entendió: en qué material quedan las piezas de abajo. */ abajo?: string }
type Unit = 'mm' | 'cm' | 'm' | 'pulgada'
/** `unidad`: en la que está la pantalla; si no se dice, se saca de la lista y se avisa cuando no es seguro. `veta`: el material tiene veta y las piezas no se giran. `materiales`: cómo se llaman los que ya hay; un renglón que dice uno es su título. `actual`: el que lleva lo que no dice el suyo. */
export type ReadOpts = { unidad?: 'mm' | 'cm' | 'pulgada'; veta?: boolean; materiales?: string[]; actual?: string }

const F: Record<Unit, number> = { mm: 1, cm: 10, m: 1000, pulgada: 25.4 }
const UNIT_NAME: Record<Unit, string> = { mm: 'mm', cm: 'cm', m: 'm', pulgada: 'pulgadas' }
const HOJA_L = 2440, HOJA_A = 1220, MAX_Q = 500
/** Gruesos de tablero: un tercer número así puede ser el grueso y no cuántas son. */
const GRUESOS = [9, 12, 15, 16, 18, 19, 25], DELGADOS = [2.5, 3, 5.5, 6]
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const r1 = (n: number) => Math.round(n * 10) / 10
const show = (mm: number) => `${r1(mm)}`

// ── Números dichos con palabras ──

const WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, doscientas: 200, trescientas: 300, quinientas: 500, cero: 0 }

/** Lo que puede seguir de una medida dicha. */
const SIGUE = /^(por|x|y|e|con|sin|punto|coma|mil|mm|cms?|m|mts?|milimetros?|centimetros?|metros?|pulgadas?|cantos?|cubrecantos?|largo|ancho|alto|fondo)$/
/** «setenta y dos y medio» → 72.5; «dos setecientos veinte» → 2 720. `dudoso`: «uno veinte» puede ser 1.20 m. */
function wordsToDigits(text: string): { text: string; dudoso: boolean } {
  let dudoso = false
  const parts = text.split(/([\p{L}]+)/u), out: string[] = []
  const word = (i: number) => (i < parts.length && i % 2 ? plain(parts[i]) : '')
  const blank = (i: number) => /^\s+$/.test(parts[i] ?? '')
  /** La unidad en `k` abre otra pieza: «tres de ochocientos», «dos bases», «dos piezas». */
  const nueva = (k: number) => { const a = blank(k + 1) ? word(k + 2) : ''; return a === 'de' ? word(k + 4) in WORDS || /\d/.test(parts[k + 3] ?? '') : !!a && !(a in WORDS) && !SIGUE.test(a) }
  for (let i = 0; i < parts.length; i++) {
    const w = word(i)
    if (!w || !(w in WORDS || (w === 'mil' && i))) { out.push(parts[i]); continue }
    // Junta mientras sigan bajando: cientos, decenas, unidades.
    let total = 0, cur = 0, last = Infinity, j = i, any = false, conY = false
    for (;;) {
      const x = word(j)
      if (x === 'mil' && total === 0) { total = (cur || 1) * 1000; cur = 0; last = 1000 }
      else if (x in WORDS) {
        const v = WORDS[x], rank = v >= 100 ? 100 : v >= 10 ? 10 : 1
        // Tras una decena la unidad lleva «y»: «sesenta dos» son 60 y 2.
        if (any && (rank >= last || v === 0 || (rank === 1 && last === 10 && !conY))) break
        // «quinientos dos bases»: el dos puede ser de lo que sigue.
        if (any && rank === 1 && !conY && nueva(j)) { dudoso = true; break }
        cur += v; last = rank
      } else break
      any = true
      if (!blank(j + 1)) { j += 1; break }
      conY = word(j + 2) === 'y' && blank(j + 3) && word(j + 4) in WORDS && WORDS[word(j + 4)] < 10 && last === 10 && cur % 10 === 0 && cur % 100 >= 30
      // «sesenta y tres de ochocientos» son 60 y luego 3 piezas; «sesenta y dos bases», casi siempre también.
      // Al empezar no hay medida de la que venga el 60: «treinta y dos tablas» son 32.
      if (conY && nueva(j + 4) && parts.slice(0, i).join('').trim()) { conY = false; dudoso = true; j += 1; break }
      j += conY ? 4 : 2
    }
    // `j` quedó en la palabra que ya no entró, o en el texto que sigue.
    const next = j % 2 ? j - 1 : j
    let val = String(total + cur)
    if (blank(next) && ['punto', 'coma'].includes(word(next + 1)) && blank(next + 2)) {
      const dec = word(next + 3), n = WORDS[dec] ?? NaN
      if (Number.isFinite(n) && n > 0 && n < 100) { val += `.${n}`; out.push(val); i = next + 3; continue }
    }
    if (blank(next) && word(next + 1) === 'y' && blank(next + 2) && /^medi[oa]$/.test(word(next + 3))) { out.push(`${val}.5`); i = next + 3; continue }
    // «de uno veinte por sesenta»: así se dice 1.20 m.
    const n2 = WORDS[word(next + 1)]
    if (total === 0 && cur >= 1 && cur <= 3 && blank(next) && n2 >= 10 && n2 < 100 && ['de', 'por', 'x', 'largo', 'ancho', 'alto'].includes(word(i - 2))) {
      const rest = word(next + 3) === 'y' && WORDS[word(next + 5)] < 10 ? next + 5 : next + 1
      out.push(`${cur}.${n2 + (rest > next + 1 ? WORDS[word(rest)] : 0)}`); dudoso = true; i = rest; continue
    }
    out.push(val); i = next - 1
  }
  return { text: out.join(''), dudoso }
}

/** Formas de decir que conviene dejar parejas antes de leer. */
function spoken(raw: string): { text: string; dudoso: boolean } {
  raw = raw.replace(/\bcada\s+un[oa]\b|\bc\/u\b/gi, ' ').replace(/(^|[\s,;])(\d+)\s?x(?=\s+[\p{L}])/giu, '$1$2').replace(/^\s*x\s?(\d+)(?=\s+[\p{L}\d])/iu, '$1')
    // «.60» es 0.60, «28½» son 28 1/2 pulgadas y «a la veta» es que no se gire (si no habla del canto).
    .replace(/(^|[^\d.,])\.(?=\d)/g, '$10.').replace(/\s?([½¼¾])/g, (_m, x: string) => ` ${{ '½': '1/2', '¼': '1/4', '¾': '3/4' }[x]}`)
    .replace(/\ba lo largo\b(?! de)|\b(?:a|con) la veta\b|\bal hilo\b/gi, (m, at: number, all: string) => (/cant[oe]\p{L}*[^,;\d]*$/iu.test(all.slice(0, at)) ? m : 'con veta'))
  const w = wordsToDigits(raw.replace(/\bpar de\b/gi, '\uE0002 de ').replace(/\b(?:un|1)\s*\uE000/gi, '').replace(/\uE000/g, '').replace(/\bmedia docena( de)?\b/gi, '6').replace(/\b(?:una )?docena( de)?\b/gi, '12').replace(/\bmedio metro\b/gi, '0.5 m').replace(/\bmetro y medio\b/gi, (_m, at: number, all: string) => (/\b(un|1)\s*$/i.test(all.slice(0, at)) ? 'metro y medio' : '1.5 m')))
  const text = w.text
    .replace(/(\d)\s+(?:punto|coma)\s+(\d)/gi, '$1.$2')
    .replace(/(\d+)\s*metros?\s+y\s+medio\b/gi, '$1.5 m')
    .replace(/(\d+)\s*(?:m|metros?)\s+(?:con\s+|y\s+)?(\d{2})(?:\s*(?:cm|cent[ií]metros?))?(?=\s*(?:$|[,;.]|x\b|por\b|de\b))/gi, '$1.$2 m')
    .replace(/(\d)\s+y\s+medi[oa]\b/gi, '$1.5')
  return { text, dudoso: w.dudoso }
}

// ── Partes de un renglón ──

type Side = 'L' | 'A' | 'larga' | 'corta' | 'frente' | '?'
type SideItem = { side: Side; c: number; g?: 'D' | 'G' }
type Lab = 'largo' | 'ancho' | 'alto' | 'fondo'
type Tok = { raw: string; /** Va pegado a lo anterior. */ glued?: boolean } & (
  | { t: 'n'; v: number; u?: Unit; pza?: boolean; lab?: Lab; pre?: boolean; dec?: boolean }
  | { t: 'x' } | { t: 'w'; s: string } | { t: 'p' } | { t: 'bad' }
  | { t: 'e'; items: SideItem[]; duda?: string; code?: string } | { t: 'm'; s: string } | { t: 'k'; lock: boolean } | { t: 'q'; v: number })

const UNIT_RE = /^\s*(mm|mil[ií]metros?|cms?|cent[ií]metros?|mts?|metros?|m|pulgadas?|pulgs?|plg|in|"|”|″|'')(?![\p{L}\d])\.?/iu
const unitOf = (s: string): Unit => { const x = plain(s); return x === 'mm' || x.startsWith('mil') ? 'mm' : x.startsWith('c') ? 'cm' : x.startsWith('m') ? 'm' : 'pulgada' }
const PZA_RE = /^\s*(pzas?|pzs?|piezas?|uds?|unidades|unidad|copias?|veces|juegos?|tantos)(?![\p{L}\d])\.?/iu

/** «720x560 2 a mano», «2 a lo largo»: el 2 es cuántas son y «a» es una palabra; pegado (2A) o junto a «canto» son dos anchos. */
function esCuantas(antes: string, m: RegExpMatchArray, sigue: string, out: Tok[]): boolean {
  if (m[3] || !/\sa$/i.test(m[0]) || !/^\s+[\p{L}\d]/u.test(sigue)) return false
  return out[out.length - 1]?.t !== 'e' && !/cant[oe]\p{L}*[^\d]*$/iu.test(antes) && !/^\s+(cantos?|cubrecantos?|[yYeE]\s+[12]\s?l|[12]\s?l)(?!\p{L})/iu.test(sigue)
}

function tokens(s: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  const push = (t: Tok, len: number) => { out.push({ ...t, glued: i > 0 && !/\s/.test(s[i - 1]) } as Tok); i += len }
  while (i < s.length) {
    const rest = s.slice(i)
    const sp = rest.match(/^\s+/)
    if (sp) { i += sp[0].length; continue }
    // 28 1/2, 28-1/2 o 1/2 (solo fracciones de pulgada).
    const fr = rest.match(/^(?:(\d+)(?:\s+|-))?(\d{1,2})\/(2|4|8|16|32)(?!\d)/)
    if (fr && Number(fr[2]) < Number(fr[3])) {
      const u = rest.slice(fr[0].length).match(UNIT_RE)
      push({ t: 'n', v: Number(fr[1] ?? 0) + Number(fr[2]) / Number(fr[3]), u: u ? unitOf(u[1]) : 'pulgada', raw: fr[0] }, fr[0].length + (u?.[0].length ?? 0))
      continue
    }
    const nm = rest.match(/^\d+(?:[.,]\d+)*/)
    if (nm) {
      const raw = nm[0], after = rest.slice(raw.length), v = number(raw)
      const prev = s[i - 1] ?? ' ', minus = prev === '-' && !/[\p{L}\d]/u.test(s[i - 2] ?? ' ') && !/\d\s*$/.test(s.slice(0, i - 1))
      if (v === undefined || prev === '$' || /^\s*[%/]/.test(after) || /^-\d/.test(after) || minus || (/[\p{L}]/u.test(prev) && !/[xX]/.test(prev))) { push({ t: 'bad', raw }, raw.length); continue }
      // Cantos en corto: 1L, 2L1A.
      const sides = rest.match(/^([12])\s?(l|a)(?:\s?[+y]?\s?([12])\s?(l|a))?(?![\p{L}\d])/iu)
      if (sides && !esCuantas(s.slice(0, i), sides, rest.slice(sides[0].length), out)) { push({ t: 'e', raw: sides[0], items: [[sides[1], sides[2]], [sides[3], sides[4]]].filter((x) => x[0]).map(([c, k]) => ({ side: k.toUpperCase() as Side, c: Number(c) })) }, sides[0].length); continue }
      const u = after.match(UNIT_RE), pz = !u && after.match(PZA_RE)
      if (pz) { push({ t: 'n', v, pza: true, raw }, raw.length + pz[0].length); continue }
      if (!u && /^[\p{L}]/u.test(after) && !/^[xX*]\s*\d/.test(after) && !/^x\s/i.test(after) && !/^[\p{L}]{4,}/u.test(after)) {
        const junk = rest.match(/^[\p{L}\d.,]+/u)![0]
        push({ t: 'bad', raw: junk }, junk.length); continue
      }
      push({ t: 'n', v, dec: raw.includes(','), ...(u && { u: unitOf(u[1]) }), raw }, raw.length + (u?.[0].length ?? 0))
      continue
    }
    const code = rest.match(/^[DG-]{4}(?![\p{L}\d-])/u)
    if (code && !(code[0] === '----' && /^-{5,}/.test(rest))) { push({ t: 'e', raw: code[0], items: [], code: code[0] }, 4); continue }
    const x = rest.match(/^(?:[x×✕*]|por(?![\p{L}]))(?=\s*\d)|^x(?=\s)/iu)
    if (x) { push({ t: 'x', raw: x[0] }, x[0].length); continue }
    const w = rest.match(/^[\p{L}][\p{L}\d'’]*/u)
    if (w) {
      // «x2» pegado ya se leyó arriba; una letra con número («A3») es parte del nombre.
      push({ t: 'w', s: plain(w[0]), raw: w[0] }, w[0].length); continue
    }
    push({ t: 'p', raw: rest[0] }, 1)
  }
  return out
}

/** Un número escrito: «720,5», «72.5», «1,200», «2,440.5». Lo que no es un solo número sale `undefined`. */
function number(raw: string): number | undefined {
  const s = raw.trim()
  if (/^\d+$/.test(s)) return Number(s)
  // Tres cifras tras la coma con una sola adelante: es millar (1,200 mm). En metros da lo mismo.
  if (/^[1-9][.,]\d{3}$/.test(s)) return Number(s.replace(/[.,]/, ''))
  if (/^[1-9],\d{3}\.\d{1,2}$/.test(s)) return Number(s.replace(',', ''))
  if (/^[1-9]\.\d{3},\d{1,2}$/.test(s)) return Number(s.replace('.', '').replace(',', '.'))
  if (/^\d+[.,]\d{1,2}$/.test(s) || /^0[.,]\d{3}$/.test(s)) return Number(s.replace(',', '.'))
  return undefined
}

const CANTO = /^(cantos?|cubrecantos?|tapacantos?|chapacintas?|enchapad[oa]s?|encintad[oa]s?|cantead[oa]s?|cintillas?|orillad[oa]s?)$/
const FILL = new Set(['de', 'en', 'al', 'a', 'lo', 'el', 'la', 'los', 'las', 'por', 'con', 'del', 'sus', 'solo', 'pvc', 'lleva', 'llevan'])
const COLOR = new Set(['blanco', 'blanca', 'negro', 'negra', 'gris', 'nogal', 'parota', 'encino', 'roble', 'maple', 'cerezo', 'wengue', 'arena', 'chocolate', 'natural', 'crudo', 'cruda', 'pino', 'ceniza', 'hueso', 'beige', 'hidrofugo', 'hidrofuga', 'resistente', 'rh', 'okume', 'caobilla', 'caoba', 'cedro', 'mate', 'brillante', 'textura', 'melaminico', 'enchapado', 'enchapada'])
const MATERIAL = /^(melamina|mdf|triplay|aglomerado|fibracel|macocel|osb|formaica)$/
const grueso = (v: number, u?: Unit): 'D' | 'G' | undefined => { const mm = u ? v * F[u] : v; return u && u !== 'mm' ? undefined : mm === 2 || mm === 3 ? 'G' : mm > 0 && mm <= 1 ? 'D' : undefined }

/** Junta en una sola parte lo que se dijo de cantos, material, giro y «720 de largo». */
function group(ts: Tok[]): Tok[] {
  const out: Tok[] = []
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]
    if (t.t !== 'w') {
      // «los cuatro cantos», «4 lados con canto»: el número va antes.
      const nx = ts[i + 1], n2 = ts[i + 2]
      if (t.t === 'n' && !t.u && !t.pza && nx?.t === 'w' && t.v >= 1 && t.v <= 4 && Number.isInteger(t.v)) {
        const side = sideWord(nx.s), canto = CANTO.test(nx.s) && (t.v === 1 || /s$/.test(nx.s))
        // «4 lados con canto grueso».
        const conCanto = side === '?' && n2?.t === 'w' && /^(con|de)$/.test(n2.s) && ts[i + 3]?.t === 'w' && CANTO.test((ts[i + 3] as { s: string }).s)
        if (conCanto) { const more = readSides(ts, i + 4), g = more?.items[0]?.g ?? more?.solo; out.push({ t: 'e', raw: '', items: [{ side: '?', c: t.v, ...(g && { g }) }] }); i = (more?.end ?? i + 4) - 1; dropThe(out); continue }
        if (canto) {
          const s2 = n2?.t === 'w' ? sideWord(n2.s) : undefined
          out.push({ t: 'e', raw: '', ...build([{ side: s2 && s2 !== 'todo' ? s2 : '?', c: t.v }]) }); i += s2 ? 2 : 1; dropThe(out); continue
        }
        if (side === 'L' || side === 'A') {
          // «1 largo y 2 anchos» sin decir canto: solo puede ser eso.
          const got = readSides(ts, i)
          if (got) { out.push({ t: 'e', raw: '', items: got.items, duda: got.duda }); i = got.end - 1; continue }
        }
      }
      out.push(t); continue
    }
    if (t.s === 'sin' && ts[i + 1]?.t === 'w' && CANTO.test((ts[i + 1] as { s: string }).s)) { out.push({ t: 'e', raw: '', items: [], code: '----' }); i++; continue }
    if (CANTO.test(t.s)) {
      const got = readSides(ts, i + 1)
      const before = out[out.length - 1]
      if (before?.t === 'w' && /^(con|lleva|llevan|todo)$/.test(before.s)) out.pop()
      if (got) { out.push({ t: 'e', raw: '', items: before?.t === 'w' && before.s === 'todo' ? [{ side: '?', c: 4 }] : got.items, duda: got.duda }); i = got.end - 1 }
      else if (before?.t === 'w' && before.s === 'todo') out.push({ t: 'e', raw: '', items: [{ side: '?', c: 4 }] })
      else out.push({ t: 'e', raw: '', items: [], duda: '¿Qué lados llevan canto?' })
      continue
    }
    if (/^l[12]$/.test(t.s) || (/^a[12]$/.test(t.s) && out[out.length - 1]?.t === 'e')) { out.push({ t: 'e', raw: '', items: [], code: { l1: 'D---', l2: '-D--', a1: '--D-', a2: '---D' }[t.s] }); continue }
    if (MATERIAL.test(t.s)) {
      let j = i + 1, s = t.raw
      for (;;) {
        const a = ts[j], b = ts[j + 1]
        if (a?.t === 'w' && COLOR.has(a.s)) { s += ` ${a.raw}`; j++; continue }
        const n = a?.t === 'n' ? a : a?.t === 'w' && a.s === 'de' && b?.t === 'n' ? b : undefined
        if (n?.u === 'mm' && n.v >= 2 && n.v <= 40) { s += ` ${n.raw} mm`; j += a === n ? 1 : 2; continue }
        break
      }
      dropThe(out)
      out.push({ t: 'm', s: t.s === 'mdf' || t.s === 'osb' ? t.s.toUpperCase() + s.slice(3) : s[0].toUpperCase() + s.slice(1), raw: s }); i = j - 1; continue
    }
    const two = `${t.s} ${ts[i + 1]?.t === 'w' ? (ts[i + 1] as { s: string }).s : ''}`
    if (/^(con veta|no girar|no gira|no voltear|sin girar)$/.test(two)) { out.push({ t: 'k', lock: true, raw: '' }); i++; continue }
    if (/^(veta|veteada|veteado)$/.test(t.s) && ts[i + 1]?.t !== 'w' && out.some((x) => x.t === 'n')) { out.push({ t: 'k', lock: true, raw: '' }); continue }
    if (/^(sin veta|puede girar|se gira|si gira)$/.test(two)) { if (out[out.length - 1]?.t === 'w' && (out[out.length - 1] as { s: string }).s === 'se') out.pop(); out.push({ t: 'k', lock: false, raw: '' }); i++; continue }
    if (/^(cantidad|cant|cantidades|qty|pzas?|piezas?)$/.test(t.s) || (t.s === 'c' && ts[i + 1]?.t === 'p' && /[:=]/.test(ts[i + 1].raw))) {
      let j = i + 1
      while (ts[j]?.t === 'p' && /[:=.]/.test(ts[j].raw)) j++
      const n = ts[j]
      if (n?.t === 'n' && !n.u && ts[j + 1]?.t !== 'x' && (/^c|^q/.test(t.s) || j > i + 1)) { out.push({ t: 'q', v: n.v, raw: n.raw }); i = j; continue }
    }
    out.push(t)
  }
  // Medidas con su nombre: «720 de largo», «ancho: 560».
  const res: Tok[] = []
  for (let i = 0; i < out.length; i++) {
    const t = out[i], isLab = (x?: Tok): Lab | undefined => (x?.t === 'w' && /^(largo|ancho|alto|fondo)$/.test(x.s) ? (x.s as Lab) : undefined)
    if (t.t === 'n' && !t.pza) {
      const a = out[i + 1], lab = isLab(a) ?? (a?.t === 'w' && a.s === 'de' ? isLab(out[i + 2]) : undefined)
      // «1 fondo 700x500»: las medidas ya vienen con la x, así que es una pieza que se llama Fondo.
      const esNombre = lab === 'fondo' && isLab(a) && !t.u && t.v <= 99 && out[i - 1]?.t !== 'x' && out.some((x) => x.t === 'x')
      if (lab && !t.lab && !esNombre) { res.push({ ...t, lab }); i += isLab(a) ? 1 : 2; continue }
    }
    const short = t.t === 'w' && /^[la]$/.test(t.s) && out[i + 1]?.t === 'p' && /[:=]/.test(out[i + 1].raw), lab = isLab(t) ?? (short ? (t.t === 'w' && t.s === 'l' ? 'largo' : 'ancho') : undefined)
    if (lab) {
      let j = i + 1
      while ((out[j]?.t === 'p' && /[:=.]/.test(out[j].raw)) || (out[j]?.t === 'w' && (out[j] as { s: string }).s === 'de')) j++
      const n = out[j]
      if (n?.t === 'n' && !n.pza && !(lab === 'fondo' && out[j + 1]?.t === 'x')) { res.push({ ...n, lab, pre: true }); i = j; continue }
    }
    res.push(t)
  }
  return res
}
const dropThe = (out: Tok[]) => { while (out.length) { const t = out[out.length - 1]; if (t.t === 'w' && /^(los|las|con|de|en|el|la)$/.test(t.s)) out.pop(); else break } }
function sideWord(s: string): Side | 'todo' | undefined {
  if (/^largos?$/.test(s)) return 'L'
  if (/^(anchos?|cabezas?|cabeceras?)$/.test(s)) return 'A'
  if (/^(lados?|orillas?|costados?)$/.test(s)) return '?'
  if (/^(perimetral|alrededor|completo|perimetro)$/.test(s)) return 'todo'
  return undefined
}
const build = (items: SideItem[]): { items: SideItem[]; duda?: string } => ({ items })
/** Lee «un largo grueso y los dos anchos» desde `i`. `end`: donde ya no es del canto. */
function readSides(ts: Tok[], i: number): { items: SideItem[]; duda?: string; end: number; solo?: 'D' | 'G' } | undefined {
  const items: SideItem[] = []
  let c: number | undefined, plural = false, all = false, g: 'D' | 'G' | undefined, end = i, only: 'D' | 'G' | undefined
  const thick = (x: 'D' | 'G') => { const open = items.filter((y) => !y.g); if (open.length) for (const y of open) y.g = x; else g = x; only = x }
  for (let j = i; j < ts.length; j++) {
    const t = ts[j]
    if (t.t === 'e' && t.items.length && !t.code) { items.push(...t.items.map((x) => ({ ...x, g: x.g ?? g }))); end = j + 1; continue }
    if (t.t === 'n') {
      const gr = !t.pza ? grueso(t.v, t.u) : undefined
      if (gr && t.u === 'mm') { thick(gr); end = j + 1; continue }
      if (gr === 'D' && !Number.isInteger(t.v)) { thick(gr); end = j + 1; continue }
      // «…un largo y dos costados de 800 por 300»: ya es la pieza que sigue.
      const k = ts[j + 2]?.t === 'w' && (ts[j + 2] as { s: string }).s === 'de' ? j + 3 : j + 2
      if (ts[j + 1]?.t === 'w' && ts[k]?.t === 'n' && ts[k + 1]?.t === 'x') break
      if (!t.u && !t.pza && t.v >= 1 && t.v <= 4 && Number.isInteger(t.v) && c === undefined) { c = t.v; continue }
      break
    }
    if (t.t === 'p') { if (/[,:+()]/.test(t.raw)) continue; break }
    if (t.t !== 'w') break
    if (t.s === 'y' || t.s === 'e') { if (c !== undefined) break; continue }
    if (/^(ambos|ambas)$/.test(t.s)) { c = 2; continue }
    if (/^tod[oa]s?$/.test(t.s)) { all = true; if (t.s === 'todo' || t.s === 'toda') { end = j + 1; if (!items.length) items.push({ side: '?', c: 4, g }) } continue }
    if (/^(grueso|gruesa|gruesos)$/.test(t.s)) { thick('G'); end = j + 1; continue }
    if (/^(delgado|delgada|delgados|fino|sencillo)$/.test(t.s)) { thick('D'); end = j + 1; continue }
    if (/^(cortos?|cortas?|largas?)$/.test(t.s)) {
      const side: Side = t.s.startsWith('c') ? 'corta' : 'larga'
      const p = items[items.length - 1]
      // «un lado corto»: aclara el lado que se acaba de decir.
      if (p?.side === '?' && end === j) p.side = side
      else items.push({ side, c: c ?? (/s$/.test(t.s) ? 2 : 1), g })
      c = undefined; end = j + 1; continue
    }
    if (/^(frente|frontal|enfrente)$/.test(t.s)) { if (items.length || c !== undefined) break; items.push({ side: 'frente', c: 1, g }); end = j + 1; continue }
    const s = sideWord(t.s)
    if (s === 'todo' && items.some((x) => x.c === 4)) { end = j + 1; continue }
    if (s === 'todo') { items.push({ side: '?', c: 4, g }); end = j + 1; continue }
    if (s) {
      const p = items[items.length - 1]
      if ((s === 'L' || s === 'A') && p?.side === '?' && end === j && c === undefined) { p.side = s; end = j + 1; continue }
      if (all && s === '?') { items.splice(0, items.length, { side: '?', c: 4, g }) }
      else items.push({ side: s, c: c ?? (/s$/.test(t.s) ? (s === '?' ? 4 : 2) : 1), g })
      plural = false; c = undefined; end = j + 1; continue
    }
    if (FILL.has(t.s) || COLOR.has(t.s)) { plural ||= t.s === 'los'; continue }
    break
  }
  if (!items.length) return only ? { items, duda: '¿Qué lados llevan canto?', end, solo: only } : undefined
  return { items, end }
}

/** Los cantos dichos, a los cuatro lados: largo 1, largo 2, ancho 1, ancho 2. */
function edges(es: Extract<Tok, { t: 'e' }>[], l: number, a: number): { e: Edges; duda?: string } {
  const side = ['-', '-', '-', '-'], dudas: string[] = []
  for (const x of es) {
    if (x.duda) dudas.push(x.duda)
    if (x.code) { for (let i = 0; i < 4; i++) if (x.code[i] !== '-') side[i] = x.code[i]; continue }
    for (const it of x.items) {
      const g = it.g ?? 'D', put = (from: number, n: number) => { for (let i = from; i < from + 2 && n > 0; i++) if (side[i] === '-') { side[i] = g; n-- } return n }
      if (it.side === '?') {
        const left = put(2, put(0, it.c))
        if (it.c !== 4) dudas.push(`Puse el canto en ${it.c === 1 ? 'un largo' : it.c === 2 ? 'los dos largos' : 'los largos y un ancho'}; ¿es ahí?`)
        if (left > 0) dudas.push('Son más cantos que lados.')
        continue
      }
      const L = it.side === 'L' || it.side === 'frente' || (it.side === 'larga' ? l >= a : it.side === 'corta' ? l < a : false)
      if (put(L ? 0 : 2, it.c) > 0) dudas.push('Son más cantos que lados.')
      if ((it.side === 'L' || it.side === 'A' || it.side === 'frente') && l < a && it.c < 3) dudas.push(`El largo es ${show(l)}, el lado corto; revisa el canto.`)
    }
  }
  return { e: side.join(''), ...(dudas.length && { duda: [...new Set(dudas)].join(' ') }) }
}

// ── Medidas ──

type Size = { mm: number; duda?: string }
/** Pasa a mm. Si en su unidad no puede ser una pieza y en otra sí, usa esa y avisa. */
function toMm(v: number, u: Unit | undefined, base: Unit): Size | undefined {
  const x = v * F[u ?? base]
  // En centímetros, «1.80» suelto es 1.80 m: nadie corta piezas de 18 mm.
  if (!u && base === 'cm' && !Number.isInteger(v) && v >= 1 && v * 1000 <= HOJA_L) return { mm: r1(v * 1000), duda: `Tomé ${v} como metros.` }
  if (x >= 15 && x <= HOJA_L) return { mm: r1(x), ...(x < 30 && { duda: `${show(x)} mm es muy angosto.` }) }
  for (const o of ['mm', 'cm', 'm'] as const) {
    const y = v * F[o]
    if (o !== (u ?? base) && y >= 30 && y <= HOJA_L) return { mm: r1(y), duda: `Tomé ${v} como ${UNIT_NAME[o]}.` }
  }
  return x > HOJA_L && x <= 3660 ? { mm: r1(x) } : undefined
}
const qtyOk = (v: number) => Number.isInteger(v) && v >= 1 && v <= MAX_Q
type N = Extract<Tok, { t: 'n' }>
type Order = 'primero' | 'ultimo'
type Dims = { l: N; a: N; q?: number; duda?: string; orden?: Order; seguro?: boolean; /** Número de renglón que se quitó. */ no?: number }

/** Tres números sin decir cuál es la cantidad: va primero o al final. */
function three(n: N[], base: Unit, voto?: Order): Dims | undefined {
  const real = (x: N) => { const mm = x.v * F[x.u ?? base]; return (mm >= 30 && mm <= HOJA_L) || (!x.u && ((!Number.isInteger(x.v) && x.v < 3) || (base !== 'mm' && mm > HOJA_L && x.v <= HOJA_L))) }
  const isQ = (x: N) => !x.u && qtyOk(x.v)
  const last = isQ(n[2]) && real(n[0]) && real(n[1]), first = isQ(n[0]) && real(n[1]) && real(n[2])
  if (!last && !first) return undefined
  const L: Dims = { l: n[0], a: n[1], q: n[2].v, orden: 'ultimo' }, P: Dims = { l: n[1], a: n[2], q: n[0].v, orden: 'primero' }
  if (!last || !first) return { ...(last ? L : P), seguro: true }
  if (voto) return voto === 'ultimo' ? L : P
  // Muchas piezas y muy angostas es raro: si solo una lectura sale así, es la otra.
  const odd = (d: Dims) => d.q! > 20 && Math.min(d.l.v * F[d.l.u ?? base], d.a.v * F[d.a.u ?? base]) < 100
  if (odd(L) !== odd(P)) return odd(L) ? P : L
  const d = L.q! <= P.q! ? L : P
  return { ...d, duda: `Tomé ${d.q} como cuántas son; revisa.` }
}
/** Cuatro números: uno es el grueso o el número de renglón. */
function four(n: N[], base: Unit, fila: number): Dims | undefined {
  const plainN = (x: N) => x.u === undefined || x.u === 'mm', g = (x: N) => plainN(x) && [...GRUESOS, ...DELGADOS].includes(x.v)
  for (const [k, rest] of [[3, [n[0], n[1], n[2]]], [2, [n[0], n[1], n[3]]]] as const) if (g(n[k])) { const d = three([...rest], base); if (d) return { ...d, orden: undefined, duda: `Tomé ${n[k].v} como el grueso; revisa.` } }
  if (Number.isInteger(n[0].v) && n[0].v <= fila + 3) { const d = three([n[1], n[2], n[3]], base); if (d?.orden === 'ultimo') return { ...d, orden: undefined, no: n[0].v, duda: `Tomé el ${n[0].v} de adelante como número de renglón; revisa.` } }
  return undefined
}

const TRIM = new Set(['de', 'del', 'con', 'y', 'e', 'a', 'el', 'la', 'los', 'las', 'en', 'por', 'para', 'medida', 'medidas', 'mide', 'miden', 'son', 'van', 'cada', 'uno', 'x', 'luego', 'despues', 'tambien', 'ademas', 'otro', 'otra', 'otros', 'otras', 'se', 'lleva', 'nombre', 'quiero', 'necesito', 'agrega', 'pon', 'corta', 'cortar', 'cortame', 'pza', 'pzas', 'pieza', 'piezas', 'cm', 'mm'])
function nameOf(ws: { raw: string; s?: string; glued?: boolean }[]): string {
  let a = 0, b = ws.length
  const skip = (x: { raw: string; s?: string }) => (x.s ? TRIM.has(x.s) : !/[\p{L}\d]/u.test(x.raw))
  while (a < b && skip(ws[a])) a++
  while (b > a && (ws[b - 1].s ? TRIM.has(ws[b - 1].s!) : !/[\p{L}\d]/u.test(ws[b - 1].raw) && !(/[.)]/.test(ws[b - 1].raw) && ws[b - 1].glued))) b--
  const s = ws.slice(a, b).reduce((t, w, i) => t + (i && !w.glued ? ' ' : '') + w.raw, '').replace(/\s+/g, ' ').trim()
  return s ? (s[0].toUpperCase() + s.slice(1)).slice(0, 60) : ''
}
const PLURAL = /[aeiou]s$|(?:es)$/

// ── Un renglón ──

type Ctx = { base: Unit; /** La unidad la puso la app, no la persona. */ suelta: boolean; veta?: boolean; voto?: Order }
type Out = { piezas: ReadPiece[]; motivo?: string; orden?: Order; no?: number }

function finish(d: Dims, rest: { name: string; es: Extract<Tok, { t: 'e' }>[]; material?: string; lock?: boolean; dudas: (string | undefined)[] }, c: Ctx, fila: number): ReadPiece | string {
  // Una sola unidad al final vale para las dos medidas: «72 x 56 cm».
  let ul = d.l.u, ua = d.a.u
  const dudas = [d.duda, ...rest.dudas]
  if (!ul && ua) { ul = ua; if (toMm(d.l.v, ua, ua)?.duda) ul = undefined }
  else if (ul && !ua) { ua = ul; if (toMm(d.a.v, ul, ul)?.duda) { ua = undefined } dudas.push(`¿También ${d.a.raw} son ${UNIT_NAME[ul]}?`) }
  const l = toMm(d.l.v, ul, ul || !ua ? c.base : 'cm'), a = toMm(d.a.v, ua, ua || !ul ? c.base : 'cm'), q = d.q ?? 1
  const bad = !l ? d.l : !a ? d.a : undefined
  if (!l || !a) return `${bad!.raw} no puede ser la medida de una pieza.`
  if (!qtyOk(q)) return q > MAX_Q ? `${q} piezas son demasiadas.` : `«${q}» no sirve como cantidad.`
  dudas.push(l.duda, a.duda)
  const big = Math.max(l.mm, a.mm), small = Math.min(l.mm, a.mm), free = !ul && !ua && !l.duda && !a.duda
  if (big > HOJA_L || small > HOJA_A) dudas.push('No cabe en una hoja de 2.44 × 1.22 m.')
  // Sin unidad escrita y muy chica (o toda la lista chica): puede venir en otra.
  if (free && c.suelta && (c.base === 'cm' || big <= 244)) dudas.push(c.base === 'cm' ? 'Lo tomé en centímetros.' : `¿Son ${d.l.raw} × ${d.a.raw} mm o cm?`)
  else if (free && c.base === 'mm' && big <= 150) dudas.push(`¿Son ${d.l.raw} × ${d.a.raw} mm o cm?`)
  if (big >= HOJA_L - 40 && small >= HOJA_A - 20) dudas.push('Mide lo que una hoja completa.')
  const cantos = edges(rest.es, l.mm, a.mm), lock = rest.lock ?? (c.veta || undefined), material = rest.material
  dudas.push(cantos.duda)
  const duda = [...new Set(dudas.filter(Boolean))].join(' ')
  return { l: l.mm, a: a.mm, q, n: rest.name, e: cantos.e, ...(material && { material }), ...(lock !== undefined && { lock }), fiel: true, ...(duda && { duda }), fila }
}

/** Lo dicho o escrito corrido, una o varias piezas en el mismo renglón. */
function freeRow(text: string, c: Ctx, fila: number, seguido: boolean): Out {
  let enumNo: number | undefined
  const en = text.match(/^\s*(\d{1,3})\s*(?:[.)]\s*-?|-)\s+(?=\S)/) ?? text.match(/^\s*(\d{1,3})\)(?=\S)/)
  if (en) { enumNo = Number(en[1]); text = text.slice(en[0].length) }
  const said = spoken(text), ts = group(tokens(said.text))
  const bad = ts.find((t) => t.t === 'bad')
  if (bad) return { piezas: [], motivo: `No entendí «${bad.raw}».` }
  if (!ts.some((t) => t.t === 'n')) return { piezas: [], motivo: 'No trae medidas.' }

  // Cadenas unidas con «x» o «por», y las que traen largo y ancho con su nombre.
  type Chain = { a: number; b: number; n: N[] }
  const chains: Chain[] = []
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]
    if (t.t !== 'n') continue
    const n = [t]; let j = i
    for (;;) {
      let k = j + 1
      if (ts[k]?.t === 'x' && ts[k + 1]?.t === 'n') { n.push(ts[k + 1] as N); j = k + 1; continue }
      while (ts[k]?.t === 'p' && /[,;]/.test(ts[k].raw)) k++
      if (ts[k]?.t === 'w' && /^(y|por|con)$/.test((ts[k] as { s: string }).s)) k++
      const x = ts[k]
      if (n.length === 1 && x?.t === 'n' && t.lab && x.lab && t.lab !== x.lab) { n.push(x); j = k; continue }
      break
    }
    if (n.length > 1) { chains.push({ a: i, b: j, n }); i = j }
  }
  if (ts.some((t, i) => t.t === 'x' && !chains.some((h) => i > h.a && i < h.b) && !(ts[i + 1]?.t === 'n' && chains.some((h) => h.b < i)))) return { piezas: [], motivo: 'Falta una de las dos medidas.' }

  // Dónde empieza y termina lo de cada pieza.
  let choque = false
  type Seg = { from: number; to: number; chain?: Chain }
  const segs: Seg[] = []
  if (chains.length < 2) segs.push({ from: 0, to: ts.length, chain: chains[0] })
  else {
    const head = ts.slice(0, chains[0].a).some((t) => t.t === 'w' || t.t === 'n')
    let from = 0
    for (const [i, h] of chains.entries()) {
      const next = chains[i + 1]
      let to = next ? next.a : ts.length
      if (next && head) {
        for (let k = h.b + 1; k < next.a; k++) {
          const t = ts[k], n1 = ts[k + 1]
          if (t.t === 'p' || t.t === 'e' || t.t === 'k' || t.t === 'q' || t.t === 'm' || (t.t === 'w' && /^(y|e|luego|despues|tambien|ademas|mas)$/.test(t.s))) continue
          // Un número pegado a la palabra que sigue es de la próxima («…, 2 bases de»); suelto es cuántas son de esta.
          if (t.t === 'x') continue
          if (t.t === 'n') {
            if (n1?.t !== 'w' && k + 1 !== next.a) continue
            // Pegado a las medidas y sin coma: si esta ya dijo cuántas, es de la próxima; si no, depende de la palabra.
            if (k === h.b + 1 && !ts.slice(from, h.a).some((x) => x.t === 'n' || x.t === 'q')) {
              if (t.pza) continue
              choque = true
              if (n1?.t === 'w' && t.v > 1 && !PLURAL.test(n1.s)) continue
            }
          }
          to = k; break
        }
      }
      segs.push({ from, to, chain: h }); from = to
    }
  }

  const piezas: ReadPiece[] = []
  let orden: Order | undefined
  for (const s of segs) {
    const part = ts.slice(s.from, s.to), h = s.chain, dudas: (string | undefined)[] = []
    const inChain = (i: number) => !!h && i + s.from >= h.a && i + s.from <= h.b
    const qs = part.flatMap((t) => (t.t === 'q' ? [t.v] : t.t === 'n' && t.pza ? [t.v] : []))
    const loose = part.map((t, i) => ({ t, i })).filter((x): x is { t: N; i: number } => x.t.t === 'n' && !x.t.pza && !inChain(x.i))
    const named = new Set<number>()
    let d: Dims | undefined
    if (h) {
      const n = h.n.filter((x) => !x.pza)
      if (h.n.some((x) => x.pza) && n.length !== 2) return { piezas: [], motivo: 'Trae más números de los que esperaba.' }
      if (n.length === 2) d = labels(n[0], n[1])
      else if (n.length === 3) {
        if (qs.length || loose.length) { d = { l: n[0], a: n[1], duda: `No usé el ${n[2].raw}; revisa.` }; if (GRUESOS.concat(DELGADOS).includes(n[2].v)) d.duda = `Tomé ${n[2].raw} como el grueso.` }
        else {
          d = three(n, c.base)
          if (d && !d.duda && d.q! > (n.some((x) => x.u) ? 10 : 50)) d.duda = `¿${d.q} son piezas, o es otra medida?`
          if (d?.orden === 'ultimo' && GRUESOS.includes(d.q!)) d.duda = `¿${d.q} son piezas o el grueso?`; if (d) { orden = d.orden; d.orden = undefined }
        }
      } else if (n.length === 4) d = four(n, c.base, fila)
      if (!d) return { piezas: [], motivo: 'No supe cuál es el largo, el ancho y la cantidad.' }
      if (n.some((x) => x.lab) && n.length > 2) d.duda = 'Trae tres medidas; revisa cuáles son.'
    } else {
      // Números sueltos: «720 560 2 lateral».
      const run = loose.map((x) => x.t), apartNums = loose.some((x, k) => k > 0 && part.slice(loose[k - 1].i + 1, x.i).some((t) => t.t === 'w' || t.t === 'm'))
      let use = loose
      if (loose.length === 4 && part.slice(0, loose[0].i).some((t) => t.t === 'w')) { use = loose.slice(1); named.add(loose[0].i); dudas.push(`Tomé el ${loose[0].t.raw} como parte del nombre.`) }
      const n = use.map((x) => x.t)
      if (run.length === 1) return { piezas: [], motivo: 'Falta una de las dos medidas.' }
      if (n.length === 2) d = labels(n[0], n[1])
      else if (n.length === 3 && !qs.length) { d = three(n, c.base, c.voto); if (d?.seguro && !apartNums) orden = d.orden }
      else if (n.length === 4 && !qs.length) d = four(n, c.base, fila)
      if (!d) return { piezas: [], motivo: 'No supe cuál es el largo, el ancho y la cantidad.' }
      if (apartNums && n.length === 2) d.duda = 'Las medidas venían separadas; revisa.'
      if (apartNums && n.length > 2) d.duda = d.duda ?? 'Los números venían separados; revisa.'
      loose.length = 0
    }
    // Cuántas son.
    let known = qs[0] ?? d.q
    if (qs.length > 1 && new Set(qs).size > 1) choque = true
    if (qs.length > 1 && new Set(qs).size > 1) dudas.push(`Dice ${qs.join(' y ')} piezas; tomé ${qs[0]}.`)
    if (loose.length) {
      const first = h!.a - s.from
      const cand = loose.map((x) => {
        const prev = part[x.i - 1], next = part[x.i + 1], before = x.i < first
        const noun = next?.t === 'w' && !/^(y|e)$/.test(next.s), start = part.slice(0, x.i).every((t) => t.t === 'p' || (t.t === 'w' && TRIM.has(t.s)))
        // Antes de las medidas y pegado a ellas: «1 200 x 560» puede ser 1200, y «1 20 x 60», 1.20 m.
        const joined = before && x.i === first - 1 && start && x.t.v <= 2 && h!.n[0].v >= 10 && Number(`${x.t.v}${String(Math.trunc(h!.n[0].v)).padEnd(3, '0')}`) <= HOJA_L && !h!.n[0].u
        return { ...x, q: !x.t.u && qtyOk(x.t.v), sure: before ? (noun && (start || next?.t === 'w' && next.s === 'de')) || (start && !joined) : !(prev?.t === 'w' && !TRIM.has(prev.s)), joined }
      })
      const good = cand.filter((x) => x.q && x.sure), pick = known === undefined ? good[0] ?? cand.find((x) => x.q) : undefined
      if (pick) { known = pick.t.v; if (!pick.sure) dudas.push(pick.joined ? `¿Es ${pick.t.v} pieza de ${h!.n[0].raw}, o mide ${pick.t.v} ${h!.n[0].raw}?` : `Tomé ${pick.t.v} como cuántas son; revisa.`) }
      for (const x of cand) if (x !== pick) {
        const mm = x.t.u === 'mm' && x.t.v >= 2 && x.t.v <= 40, word = part[x.i - 1]?.t === 'w' && x.i < first
        if (word && !x.t.u) named.add(x.i)
        if (x.q && x.sure && !mm) choque = true
        dudas.push(mm ? `Tomé ${x.t.raw} mm como el grueso.` : word ? `Tomé el ${x.t.raw} como parte del nombre.` : `No usé el ${x.t.raw}; revisa.`)
      }
      if (known === undefined && !loose.every((x) => x.t.u === 'mm' && x.t.v >= 2 && x.t.v <= 40)) return { piezas: [], motivo: `«${loose[0].t.raw}» no sirve como cantidad.` }
    }
    // «…x 560,2»: la coma puede separar la cantidad.
    const tail = d.a
    if (known === undefined && tail.dec && !tail.u && /^\d+,\d$/.test(tail.raw)) dudas.push(`¿Es ${tail.raw.replace(',', '.')}, o ${tail.raw.replace(',', ' y son ')}?`)
    const words = part.flatMap((t, i) => (t.t === 'w' ? [{ raw: t.raw, s: t.s, glued: t.glued }] : named.has(i) ? [{ raw: t.raw }] : t.t === 'p' && /[./()]/.test(t.raw) && part[i - 1]?.t === 'w' ? [{ raw: t.raw, glued: t.glued }] : []))
    const name = nameOf(words)
    if (known === undefined && !name && segs.length > 1 && piezas.length) dudas.push('No dice cuál es ni cuántas son; puse 1.')
    if (known === undefined) {
      if (enumNo !== undefined && !seguido && enumNo > 1) { known = qtyOk(enumNo) ? enumNo : 1; dudas.push(`¿Son ${enumNo} piezas, o es el número del renglón?`) }
      else if (PLURAL.test(plain(name).split(' ')[0]) || /izq\S* y der/i.test(name)) dudas.push('No dice cuántas son; puse 1.')
    }
    if (said.dudoso) dudas.push(`Entendí ${d.l.raw} × ${d.a.raw}; revisa.`)
    if (/^(hoja|tablero|placa|total|telefono|tel|fecha)\b/i.test(plain(name))) dudas.push('¿Sí es una pieza?')
    const mat = part.find((t) => t.t === 'm'), lock = part.find((t) => t.t === 'k')
    const got = finish({ ...d, q: known }, { name, es: part.filter((t): t is Extract<Tok, { t: 'e' }> => t.t === 'e'), material: mat?.t === 'm' ? mat.s : undefined, lock: lock?.t === 'k' ? lock.lock : undefined, dudas }, c, fila)
    if (typeof got === 'string') return { piezas: [], motivo: got }
    piezas.push(got)
  }
  // Con varias piezas en un renglón y una cantidad de más, puede haberse corrido a la vecina.
  if (choque && piezas.length > 1) for (const p of piezas) p.duda = [p.duda, 'No quedó claro qué cantidad es de cuál.'].filter(Boolean).join(' ')
  return { piezas, orden }
}
/** Dos medidas; si dicen cuál es el largo y cuál el ancho, manda eso. */
function labels(x: N, y: N): Dims {
  const rank = (n: N) => (n.lab ? { largo: 0, alto: 1, ancho: 2, fondo: 3 }[n.lab] : undefined), a = rank(x), b = rank(y)
  if (a === undefined && b === undefined) return { l: x, a: y }
  if (a !== undefined && b !== undefined) return a <= b ? { l: x, a: y } : { l: y, a: x }
  const swap = (a !== undefined && a >= 2) || (b !== undefined && b < 2)
  return { l: swap ? y : x, a: swap ? x : y, duda: 'Solo una medida dice cuál es; revisa.' }
}

// ── Tablas ──

type Col = 'l' | 'a' | 'alto' | 'fondo' | 'q' | 'n' | 'm' | 'nada' | 'giro' | 'L1' | 'L2' | 'A1' | 'A2' | 'nL' | 'nA' | 'canto'
type Head = { cols: Col[]; sep: string; unit?: Unit; l: number; a: number }
function colOf(s: string): Col | undefined {
  const x = plain(s).replace(/\([^)]*\)|["'.:#°]/g, ' ').replace(/\b(mm|cms?|mts?|pulgadas?|in)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (/^(canto ?)?(l1|c1|largo 1|largo1|canto 1)$/.test(x)) return 'L1'
  if (/^(canto ?)?(l2|c2|largo 2|largo2|canto 2)$/.test(x)) return 'L2'
  if (/^(canto ?)?(a1|w1|ancho 1|ancho1|canto 3)$/.test(x)) return 'A1'
  if (/^(canto ?)?(a2|w2|ancho 2|ancho2|canto 4)$/.test(x)) return 'A2'
  if (/^cantos? (de |del |en )?(el |los )?largos?$/.test(x)) return 'nL'
  if (/^cantos? (de |del |en )?(el |los )?anchos?$/.test(x)) return 'nA'
  if (/^(cantos?|cubrecantos?|enchape|edges?)$/.test(x)) return 'canto'
  if (/^(largo|longitud|length|long|l)$/.test(x)) return 'l'
  if (/^(ancho|width|a|w|an)$/.test(x)) return 'a'
  if (/^(alto|altura|height|h)$/.test(x)) return 'alto'
  if (/^(fondo|profundidad|prof)$/.test(x)) return 'fondo'
  if (/^(cantidad|cant|cants|ctd|cdad|qty|quantity|pzas?|pzs?|piezas|no de piezas|num de piezas|q|c)$/.test(x)) return 'q'
  if (/^(nombre|pieza|parte|descripcion|desc|name|part|concepto|etiqueta|detalle|elemento)$/.test(x)) return 'n'
  if (/^(material|tablero|color|melamina)$/.test(x)) return 'm'
  if (/^(veta|girar|giro|gira|rotar)$/.test(x)) return 'giro'
  if (/^(n|no|num|numero|id|codigo|cod|item|espesor|grosor|grueso|nota|notas|observaciones|mueble|modulo|)$/.test(x)) return 'nada'
  return undefined
}
const SEPS = ['\t', ';', '|'] as const
/** Parte un renglón de tabla, respetando las comillas de Excel. */
function split(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"' && (q || !cur.trim())) { if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q; continue }
    if (ch === sep && !q) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (q) return line.split(sep).map((x) => x.trim())
  out.push(cur.trim())
  if (sep === '|') { if (!out[0]) out.shift(); if (!out[out.length - 1]) out.pop() }
  return out
}
function header(line: string): Head | undefined {
  const sep = SEPS.find((s) => line.includes(s)) ?? (line.includes(',') ? ',' : ' ')
  const raw = sep === ' ' ? line.trim().split(/\s{2,}/).flatMap((x, _i, all) => (all.length > 1 ? [x] : x.split(' '))) : split(line, sep)
  const got = raw.map(colOf), known = got.filter((c) => c && c !== 'nada')
  if (known.length < 2 || !got.some((c) => c === 'l' || c === 'a' || c === 'alto' || c === 'fondo' || c === 'q') || got.filter((c) => !c).length > got.length / 3) return undefined
  const at = (c: Col) => got.indexOf(c), dims = (['l', 'alto', 'a', 'fondo'] as const).filter((c) => at(c) >= 0)
  if (dims.length < 2) return undefined
  const u = plain(line).match(/\b(mm|milimetros|cms?|centimetros|metros|pulgadas)\b/)
  return { cols: got.map((c) => c ?? 'nada'), sep, l: at(dims[0]), a: at(dims[1]), ...(u && { unit: unitOf(u[1]) }) }
}
/** El valor de una columna de canto. */
function edgeCell(s: string): 'D' | 'G' | '-' | undefined {
  const x = plain(s).replace(/\s*mm$/, '').trim()
  if (/^(|-|0|no|n|sin|ninguno)$/.test(x)) return '-'
  if (/^(1|x|si|s|d|delgado|0?[.,][3-9]|0[.,]45|✓)$/.test(x)) return 'D'
  if (/^(g|grueso|2|2[.,]0)$/.test(x)) return 'G'
  return undefined
}

function headRow(line: string, h: Head, c: Ctx, fila: number): Out {
  const cells = h.sep === ' ' ? line.trim().split(/\s+/) : split(line, h.sep)
  while (cells.length > h.cols.length && !cells[cells.length - 1]) cells.pop()
  const extra = cells.slice(h.cols.length)
  if (extra.length) {
    if (extra.some((x) => /\d/.test(x)) || h.cols[h.cols.length - 1] !== 'n') return { piezas: [], motivo: h.sep === ',' ? 'Trae más datos que columnas. Si usas coma decimal, separa con punto y coma.' : 'Trae más datos que columnas.' }
    cells.splice(h.cols.length - 1, extra.length + 1, cells.slice(h.cols.length - 1).join(h.sep === ' ' ? ' ' : `${h.sep} `))
  }
  const cell = (i: number) => cells[i] ?? '', get = (k: Col) => { const i = h.cols.indexOf(k); return i < 0 ? '' : cell(i) }
  const num = (s: string): N | undefined => { const t = tokens(s); return t.length === 1 && t[0].t === 'n' ? t[0] : undefined }
  const l = num(cell(h.l)), a = num(cell(h.a)), dudas: (string | undefined)[] = []
  if (!l || !a) return { piezas: [], motivo: !cell(h.l) || !cell(h.a) ? 'Falta una de las dos medidas.' : `No entendí «${!l ? cell(h.l) : cell(h.a)}».` }
  let q = 1
  if (h.cols.includes('q')) { const x = num(get('q')); if (x && !x.u) q = x.v; else if (get('q')) return { piezas: [], motivo: `«${get('q')}» no sirve como cantidad.` }; else dudas.push('No dice cuántas son; puse 1.') }
  const es: Extract<Tok, { t: 'e' }>[] = [], code = (['L1', 'L2', 'A1', 'A2'] as const).map((k) => {
    const i = h.cols.indexOf(k)
    const v = i < 0 ? '-' : edgeCell(cell(i))
    if (!v) dudas.push(`No entendí el canto «${cell(i)}».`)
    return v ?? '-'
  }).join('')
  if (code !== '----') es.push({ t: 'e', raw: '', items: [], code })
  for (const [k, side] of [['nL', 'L'], ['nA', 'A']] as const) {
    const s = plain(get(k)).trim()
    if (!s || /^(0|-|no)$/.test(s)) continue
    if (/^[12]$/.test(s)) es.push({ t: 'e', raw: '', items: [{ side, c: Number(s) }] })
    else if (/^(x|si|d|g)$/.test(s)) es.push({ t: 'e', raw: '', items: [{ side, c: 1, g: s === 'g' ? 'G' : 'D' }] })
    else dudas.push(`No entendí el canto «${get(k)}».`)
  }
  const canto = get('canto')
  if (canto) {
    const got = cantoCell(canto)
    if (got) es.push(...got)
    else if (!/^(0|-|no|sin)$/i.test(canto)) dudas.push(`No entendí el canto «${canto}».`)
  }
  const giro = plain(get('giro')), gi = h.cols.indexOf('giro')
  const lock = giro ? (/vet/.test(plain(gi >= 0 ? 'veta' : '')) && /^(si|x|1|con|vertical|largo)/.test(giro) ? true : /^(no|0|sin|libre)/.test(giro) ? false : undefined) : undefined
  // Con más de dos columnas de medida (largo, ancho y alto) no es seguro cuáles son.
  if (h.cols.filter((x) => ['l', 'a', 'alto', 'fondo'].includes(x)).length > 2) dudas.push('Trae tres medidas; revisa cuáles son.')
  if (giro && lock === undefined) dudas.push(`No entendí la veta «${get('giro')}».`)
  const got = finish({ l, a, q }, { name: get('n'), es, material: get('m') || undefined, lock, dudas }, { ...c, ...(h.unit && { base: h.unit, suelta: false }) }, fila)
  return typeof got === 'string' ? { piezas: [], motivo: got } : { piezas: [got] }
}
/** «2L 1A», «D-D-», «4 lados», «un largo»: una columna de canto o lo que sigue de esa palabra. */
function cantoCell(s: string): Extract<Tok, { t: 'e' }>[] | undefined {
  const ts = group(tokens(spoken(`canto ${s}`).text)), es = ts.filter((t): t is Extract<Tok, { t: 'e' }> => t.t === 'e')
  return es.some((x) => x.code || x.items.length) && ts.every((t) => t.t === 'e' || t.t === 'p') ? es.filter((x) => x.code || x.items.length || !x.duda) : undefined
}

/** Tabla sin encabezado. `undefined` = no es tabla. */
function tableRow(line: string, c: Ctx, fila: number): Out | undefined {
  let sep: string | undefined = SEPS.find((s) => line.includes(s)), cells: string[]
  let comas = false
  const isNum = (s: string) => { const t = tokens(s); return t.length === 1 && t[0].t === 'n' ? t[0] : undefined }
  if (sep) cells = split(line, sep)
  else if (line.includes(',')) {
    sep = ','
    // Coma con espacio separa; coma pegada puede ser decimal.
    cells = split(line.replace(/,\s+/g, '\uE001').replace(/,/g, '\uE002').replace(/\uE001/g, ','), ',').map((x) => x.replace(/\uE002/g, ','))
    if (cells.length < 2 || cells.some((x) => /^\d[\d,.]*$/.test(x) && number(x) === undefined) || cells.filter(isNum).length < 2) { cells = split(line, ','); comas = !/,\s/.test(line) }
  } else return undefined
  while (cells.length && !cells[cells.length - 1]) cells.pop()
  const nums: N[] = [], words: string[] = [], es: Extract<Tok, { t: 'e' }>[] = [], codes: string[] = [], dudas: (string | undefined)[] = []
  let q: number | undefined, material: string | undefined, lock: boolean | undefined
  for (const s of cells) {
    const n = isNum(s)
    if (n) { if (n.pza) q = n.v; else nums.push(n); continue }
    if (nums.length >= 2 && /^([DGX]|-|)$/i.test(s)) { codes.push(s ? s.toUpperCase().replace('X', 'D') : '-'); continue }
    if (!s) continue
    const ts = group(tokens(spoken(s).text)), attr = ts.filter((t) => t.t === 'e' || t.t === 'm' || t.t === 'k' || t.t === 'q')
    if (!attr.length) { words.push(s); continue }
    for (const t of attr) { if (t.t === 'e') es.push(t); else if (t.t === 'm') material = t.s; else if (t.t === 'k') lock = t.lock; else if (t.t === 'q') q = t.v }
    const left = ts.filter((t) => t.t !== 'e' && t.t !== 'm' && t.t !== 'k' && t.t !== 'q')
    if (left.some((t) => t.t === 'n' || t.t === 'bad')) dudas.push(`Revisa «${s}».`)
    const nm = nameOf(left.filter((t) => t.t === 'w' || t.t === 'n').map((t) => ({ raw: t.raw, s: t.t === 'w' ? t.s : undefined })))
    if (nm) words.push(nm)
  }
  if (nums.length < 2) return undefined
  if (words.some((w) => /\d\s*[x×*]\s*\d/i.test(w))) return undefined
  const bad = words.find((w) => /^[-$]?\d/.test(w))
  if (bad) return { piezas: [], motivo: `No entendí «${bad}».` }
  const lost = nums.find((n) => n.v === 0)
  if (lost) return { piezas: [], motivo: 'Trae un cero en las medidas o en la cantidad.' }
  let d: Dims | undefined
  if (nums.length === 2) d = { l: nums[0], a: nums[1] }
  else if (nums.length === 3 && q === undefined) d = three(nums, c.base, c.voto)
  else if (nums.length === 3) d = GRUESOS.concat(DELGADOS).includes(nums[2].v) ? { l: nums[0], a: nums[1], duda: `Tomé ${nums[2].raw} como el grueso.` } : undefined
  else if (nums.length === 4 && q === undefined && !comas) d = four(nums, c.base, fila)
  if (!d) return { piezas: [], motivo: comas && nums.length > 2 ? 'No se sabe si la coma separa o es decimal. Separa con punto y coma.' : 'No supe cuál es el largo, el ancho y la cantidad.' }
  if (comas && nums.length === 3 && !c.voto) {
    const [x, y] = [nums[0].raw, nums[1].raw]
    if (/^[1-9]$/.test(x) && /^\d{3}$/.test(y) && Number(x + y) <= HOJA_L) d.duda = `¿Son ${x} de ${y}, o mide ${x},${y}?`
    else if (/^[12]$/.test(x) && /^\d{2}$/.test(y)) d.duda = `¿Son ${x} de ${y}, o mide ${x}.${y} m?`
  }
  if (d.q === undefined && q === undefined && PLURAL.test(plain(words[0] ?? '').split(' ')[0])) dudas.push('No dice cuántas son; puse 1.')
  // Columnas sueltas de canto: largo 1, largo 2, ancho 1, ancho 2.
  while (codes.length > 4 && codes[codes.length - 1] === '-') codes.pop()
  if (codes.some((x) => x !== '-')) { es.push({ t: 'e', raw: '', items: [], code: codes.slice(0, 4).join('').padEnd(4, '-') }); if (codes.length !== 4) dudas.push('Tomé los cantos en orden: largo, largo, ancho, ancho.') }
  const got = finish({ ...d, q: q ?? d.q }, { name: words.join(' ').slice(0, 60), es, material, lock, dudas }, c, fila)
  return typeof got === 'string' ? { piezas: [], motivo: got } : { piezas: [got], no: d.no, ...(d.seguro && { orden: d.orden }) }
}

// ── Toda la lista ──

/** Renglón que solo dice en qué unidad van los de abajo. */
const unitLine = (s: string): Unit | undefined => { const m = plain(s).match(/^(?:todo |todas |las |medidas |vienen |van |estan |son |en |:|\s)*(mm|milimetros|cms?|centimetros|metros|pulgadas)[\s.:]*$/); return m ? unitOf(m[1]) : undefined }
/** Títulos de columnas que no dicen largo y ancho aparte: «Pieza, Medidas, Cantidad». */
const soloTitulos = (s: string) => { const c = s.split(/[\t;|,]|\s{2,}/).filter((x) => x.trim()); return c.length > 1 && c.every((x) => colOf(x) || /^\s*(medidas?|dimensiones|tamano)\s*$/.test(plain(x))) }

// ── Títulos: renglones sin medidas que dicen de qué son las piezas de abajo ──

/** `material`: el tablero de las piezas de abajo. `hasta`: vale solo hasta el siguiente título (los fondos). `nombre`: cómo se llaman las de abajo. `duda`: nombra las piezas, pero trae un color que no está en la lista. */
type Titulo = { material?: string; hasta?: true; nombre?: string; duda?: true; /** Es de fondos: lo de abajo que diga ser otra parte (una puerta) no lo es. */ fondo?: true; /** «Fondos», en plural: cada renglón puede decir de qué mueble es el suyo. */ varios?: true; /** Cuántas dice que son: «Puertas x2». */ cuantas?: number }
/** Con qué palabra empieza el título de unas piezas: «Puertas», «Cajones de abajo». */
const DE_PIEZA = /^(lateral|costado|puerta|frente|contrafrente|cajon|entrepano|repisa|base|tapa|techo|piso|division|vertical|zoclo|zocalo|trasera|amarre|refuerzo|travesano|cubierta|liston|faldon|larguero|maletero|estante|anaquel|separador)(e?s)?$/
const DE_FONDO = /^(fondo|respaldo|fdo|fondito|espalda)s?$/, ATRAS = /^(fond(o|ito)s?|fdos?|respald(o|ito)s?|espald(a|illa)s?|espaldar(es)?|traser[oa]?s?|posterior(es)?|atras)$/, UNEN = /^(de|del|en|con|para|el|la|los|las|y)$/
/** Palabras de material que solo se toman así en un título: en un renglón con medidas pueden ser parte del nombre. */
const TABLERO = /^(melamina|mdf|triplay|aglomerado|fibracel|macocel|osb|formaica|madera|macopan)$/
/** «Puertas corredizas» → «Puerta corrediza»; «Cajones» → «Cajón». */
function enUno(ws: string[]): string {
  const corte = ws.findIndex((w) => UNEN.test(plain(w))), uno = (w: string) => (/ones$/i.test(w) ? w.slice(0, -4) + 'ón' : /(al|el|or)es$/i.test(w) ? w.slice(0, -2) : w.replace(/([aeiouáéíóú])s$/i, '$1'))
  const s = ws.map((w, i) => (corte < 0 || i < corte ? uno(w.toLowerCase()) : w.toLowerCase())).join(' ')
  return (s[0].toUpperCase() + s.slice(1)).slice(0, 60)
}
const sinMelamina = (s: string) => plain(s).replace(/[()]/g, ' ').trim().replace(/^melamina\s+/, '').replace(/\s+/g, ' ').trim()
/** Lee un renglón como título. `undefined`: no lo es, o no se entiende. `lista`: cómo se llaman los materiales que ya hay. */
function tituloDe(linea: string, lista: string[]): Titulo | undefined {
  const limpia = (t: string) => t.replace(/^[\s*•#·–-]+|[\s*:;.,|–-]+$/g, '').replace(/\s+/g, ' ')
  let s = limpia(linea)
  if (!s) return undefined
  const deFondo = (nombre: string) => DE_FONDO.test(plain(nombre).split(' ')[0])
  const igual = lista.find((n) => plain(n).trim() === plain(s))
  if (igual) return { material: igual, ...(deFondo(igual) && { hasta: true, fondo: true, nombre: enUno([igual.split(' ')[0]]) }) }
  // «1. Puertas», «2) Puertas»: el número es del renglón. «MDF18» es «MDF 18».
  s = limpia(s.replace(/^\d{1,2}\s*(?:[.)]\s*-?|-\s)\s*(?=\p{L})/u, '')).replace(/(?<!\p{L})(melamina|mdf|triplay|aglomerado|osb|madera|macopan)(?=\d)/giu, '$1 ')
  if ((s.match(/\d+(?:[.,]\d+)?/g) ?? []).length > 2) return undefined
  // Cuántas son: «Puertas x2», «Frentes (4)», «2 puertas», «Puertas - 2 pzas». «Melamina (15)» es el grueso.
  const tablero = s.split(/[^\p{L}]+/u).some((w) => TABLERO.test(plain(w)))
  const c = s.match(/\(\s*x?\s?(\d{1,3})\s*\)/i) ?? s.match(/\(?(?<![\p{L}\d])x\s?(\d{1,2})(?![\p{L}\d.,]|\s*(?:mm|cms?|m)(?!\p{L}))\)?/iu) ?? s.match(/\(?(?<![\d.,])(\d{1,3})\s*(?:pzas?|pzs?|piezas?|uds?|unidad(?:es)?)(?!\p{L})\.?\)?/iu)
    ?? (DE_PIEZA.test(plain(s.match(/^\d{1,3}\s?x?\s+(\p{L}+)/iu)?.[1] ?? '')) || DE_FONDO.test(plain(s.match(/^\d{1,3}\s?x?\s+(\p{L}+)/iu)?.[1] ?? '')) ? s.match(/^(\d{1,3})\s?x?\s+/i) : null)
  const n = c ? Number(c[1]) : 0, cuenta = !!c && qtyOk(n) && !(tablero && /^\(\s*\d/.test(c[0]) && !/p|u/i.test(c[0]) && [...GRUESOS, ...DELGADOS].includes(n))
  const t = tituloSolo(cuenta ? limpia(s.replace(c![0], ' ')) : s, lista)
  return t && { ...t, ...(cuenta && { cuantas: n }), ...(t.hasta && t.nombre && deFondo(t.nombre) && { fondo: true as const, ...(palabras(s).some((w) => DE_FONDO.test(w) && w.endsWith('s')) && { varios: true as const }) }) }
}
function tituloSolo(s: string, lista: string[]): Titulo | undefined {
  if (!s) return undefined
  // El grueso: «MDF 18», «Melamina de 15 mm blanca». Con más números ya no es un título.
  const nums = s.match(/\d+(?:[.,]\d+)?/g) ?? [], g = s.match(/(?:^|[\s(])(?:de\s+)?(\d+(?:[.,]\d+)?)(?:\s*(mm|mil[ií]metros))?(?=[\s)]|$)/i), mm = g ? Number(g[1].replace(',', '.')) : 0
  const esp = g && nums.length === 1 && mm >= (g[2] ? 2 : 2.5) && mm <= 40 ? `${g[1]} mm` : ''
  const sin = esp ? s.replace(g![0], ' ').replace(/\(\s*\)|^\s*\)|\)\s*$/g, ' ').replace(/\s+/g, ' ').trim() : s, con = (t: string) => (esp ? `${t} ${esp}` : t)
  const suyo = nums.length && !esp ? undefined : lista.find((n) => sinMelamina(n) === sinMelamina(sin))
  if (suyo) return { material: con(suyo).replace(/( \d+(?:[.,]\d+)? mm) \d.*$/, '$1'), ...(DE_FONDO.test(plain(suyo).split(' ')[0]) && { hasta: true, nombre: enUno([suyo.split(' ')[0]]) }) }
  if ((nums.length && !esp) || /[^\p{L}\s()]/u.test(sin)) return undefined
  let ws = sin.replace(/[()]/g, ' ').split(/\s+/).filter(Boolean)
  while (ws.length && UNEN.test(plain(ws[0]))) ws = ws.slice(1)
  // «Puertas dos», «repisa de uno veinte»: trae cuántas son o una medida, no es un título.
  if (!ws.length || ws.length > 6 || ws.some((w) => plain(w) in WORDS || UNIT_RE.test(w))) return undefined
  const ps = ws.map(plain), at = ps.findIndex((w) => TABLERO.test(w)), recorta = (l: string[]) => { let a = 0, b = l.length; while (a < b && UNEN.test(plain(l[a]))) a++; while (b > a && UNEN.test(plain(l[b - 1]))) b--; return l.slice(a, b) }
  const dilo = (l: string[]) => { const t = recorta(l).join(' '), k = plain(t); return con(/^(mdf|osb)\b/.test(k) ? t.slice(0, 3).toUpperCase() + t.slice(3) : t[0].toUpperCase() + t.slice(1)) }
  if (DE_FONDO.test(ps[0])) {
    // «Fdo», «Fondito» y «Espalda» van en el mismo material que «Fondo».
    if (/^(fdo|fondito)/.test(ps[0])) { ws = [/s$/.test(ps[0]) ? 'Fondos' : 'Fondo', ...ws.slice(1)]; ps[0] = plain(ws[0]) }
    const nombre = enUno([ws[0]]), resto = recorta(ws.slice(1)), kr = resto.map(plain), suyo = /^espalda/.test(ps[0]) ? 'Fondo' : ws[0]
    if (!resto.length) return { material: con(suyo), hasta: true, nombre }
    if (at > 0) return { material: dilo(ws.slice(at)), hasta: true, nombre: at > 1 && recorta(ws.slice(1, at)).length ? enUno(recorta(ws.slice(0, at))) : nombre }
    if (kr.every((w) => COLOR.has(w))) return { material: con([suyo, ...ws.slice(1)].join(' ')), hasta: true, nombre }
    // El fondo de un cajón o de un mueble es del delgado; el respaldo de una cama, no.
    return /^fondo/.test(ps[0]) ? { material: con(ws[0]), hasta: true, nombre: enUno(ws) } : esp ? undefined : { nombre: enUno(ws) }
  }
  const pieza = ps.findIndex((w) => DE_PIEZA.test(w))
  if (at === 0) {
    // «MDF fondos»: es de fondos, y vale hasta el siguiente título.
    const fo = ps.findIndex((w) => DE_FONDO.test(w))
    if (fo > 0 && pieza < 0 && !ps.includes('para')) return { material: dilo(ws.slice(0, fo)), hasta: true, nombre: enUno(ws.slice(fo)) }
    if (pieza > 0) return { material: dilo(ws.slice(0, pieza)), hasta: true, nombre: enUno(recorta(ws.slice(pieza))) }
    // Pocas palabras y ninguna de plática: «Melamina nogal tzalam», no «melamina que me dejó el cliente».
    return ws.length <= 4 && !ps.slice(1).some((w) => /^(que|para|con|sin|y|no|me|mi|su|es|va|van|la|el|los|las|falta|faltan)$/.test(w)) ? { material: dilo(ws) } : undefined
  }
  if (pieza !== 0) return undefined
  if (at > 0) return { material: dilo(ws.slice(at)), hasta: true, nombre: enUno(recorta(ws.slice(0, at))) }
  if (esp) return undefined
  return { nombre: enUno(ws), ...(ps.slice(1).some((w) => COLOR.has(w)) && { duda: true }) }
}

/** Palabras que solo dicen cómo o dónde es una pieza, no cuál es: tamaño, lugar, orden y acabado; o nada más que es una pieza. */
const TAL_CUAL = new RegExp(`^(${[
  '(chic|pequen|grand|median|larg|cort|anch|angost|delgad|grues|alt|baj)(o|a|e|it[oa])?s?',
  'izquierd[oa]s?|izq|derech[oa]s?|der|arriba|abajo|encima|centr(o|al|ales)|en|medi[oa]s?|enmedio|(super|infer|inter|exter)ior(es)?|sup|inf|int|ext',
  '(primer|segund|tercer|cuart|ultim|unic)[oa]?s?|no|num|numero|igual(es)?|doble|sencill[oa]s?|complet[oa]s?|enter[oa]s?|extra|opcional(es)?',
  'lis[oa]s?|ranura|ranurad[oa]s?|redond[oa]s?|cuadrad[oa]s?|rect[oa]s?|curv[oa]s?|sin|cantos?',
  'pza?s?|piezas?|partes?|hojas?|tableros?|laminas?|recortes?|cortes?|tramos?', '[a-z]|[ivx]+',
].join('|')})$`)
const palabras = (s: string) => plain(s).split(/[^a-z\d]+/).filter(Boolean)
const enTitulo = (w: string, titulo = '') => { const uno = (x: string) => x.replace(/(e?s)$/, ''); return palabras(titulo).some((x) => uno(x) === uno(w)) }
/** Nombres de piezas que van en el tablero, aunque después digan «trasero» o «para el fondo». */
const DE_TABLERO = /^((lateral|costado|puerta|frente|contrafrente|contrapuerta|entrepano|repisa|base|tapa|techo|piso|division|divisor|divisorio|vertical|zoclo|zocalo|amarre|refuerzo|travesano|cubierta|liston|faldon|larguero|maletero|estante|anaquel|separador|lado|tira|marco|costilla|solera|bastidor|charola|parche|cenefa|copete)(e?s)?|(puert|repis|lad|tir)it[oa]s?|(lat|pta)s?|laterale?s?)$/
/** Un mueble, un cajón o un lugar de la casa: bajo «Fondos» dice de quién es el fondo. */
const LUGAR = /^(mueble|modulo|gabinete|buro|comoda|closet|cocina|alacena|ropero|librero|cajonera|escritorio|cama|despensa|vanity|tocador|zapatera|credenza|torre|cajon|gaveta|bano|sala|tele|television|tv|horno|microondas|tarja|estufa|campana|refri|refrigerador|lavabo|lavadora|recamara|cuarto|comedor|estudio|oficina|pasillo|entrada|vestidor|isla|esquinero|consola|bufet|bufetera|vitrina|trinchador|archivero|mostrador|locker|columna|nicho|mesa|bar)(e?s)?$/
/** «Tapa trasera», «panel del fondo»: una cara que, si dice ser de atrás, es el fondo. */
const CARA = /^(tapa|panel|placa|lamina|chapa|cara|tabla|forro)(e?s)?$/
const ES_CAJON = /^(cajon(es|cito|citos)?|gavetas?)$/, FONDO_SI = /^(fond(o|ito)s?|fdos?)$/, TRASERA = /^(respald(o|ito)s?|espald(a|illa)s?|espaldar(es)?|traser[oa]?s?)$/
/**
 * Qué dice ser una pieza que va bajo un título de fondo. Manda la primera palabra que dice qué es: «amarre trasero» es un amarre.
 * `fondo` y `trasera`: dice ser el fondo. `describe`: no trae nombre, repite el título («cajón grande» en «Fondos de cajón») o solo
 * se describe («chico», «A», «nogal»). `lugar`: solo dice un mueble o un lugar; `suyo`: con «del» o «para», de quién es.
 * `otra`: es otra parte y va en el tablero. `nose`: un nombre que no se conoce; va en el tablero, pero con duda.
 */
function queEs(nombre: string, titulo = '', lista: string[] = [], renglon = ''): 'fondo' | 'trasera' | 'describe' | 'lugar' | 'suyo' | 'otra' | 'nose' {
  const ws = palabras(nombre), hay = (re: RegExp) => ws.some((w) => re.test(w)), delTitulo = palabras(titulo)
  const que = ws.find((w) => ATRAS.test(w) || DE_TABLERO.test(w) || (!/\d/.test(w) && !UNEN.test(w) && !TAL_CUAL.test(w) && !COLOR.has(w) && !TABLERO.test(w) && !lista.some((n) => palabras(n).includes(w))))
  if (!que) return 'describe'
  // La trasera de un cajón va de tablero; su fondo, no.
  const cajon = hay(ES_CAJON), deCajon = cajon || delTitulo.some((w) => ES_CAJON.test(w)), atras = (): 'fondo' | 'trasera' | 'otra' => (hay(FONDO_SI) || !hay(TRASERA) ? 'fondo' : deCajon ? 'otra' : 'trasera')
  const base = /^(base|piso)s?$/
  // «1 del closet 900x700», «900x700 para María».
  const de = plain(renglon).match(/(?:^|[^a-z\s]|(?:\d|\b(?:mm|cms?|m|pzas?|pzs?|piezas?))\s)\s*(?:del|de la|de las|de los|para el|para la|para)\s+([a-z\d]+(?:\s+[a-z\d]+)?)/)?.[1].split(' ').includes(que)
  if (LUGAR.test(que)) {
    if (ws.some((w) => w !== que && DE_TABLERO.test(w) && !(cajon && base.test(w)))) return 'otra'
    if (hay(FONDO_SI) || hay(TRASERA)) return atras()
    if (cajon && hay(base)) return 'fondo'
    return enTitulo(que, titulo) ? 'describe' : de ? 'suyo' : 'lugar'
  }
  if (FONDO_SI.test(que)) return 'fondo'
  if (ATRAS.test(que)) return TRASERA.test(que) && hay(/^(cama|silla|sillon|banca|sofa|cabecera)s?$/) ? 'otra' : atras()
  if (CARA.test(que) && hay(ATRAS)) return atras()
  if (base.test(que) && deCajon) return 'fondo'
  if (DE_TABLERO.test(que)) return enTitulo(que, titulo) && !delTitulo.includes('y') ? 'describe' : de || /^bases?$/.test(que) ? 'nose' : 'otra'
  return enTitulo(que, titulo) ? 'describe' : de ? 'suyo' : 'nose'
}
/** «Fondos mdf 3 mm»: el título ya dice que es del delgado. */
const esDelgado = (material = '') => { const mm = Number(material.match(/(\d+(?:[.,]\d+)?)\s*mm/i)?.[1].replace(',', '.')); return mm > 0 && mm <= 6 }
/** Tableros que en un fondo, sin decir el grueso, son del delgado. */
const DELGADO_SIN_MM = /\b(mdf|triplay|fibracel|macocel|macopan)\b/
/** Largo, alto y fondo: «50 x 60 x 40». */
const TRES = /\d\D{0,5}[x×*]\s*\d+\D{0,5}[x×*]\s*\d/i
/** Largo, alto y fondo de un mueble. En «900 x 700 x 2» el último dice cuántas son. */
function deBulto(t: string): boolean {
  const m = t.replace(/(\d),(?=\d)/g, '$1.').match(/(\d*\.?\d+)\D{0,5}[x×*]\s*(\d*\.?\d+)\D{0,5}[x×*]\s*(\d*\.?\d+)/i)
  return !!m && Number(m[3]) >= 0.25 * Math.min(Number(m[1]), Number(m[2]))
}
/** Un renglón que quiso ser una pieza: «720 x», «72O x 560 x 2», «720;0;2». «Buró 50 x 60 x 40 cm» es el nombre de un mueble. */
function esMedida(t: string): boolean {
  if (/^\s*\p{L}/u.test(t) && TRES.test(t) && !ATRAS.test(plain(t).trim().split(/\s+/)[0])) return false
  return /\d\s*(?:mm|cms?|m|")?\s*[a-z]?\s*[x×✕*](?:\s|\d|$)/i.test(t) || (t.match(/\d[\d.,]*/g) ?? []).filter((n) => Number(n.replace(/[.,].*/, '')) >= 10).length > 1
}

/**
 * Lee una lista de piezas. Nada se pierde callado: cada renglón con algo escrito sale en `piezas` o en `malas`, salvo los
 * encabezados, las rayas y los que solo dicen la unidad, el material o cómo se llaman las piezas de abajo («Puertas»).
 */
export function readPieces(texto: string, o: ReadOpts = {}): { piezas: ReadPiece[]; malas: BadRow[] } {
  const lines = texto.replace(/^\uFEFF/, '').replace(/[\u00a0\u2007\u202f]/g, ' ').split(/\r\n|\r|\n/).map((t, i) => ({ t: t.trim() ? t.replace(/ +$/, '') : '', fila: i + 1 })).filter((x) => x.t)
  // Sin unidad: si algún número no puede ser cm, la lista va en mm.
  let base: Unit = o.unidad ?? 'mm'
  if (!o.unidad) {
    const free = lines.flatMap((x) => tokens(spoken(x.t.replace(/[;\t|]/g, ' ; ')).text).flatMap((t) => (t.t === 'n' && !t.u && !t.pza ? [t.v] : [])))
    const comma = lines.flatMap((x) => (/^[^;\t|]*,/.test(x.t) ? x.t.split(',').map(Number) : []))
    if (free.length && Math.max(...free, ...comma.filter((n) => n > 0)) <= 244) base = 'cm'
  }
  const run = (voto?: Order) => {
    const piezas: ReadPiece[] = [], malas: BadRow[] = [], votes = { primero: 0, ultimo: 0 }, nos: { no: number; p: ReadPiece }[] = []
    let head: Head | undefined, material: string | undefined, unit: Unit | undefined, lastNo = 0
    // El título de ahora: su material (si vale solo para él) y cómo se llaman sus piezas. `sinUsar`: todavía no trae ninguna.
    let grupo: { material?: string; nombre?: string; sinUsar?: boolean; fondo?: true; /** El material del fondo que ya cerró otra parte: solo para las que digan ser fondo. */ delFondo?: string; /** Cómo se llamaba ese título. */ titulo?: string; varios?: true; /** Lo cerró una pieza que quizá sí era fondo: las de abajo salen con duda. */ dudoso?: boolean; /** La última otra parte era de un cajón: la trasera que sigue puede ser de él. */ cajon?: boolean; /** «Traseras»: pueden ser del mueble o de cajón. */ revisa?: boolean; cuantas?: number; fila?: BadRow; /** Las piezas que se llaman como él. */ suyas?: ReadPiece[] } = {}, sueltos: BadRow[] = []
    /** Un título que dice cuántas son: si no traía piezas, faltan sus medidas; si no son esas, se avisa. */
    const cierra = () => {
      const { cuantas, fila, suyas = [], sinUsar } = grupo, van = suyas.reduce((s, p) => s + p.q, 0)
      if (cuantas && fila && sinUsar) malas.push(fila)
      else if (cuantas && van && van !== cuantas) for (const p of suyas) p.duda = [p.duda, `El título dice ${cuantas} y aquí ${van === 1 ? 'va' : 'van'} ${van}.`].filter(Boolean).join(' ')
      grupo = {}
    }
    for (const { t, fila } of lines) {
      if (/^[\s|:+=_-]+$/.test(t)) continue
      const h = header(t)
      if (h) { head = h; continue }
      if (!/\d/.test(t) && soloTitulos(t)) continue
      const u = unitLine(t)
      if (u) { unit = u; continue }
      // «Fondo» y abajo «3 mm»: es el grueso de ese fondo.
      const delgado = grupo.sinUsar && grupo.fondo ? t.match(/^\s*\(?\s*(?:de\s+)?([2-6](?:[.,]\d)?)\s*mm\s*\)?[\s.:]*$/i) : null
      if (delgado) { grupo.material = `${grupo.material} ${delgado[1]} mm`; continue }
      const ti = tituloDe(t, o.materiales ?? [])
      if (ti && !ti.duda) sueltos = []
      if (ti) {
        // «Fondo» vale hasta el siguiente título; ahí vuelve el material de antes.
        const abre = (g: typeof grupo) => { cierra(); grupo = { ...g, sinUsar: true, ...(ti.cuantas && { cuantas: ti.cuantas, fila: { fila, texto: t.trim(), motivo: 'No trae medidas.' } }) } }
        if (ti.hasta) abre({ material: ti.material, nombre: ti.nombre, ...(ti.fondo ? { fondo: true, ...(ti.varios && { varios: true }) } : { revisa: DELGADO_SIN_MM.test(plain(ti.material ?? '')) && !/\d/.test(ti.material ?? '') && ['fondo', 'trasera'].includes(queEs(ti.nombre ?? '')) }) })
        else if (ti.material) {
          // «Fondo» y abajo «MDF 3 mm»: es el material de ese fondo.
          if (grupo.sinUsar && grupo.material) grupo.material = ti.material
          else { material = ti.material; if (!grupo.sinUsar) cierra() }
        } else abre({ nombre: ti.nombre, revisa: ['fondo', 'trasera'].includes(queEs(ti.nombre ?? '')) })
        if (ti.cuantas && ti.material && !ti.hasta) malas.push({ fila, texto: t.trim(), motivo: `Lo tomé como material; el ${ti.cuantas} no se usó.` })
        if (ti.duda) { const m = { fila, texto: t.trim(), motivo: 'Lo tomé como nombre de las piezas, no como material.' }; malas.push(m); sueltos.push(m) }
        continue
      }
      const c: Ctx = { base: unit ?? base, suelta: !unit && !o.unidad, veta: o.veta, voto }
      const no = Number(t.match(/^\s*(\d{1,3})\s*[.)-]/)?.[1] ?? NaN), seguido = no === lastNo + 1
      if (no) lastNo = no
      let r: Out | undefined
      if (head && (head.sep === ' ' ? t.trim().split(/\s+/).length >= Math.max(head.l, head.a) + 1 : t.includes(head.sep))) r = headRow(t, head, c, fila)
      r ??= tableRow(t, c, fila) ?? freeRow(t, c, fila, seguido)
      if (r.orden) votes[r.orden]++
      if (r.no !== undefined && r.piezas[0]) nos.push({ no: r.no, p: r.piezas[0] })
      if (r.motivo) {
        const m: BadRow = { fila, texto: t.trim(), motivo: r.motivo }
        malas.push(m)
        // «Mueble 2», «Puertas 18 mm», «Módulo A1»: otro título que no se entiende. Cierra el anterior y se dice a dónde van las de abajo.
        // Una pieza con una medida mal escrita no lo cierra.
        if (!esMedida(t)) { sueltos.push(m); if (!grupo.sinUsar || grupo.material || grupo.cuantas) cierra() }
      }
      if (r.piezas.length) {
        // «Buró 50 x 60 x 40 cm»: empieza otro mueble.
        if ((grupo.fondo || grupo.delFondo) && deBulto(t) && LUGAR.test(palabras(r.piezas[0].n)[0] ?? '')) cierra()
        grupo.sinUsar = false
        for (const p of r.piezas) {
          const que = queEs(p.n, grupo.titulo ?? grupo.nombre, o.materiales, t), quiza = que === 'trasera' && !!grupo.cajon
          // «Fondos» y abajo «closet 900x700»: dice de quién es. Bajo «Fondo», a secas, puede ser otra parte.
          const sigue = !quiza && (['fondo', 'trasera', 'describe', 'suyo'].includes(que) || (que === 'lugar' && (!!grupo.varios || esDelgado(grupo.material))))
          let duda = false
          // «2 puertas 715x397» bajo «Fondo» no son fondos, y las de después sin nombre tampoco: ahí se acaba.
          if (grupo.fondo && !sigue) { const { material: delFondo, nombre, varios } = grupo; cierra(); grupo = { delFondo, titulo: nombre, varios: varios || esDelgado(delFondo) || undefined, dudoso: que !== 'otra' } }
          const atras = !!grupo.delFondo && !quiza && (que === 'fondo' || que === 'trasera')
          if (grupo.delFondo && !atras) {
            if (que === 'otra') { grupo.dudoso = false; grupo.cajon = palabras(p.n).some((w) => ES_CAJON.test(w)) }
            duda = quiza || !!grupo.dudoso || (!!grupo.varios && (que === 'lugar' || que === 'suyo'))
          } else if (grupo.revisa) duda = ['fondo', 'trasera', 'describe', 'suyo', 'lugar'].includes(que) && !palabras(p.n).some((w) => ES_CAJON.test(w)) && !esDelgado(grupo.material ?? material)
          const suyo = (atras ? grupo.delFondo : grupo.material) ?? material
          // «1 fondo 900x720 mdf»: también es de fondo, aunque no venga bajo un título.
          if (grupo.fondo || atras || (que === 'fondo' && p.material && !/\d/.test(p.material) && DELGADO_SIN_MM.test(plain(p.material)))) p.fondo = true
          if (duda && !p.material) p.duda = [p.duda, `Venía bajo «${grupo.titulo ?? grupo.nombre}»: ¿va en el fondo de 3 mm o en el tablero? Quedó en el tablero.`].filter(Boolean).join(' ')
          if (!p.material && suyo) p.material = suyo
          if (!p.n && grupo.nombre) { p.n = grupo.nombre; (grupo.suyas ??= []).push(p) }
        }
        for (const m of sueltos) m.abajo = r.piezas[0].material ?? o.actual ?? 'el material escogido'
        sueltos = []
      }
      piezas.push(...r.piezas)
    }
    cierra()
    malas.sort((x, y) => x.fila - y.fila)
    return { piezas, malas, votes, nos }
  }
  let r = run()
  // Si los renglones claros traen siempre la cantidad en el mismo lugar, los demás se leen igual.
  const { primero, ultimo } = r.votes
  if (primero + ultimo >= 2 && (!primero || !ultimo)) r = run(primero ? 'primero' : 'ultimo')
  // Numerados 1, 2, 3…: ya no hay duda de que ese número es el del renglón.
  if (r.nos.length > 1 && r.nos.every((x, i) => x.no === r.nos[0].no + i) && r.nos[0].no === 1) for (const { p } of r.nos) { const d = p.duda?.replace(/Tomé el \d+ de adelante como número de renglón; revisa\.\s*/, '').trim(); if (d) p.duda = d; else delete p.duda }
  return { piezas: r.piezas.map((p, i) => ({ ...p, n: p.n || `Pieza ${i + 1}` })), malas: r.malas }
}
