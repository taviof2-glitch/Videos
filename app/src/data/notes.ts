// Notas: lo que se apunta al ir a medir (piezas con sus medidas) y notas libres. Cada nota es una fila de `doc`, así viaja sola
// entre teléfonos y funciona sin señal. Las medidas van en milímetros; en pantalla, en centímetros.
import { db } from './db'
import { liveDoc, removeDoc, restoreDoc, saveDoc } from './docs'
import { cmTexto, leerCm } from './medida'
import { mergeNote, noteSign, rememberBase } from './noteMerge'
import { leerNota, queEs, sinUnidad, type PiezaLeida } from './noteReader'
import { nameWords, pieceRefs, plain, sameName, wordsOf } from './noteRefs'
import { esOtroCliente, type QuoteInbox } from './quoteInbox'
import type { Business, VisitSheet } from './types'
import { addMeasurePhoto, MAX_MEASURE_PHOTOS } from './measurePhotos'
import { VISIT_TEMPLATES, visitTemplate, visitText, type VisitField } from './visitSheet'

/** `raw`: lo escrito donde va la medida cuando no se entendió como número («80 libre 78»): no se pierde. */
export type OwnMeasure = { id: string; name: string; mm: number; raw?: string }
export type NotePiece = {
  id: string
  /** La plantilla: puerta, closet, cocina… (ver `visitSheet`). */
  kind: string
  /** De dónde es: «Recámara», «Entrada». */
  name?: string
  mm: Record<string, number>
  /** Lo que es texto; también lo escrito en una medida que no se entendió como número. */
  texts: Record<string, string>
  checks: string[]
  own: OwnMeasure[]
}
export type Note = {
  id: string
  type: 'medidas' | 'libre'
  /** Se arma sola con lo que dice la nota; es el nombre que sale en la lista y en la Papelera. */
  name: string
  text: string
  /** Lo que está en la caja de «escribe o dicta» y todavía no se pasa a los campos. */
  quick?: string
  pieces: NotePiece[]
  contactId?: string
  customer?: string
  address?: string
  /** Fotos con medidas: cada una es otra fila (`notePhoto`). */
  photos?: string[]
  /** La cotización u obra donde ya se guardó. */
  quoteId?: string
  /** La cita de la agenda de donde se abrió: tocarla otra vez abre esta misma nota. */
  citaId?: string
}
export type NoteRow = Note & { createdAt: string; updatedAt: string }

export const MAX_NOTE_PHOTOS = 4
const uid = () => crypto.randomUUID()

export const newPiece = (kind: string): NotePiece => ({ id: uid(), kind, mm: {}, texts: {}, checks: [], own: [] })
export const newNote = (type: Note['type'], id: string = uid(), kind?: string): Note => ({ id, type, name: '', text: '', pieces: kind ? [newPiece(kind)] : [] })

// ---------- Lo que dice una pieza ----------

/** «Puerta 2 · Recámara»: el número sale solo cuando hay varias iguales. */
export function pieceName(n: Pick<Note, 'pieces'>, p: NotePiece): string {
  const same = n.pieces.filter((x) => x.kind === p.kind), base = visitTemplate(p.kind).corto
  return `${base}${same.length > 1 ? ` ${same.indexOf(p) + 1}` : ''}${p.name?.trim() ? ` · ${p.name.trim()}` : ''}`
}

const anyField = (k: string): VisitField | undefined => { for (const t of VISIT_TEMPLATES) { const f = t.fields.find((x) => x.k === k && !x.viejo); if (f) return f } return undefined }
/** Lo anotado que esta plantilla no pregunta (se cambió de «clóset» a «puerta»): no se pierde, se muestra aparte. */
export function leftovers(p: NotePiece): VisitField[] {
  const mine = new Set(visitTemplate(p.kind).fields.filter((f) => !f.viejo).map((f) => f.k))
  return [...Object.keys(p.mm).filter((k) => p.mm[k] > 0), ...Object.keys(p.texts).filter((k) => p.texts[k]?.trim())].filter((k) => !mine.has(k)).map((k) => ({ ...(anyField(k) ?? { k, label: k, unit: k in p.mm ? 'cm' : '' }), mas: undefined, opciones: undefined }))
}

/** La misma medida se llama distinto en cada mueble. */
const SAME: string[][] = [['ancho', 'anchoMed', 'largo', 'largo1', 'anchoArr', 'anchoAba'], ['alto', 'altoIzq', 'altoDer']]
/** Cambia qué es la pieza sin perder lo escrito: las medidas que se llaman distinto pasan a su campo nuevo. */
export function changeKind(p: NotePiece, kind: string): NotePiece {
  const has = new Set(visitTemplate(kind).fields.filter((f) => !f.viejo && f.unit === 'cm').map((f) => f.k)), mm = { ...p.mm }
  for (const g of SAME) for (const k of g) {
    if (!(mm[k] > 0) || has.has(k)) continue
    const to = g.find((x) => has.has(x) && !(mm[x] > 0))
    if (to) { mm[to] = mm[k]; delete mm[k] }
  }
  return { ...p, kind, mm }
}

const unitText = (f: VisitField, p: NotePiece): string => (f.unit === 'cm' ? (p.mm[f.k] > 0 ? `${cmTexto(p.mm[f.k])} cm` : p.texts[f.k]?.trim() ?? '') : p.texts[f.k]?.trim() ? `${p.texts[f.k].trim()}${f.unit ? ` ${f.unit}` : ''}` : '')
/** Todo lo anotado de una pieza, en orden: [nombre, valor]. */
export function pieceLines(p: NotePiece): [string, string][] {
  const rows = [...visitTemplate(p.kind).fields.filter((f) => !f.viejo), ...leftovers(p)].map((f): [string, string] => [f.label, unitText(f, p)])
  return [...rows, ...p.own.filter((o) => o.mm > 0 || o.raw?.trim() || o.name.trim()).map((o): [string, string] => [o.name.trim() || 'Otra medida', o.mm > 0 ? `${cmTexto(o.mm)} cm` : o.raw?.trim() ?? ''])].filter(([, v]) => v)
}
/** En un renglón, para la lista: «80 × 210 cm · muro 15». */
export function pieceShort(p: NotePiece): string {
  const { ancho, alto } = p.mm
  const l = pieceLines(p)
  if (ancho > 0 && alto > 0) return `${cmTexto(ancho)} × ${cmTexto(alto)} cm${l.length > 2 ? ` y ${l.length - 2} más` : ''}`
  return l.length ? l.slice(0, 2).map(([a, b]) => `${a.toLowerCase()} ${b}`).join(', ') + (l.length > 2 ? ` y ${l.length - 2} más` : '') : 'sin medidas'
}

export type PieceWarn = { k?: string; text: string; /** Lo que pudo querer decir: un toque la cambia. */ fix: number[] }
/** Avisos suaves: nunca impiden seguir. */
export function pieceWarnings(p: NotePiece): PieceWarn[] {
  const t = visitTemplate(p.kind), out: PieceWarn[] = []
  for (const f of t.fields) {
    const mm = p.mm[f.k]
    if (!f.rango || !(mm > 0)) continue
    const [min, max] = f.rango
    if (mm >= min && mm <= max) continue
    const fix = [mm * 10, mm / 10, mm * 100, mm / 100].filter((x) => x >= min && x <= max)
    out.push({ k: f.k, text: `${f.label}: ${cmTexto(mm)} cm se ve ${mm < min ? 'muy chico' : 'muy grande'}.${fix.length ? ` ¿Son ${cmTexto(fix[0])} cm?` : ' Revísalo.'}`, fix: fix.slice(0, 1) })
  }
  const differ = (ks: string[], what: string) => {
    const v = ks.map((k) => p.mm[k]).filter((x) => x > 0)
    if (v.length > 1 && Math.max(...v) - Math.min(...v) >= 3) out.push({ text: `El ${what} no es parejo: cambia ${cmTexto(Math.max(...v) - Math.min(...v))} cm. Usa el más chico: ${cmTexto(Math.min(...v))} cm.`, fix: [] })
  }
  if (p.kind === 'closet') { differ(['anchoArr', 'anchoMed', 'anchoAba'], 'ancho'); differ(['altoIzq', 'altoDer'], 'alto') }
  if (p.kind === 'puerta' && p.mm.muro > 0 && p.mm.ancho > p.mm.muro) out.push({ k: 'muro', text: 'El muro quedó más angosto que la puerta. Revísalo.', fix: [] })
  return out
}

/** Lo que hay que revisar de una frase antes de anotarla: lo que dijo el lector y las medidas que se ven raras («puerta 8 por 210»). */
export function readDoubts(r: PiezaLeida, base = ''): string[] {
  const mm = Object.fromEntries(r.medidas.flatMap((m) => (m.k ? [[m.k, m.mm]] : [])))
  return [...new Set([...r.avisos, ...pieceWarnings({ ...newPiece(r.kind || base || 'general'), mm }).filter((w) => w.k).map((w) => w.text)])]
}

// ---------- La nota ----------

export const pieceEmpty = (p: NotePiece) => !pieceLines(p).length && !p.name?.trim() && !p.checks.length
/** Una nota sin nada no se guarda: abrir y salir no deja basura. */
export const noteEmpty = (n: Note) => !n.text.trim() && !n.quick?.trim() && !n.customer?.trim() && !n.address?.trim() && !n.photos?.length && n.pieces.every(pieceEmpty)

/** El nombre sale de lo escrito: «Lupita · 2 puertas, clóset». */
export function noteTitle(n: Note): string {
  const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 57).trimEnd()}…` : s)
  const line = (n.text.trim() || n.quick?.trim() || '').split('\n')[0].trim()
  if (n.type === 'libre') return cut(line) || 'Nota'
  const kinds = new Map<string, number>()
  for (const p of n.pieces) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1)
  const what = n.pieces.length === 1 ? pieceName(n, n.pieces[0]) : [...kinds].map(([k, c]) => `${visitTemplate(k).corto}${c > 1 ? ` (${c})` : ''}`).join(', ')
  return cut([n.customer?.trim(), what].filter(Boolean).join(' · ')) || cut(line) || 'Medidas'
}

/** Todo en texto, para mandarlo o copiarlo. */
export function noteText(n: Note): string {
  if (n.type === 'libre') return n.text.trim()
  const out: string[] = [`*Medidas${n.customer?.trim() ? ` · ${n.customer.trim()}` : ''}*`]
  if (n.address?.trim()) out.push(n.address.trim())
  for (const p of n.pieces) {
    if (pieceEmpty(p)) continue
    out.push('', `*${pieceName(n, p)}*`, ...pieceLines(p).map(([a, b]) => `${a}: ${b}`))
    if (p.checks.length) out.push(`Revisado: ${p.checks.join('; ')}.`)
  }
  const notes = [n.text.trim(), n.quick?.trim()].filter(Boolean).join('\n')
  if (notes) out.push('', notes)
  return out.join('\n')
}

// ---------- Escribir o dictar de corrido ----------

export type Applied = { note: Note; /** La pieza donde quedó lo último. */ pieceId?: string; /** Lo que ya decía otra cosa y cambió: se le dice a la persona. */ changed: string[]; warnings: string[] }
/** Dichos que el lector de medidas entiende como otra cosa. Se anotan igual, pero se avisa. */
function seConfunde(words: string): string[] {
  const t = words.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), out: string[] = []
  const num = '(?:\\d+(?:[.,]\\d+)?|un|medio|dos|tres|cuatro|cinco|\\p{L}+(?:\\s+y\\s+\\p{L}+)?)', cm = '(?:cms?|centimetros?)\\b'
  if (new RegExp(`desplome[\\s:,]+(?:(?:es|de|como|casi|unos|tiene)\\s+)*${num}\\s*${cm}|\\b${num}\\s*${cm}\\s+de\\s+desplome`, 'u').test(t)) out.push('el desplome se anota en milímetros por metro y lo dijiste en centímetros: revísalo')
  if (/\b(?:a|(?:separad|despegad|retirad)[ao]s?(?:\s+a)?)\s+(?:(?:unos|como|casi)\s+)*(?:\d|un\b|medio\b|uno\b|dos\b|tres\b|cuatro\b|cinco\b|seis\b|siete\b|ocho\b|nueve\b|diez\b|once\b|doce\b|trece\b|catorce\b|quince\b|dieci|veint|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien)(?:(?!grueso|ancho|alto|largo)[^,;\n]){0,20}?\s(?:del?|desde)\s+(?:la\s+|el\s+)?(?:muro|pared|esquina)\b/.test(t)) out.push('dijiste a qué distancia está del muro: revisa que no haya quedado como grueso')
  const cien = t.match(/\bcien\s+(?:diez|once|doce|trece|catorce|quince|dieci\w+|veint\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|\d+)\b/)
  if (cien) out.push(`«${cien[0]}»: ¿es una sola medida o son dos?`)
  return out
}

/**
 * Pasa una frase a los campos. La frase se queda tal cual en la nota. Una medida que ya decía otra cosa se cambia y se avisa.
 * `activeId`: la pieza abierta, para lo que no diga de qué es. `corrige`: sin pantalla abierta, «la puerta es de 90» es la puerta
 * que ya está, no otra; si no se sabe cuál, se anota como al dictar y se avisa.
 */
export function applyPhrase(n: Note, phrase: string, activeId?: string, corrige = false): Applied {
  const words = phrase.trim()
  if (!words) return { note: n, changed: [], warnings: [] }
  const active = n.pieces.find((p) => p.id === activeId) ?? n.pieces[n.pieces.length - 1]
  let read = leerNota(words, active?.kind ?? '')
  let pieces = [...n.pieces], pieceId = active?.id
  const changed: string[] = [], warnings: string[] = seConfunde(words)
  if (corrige) {
    // «La recámara muro 12» es el grueso de un muro, no uno de 12 metros: un número de 7 o más pasa a metros solo si los dijeron.
    const enMetros = (m: PiezaLeida['medidas'][number]) => { const v = sinUnidad(m.dicho); return v !== undefined && v >= 7 && Math.abs(m.mm - v * 1000) < 1 }
    read = read.flatMap((r) => {
      const medidas = r.medidas.filter((m) => !enMetros(m))
      if (medidas.length === r.medidas.length) return [r]
      for (const m of r.medidas.filter(enMetros)) warnings.push(`${[visitTemplate(r.kind || active?.kind || 'general').corto, r.nombre].filter(Boolean).join(' · ')}: «${m.dicho}» no se anotó en sus medidas. ¿Son ${m.dicho} cm o ${m.dicho} metros, y de qué?`)
      return medidas.length || Object.keys(r.textos).length ? [{ ...r, medidas }] : []
    })
  }
  const refs = corrige ? pieceRefs(words, read) : []
  /** Las piezas que ya recibieron algo de esta frase: «puerta…, puerta…» son dos. */
  const used = new Set<string>()
  /** La pieza ya anotada de la que hablan. Sin una segura, `undefined` y su aviso. */
  const which = (r: PiezaLeida): NotePiece | undefined => {
    const said = refs[read.indexOf(r)], odd = said.odd && `dijiste «${said.odd}» y no sé cuál es`
    if (!r.kind) {
      if (odd && !n.pieces.every(pieceEmpty)) warnings.push(`${odd}: revisa dónde quedó`)
      if (n.pieces.length > 1 && !used.size && active) warnings.push(`no dijiste de cuál es: se anota en ${pieceName(n, active)}`)
      return undefined
    }
    const same = n.pieces.filter((p) => p.kind === r.kind)
    const what = visitTemplate(r.kind).corto.toLowerCase(), some = same.some((p) => !pieceEmpty(p)), hay = pieces.filter((p) => p.kind === r.kind).length, nth = r.numero ?? said.nth
    if (odd && some) { warnings.push(`${odd}: ${what} se anota como otra`); return undefined }
    if (nth && same[nth - 1]) return same[nth - 1]
    // «La tercera puerta» y solo hay dos: puede ser otra o que se equivocaron de número.
    if (nth && (nth > hay + 1 || (some && !r.numero))) warnings.push(`no hay ${what} ${nth} en la nota: se anota como otra`)
    if (!same.length || nth || (said.other && read.length === 1)) return undefined
    if (r.veces > 1) { if (some) warnings.push(`ya hay ${what} en la nota: se anotan como otras`); return undefined }
    const open = same.filter((p) => !used.has(p.id)), named = r.nombre ? open.filter((p) => !!p.name?.trim() && sameName(p.name, r.nombre!)) : []
    if (named.length === 1) return named[0]
    if (said.other) {
      // «La puerta es de 90 y otra de 70»: no se sabe cuál medida es la de la que ya está.
      if (read.length > 1 && !used.size) warnings.push(`ya hay ${what} en la nota: se anotan como otras`)
      return undefined
    }
    if (open.length === 1 && !r.nombre) return open[0]
    // Con otro nombre puede ser otra, o la misma dicha de otro modo («la del wc»): no se decide sola.
    if (some) warnings.push(open.length > 1 && !r.nombre ? `hay ${open.length} de ${what} y no dijiste cuál: se anota como otra` : `ya hay ${what} en la nota: se anota como otra`)
    return undefined
  }
  const find = (r: PiezaLeida): NotePiece | undefined => {
    if (!r.kind) return active && !used.has(active.id) ? active : undefined
    const same = pieces.filter((p) => p.kind === r.kind)
    if (r.numero) return same[r.numero - 1]
    // La que está abierta y vacía se llena; si ya tiene medidas, es otra pieza.
    // «puerta muro 15» con la puerta abierta: si nada de eso está anotado todavía, es de la misma.
    // Con `corrige` la que ya está la escogió `which`: aquí solo se llenan las vacías, nunca otra que ya tiene algo.
    if (corrige) return same.find((p) => !used.has(p.id) && pieceEmpty(p))
    const cur = same.find((p) => p.id === active?.id && !used.has(p.id))
    if (cur && (!r.nombre || !cur.name || cur.name === r.nombre) && r.medidas.every((m) => m.k && !(cur.mm[m.k] > 0)) && Object.keys(r.textos).every((k) => !cur.texts[k])) return cur
    return same.find((p) => !used.has(p.id) && !pieceLines(p).length && (!r.nombre || !p.name || p.name === r.nombre)) ?? pieces.find((p) => !used.has(p.id) && p.id === activeId && pieceEmpty(p))
  }
  for (const r of read) {
    for (let v = 0; v < r.veces; v++) {
      let p = (corrige ? which(r) : undefined) ?? find(r)
      p = pieces.find((x) => x.id === p?.id) // `which` escoge entre las de antes: esta trae lo que ya puso la frase.
      if (corrige && p && !pieceEmpty(p)) {
        const own = wordsOf(p.name ?? ''), said = refs[read.indexOf(r)], far = said.odd ? undefined : said.tail.find((w) => !own.includes(wordsOf(w)[0]))
        if (far) warnings.push(`dijiste «${far}»: revisa que sea «${pieceName({ pieces }, p)}»`)
      }
      if (corrige && r.nombre) {
        // «Puerta 1 baño» y la 1 es la recámara, o «una puerta para el baño» y ya hay una.
        const era = p, otra = p ? undefined : n.pieces.find((x) => x.kind === r.kind && !!x.name?.trim() && sameName(x.name, r.nombre!))
        if (era?.name?.trim() && !sameName(era.name, r.nombre)) warnings.push(`«${pieceName({ pieces }, era)}» no se llama «${r.nombre}»`)
        if (otra) warnings.push(`ya hay «${pieceName(n, otra)}» y se anota otra`)
      }
      if (corrige && p && used.has(p.id) && r.medidas.some((m) => m.k && p!.mm[m.k] > 0)) warnings.push(`de «${pieceName({ pieces }, p)}» dijiste dos veces la misma medida`)
      if (!p) { p = newPiece(r.kind || 'general'); pieces.push(p) }
      const next: NotePiece = { ...(r.kind && p.kind !== r.kind ? changeKind(p, r.kind) : p), mm: { ...p.mm }, texts: { ...p.texts }, own: [...p.own], ...(r.nombre && !p.name && { name: r.nombre }) }
      const label = () => pieceName({ pieces: pieces.map((x) => (x.id === next.id ? next : x)) }, next)
      for (const m of r.medidas) {
        if (m.k) {
          const old = next.mm[m.k]
          if (old > 0 && Math.abs(old - m.mm) > 0.5) changed.push(`${label()}, ${m.nombre.toLowerCase()}: de ${cmTexto(old)} a ${cmTexto(m.mm)} cm`)
          next.mm[m.k] = m.mm
          delete next.texts[m.k]
        } else next.own.push({ id: uid(), name: m.nombre, mm: m.mm })
      }
      for (const [k, t] of Object.entries(r.textos)) {
        const old = next.texts[k]?.trim()
        if (old && old !== t) changed.push(`${label()}: de «${old}» a «${t}»`)
        next.texts[k] = t
      }
      pieces = pieces.map((x) => (x.id === next.id ? next : x))
      used.add(next.id); pieceId = next.id
    }
    // Las mismas dudas que impiden que lo dictado se anote solo: aquí ya se anotó, así que hay que decirlas.
    warnings.push(...readDoubts(r, active?.kind ?? ''), ...r.medidas.filter((m) => m.otra && !m.aviso?.startsWith('Dijiste')).map((m) => `${m.nombre}: ¿${cmTexto(m.mm)} cm o ${cmTexto(m.otra!)} cm?`), ...r.medidas.flatMap((m) => (m.otra && m.aviso?.startsWith('Dijiste') ? [m.aviso] : [])))
  }
  if (corrige) {
    // Nombraron una pieza que ya está y lo dicho quedó en otro lado. En «clóset recámara», la puerta de la recámara no cuenta.
    const said = new Set(wordsOf(words)), got = pieces.filter((p) => used.has(p.id))
    for (const p of n.pieces) if (p.name?.trim() && !used.has(p.id) && nameWords(p.name).every((w) => said.has(w)) && !got.some((x) => x.kind !== 'muro' && x.name && sameName(x.name, p.name!))) warnings.push(`«${pieceName(n, p)}» ya está en la nota y así no se cambia`)
    // «La de la recámara», «la otra», «cámbiale» hablan de algo que ya está, no de una pieza nueva; «la recámara es de 85», también.
    const t = plain(words), made = got.filter((p) => !n.pieces.some((x) => x.id === p.id)), before = n.pieces.filter((p) => !pieceEmpty(p))
    if (made.length && before.length && (/\b((la|el|las|los)\s+(del?|otr[ao]s?)|ponle|ponla|cambi\p{L}*|corrig\p{L}*)\b/u.test(t)
      || (/\b(es|son|era|eran|mide|miden|quedo|queda|quede)\b/.test(t) && made.some((p) => ['muro', 'bano', 'cocina'].includes(p.kind) || before.some((x) => x.kind === p.kind))))) warnings.push('puede ser una pieza que ya está y se anota como otra')
  }
  return { note: { ...n, pieces, quick: undefined, text: [n.text.trimEnd(), words].filter(Boolean).join('\n') }, pieceId, changed, warnings: [...new Set(warnings)] }
}

/** Quita solo lo que puso un cambio (`before` → `after`): lo que se escribió después se queda. */
export function undoNote(before: Note, after: Note, now: Note): Note {
  // La pieza que creó el cambio se vacía de lo suyo; si no se le puso nada más, se va.
  const made = after.pieces.filter((p) => !before.pieces.some((x) => x.id === p.id)), ids = new Set(made.map((p) => p.id))
  const { note } = mergeNote(after, now, { ...before, pieces: [...before.pieces, ...made.map((p) => ({ ...newPiece(p.kind), id: p.id }))] }, true)
  return { ...note, pieces: note.pieces.filter((p) => !ids.has(p.id) || !pieceEmpty(p)) }
}

/** Una nota libre que trae medidas, pasada a piezas. El texto se queda. */
export function toMeasures(n: Note): Note {
  const { note } = applyPhrase({ ...n, type: 'medidas', text: '' }, n.text)
  return { ...note, text: n.text }
}

// ---------- Guardar, leer y buscar ----------

/**
 * Guarda la nota y regresa cómo quedó. `base`: lo que decía cuando se abrió; si en la base ya dice otra cosa (otra pestaña, otro
 * teléfono), se junta en vez de encimarla. Si se borró en otro lado, queda en su copia: el id de lo que regresa puede ser otro.
 */
export async function saveNote(businessId: string, n: Note, base?: Note): Promise<{ note: Note; lost: string[] }> {
  return db.transaction('rw', db.doc, db.outbox, db.syncState, async () => {
    const row = await liveDoc(businessId, 'note', n.id)
    let note = n, lost: string[] = []
    if (row) {
      const now = clean(row)
      if (base && noteSign({ ...now, id: n.id }) !== noteSign({ ...base, id: n.id })) ({ note, lost } = mergeNote(base, n, now))
      await rememberBase(row)
    }
    const { createdAt: _c, updatedAt: _u, ...data } = { ...note, id: row?.id ?? n.id } as Note & Partial<NoteRow>
    await saveDoc(businessId, 'note', { ...data, name: noteTitle(note) })
    const id = row?.id ?? (await liveDoc(businessId, 'note', n.id))?.id ?? n.id
    return { note: { ...note, id }, lost }
  })
}
export async function removeNote(businessId: string, id: string): Promise<void> {
  dropDraft(businessId, id)
  await db.transaction('rw', db.doc, db.outbox, db.syncState, async () => {
    const row = await liveDoc(businessId, 'note', id)
    if (row) await rememberBase(row)
    await removeDoc(row?.id ?? id)
  })
}
export const restoreNote = (businessId: string, id: string): Promise<void> => restoreDoc(businessId, id)

/** Lo guardado puede venir de otro teléfono con otra versión: lo que falte se completa. */
function clean(d: { id: string; data: unknown; createdAt: string; updatedAt: string }): NoteRow {
  const n = (d.data ?? {}) as Partial<Note>
  const pieces = (Array.isArray(n.pieces) ? n.pieces : []).map((p) => ({ ...p, mm: p.mm ?? {}, texts: p.texts ?? {}, checks: p.checks ?? [], own: p.own ?? [] }))
  return { ...n, id: d.id, type: n.type === 'medidas' ? 'medidas' : 'libre', name: n.name ?? '', text: n.text ?? '', pieces, createdAt: d.createdAt, updatedAt: d.updatedAt }
}
/** Todas, la más reciente primero. */
export async function listNotes(businessId: string): Promise<NoteRow[]> {
  return (await db.doc.where({ businessId, kind: 'note' }).toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(clean)
}
export async function getNote(businessId: string, id: string): Promise<NoteRow | 'borrada' | undefined> {
  const d = await db.doc.get(id)
  if (!d || d.businessId !== businessId || d.kind !== 'note') return undefined
  if (!d.deletedAt) return clean(d)
  // Se borró y volvió con otro id (recuperada, o se escribía aquí cuando la borraron en otro teléfono).
  const copy = await liveDoc(businessId, 'note', id)
  return copy ? clean(copy) : 'borrada'
}

/** La nota de una cita de la agenda: la que ya se empezó, o una nueva con su cliente, su dirección y lo que decía la cita. */
export async function noteOfAppointment(businessId: string, citaId: string): Promise<Note> {
  const old = (await listNotes(businessId)).find((n) => n.citaId === citaId)
  if (old) return old
  const a = await db.appointment.get(citaId), kind = a && queEs(a.title ?? ''), n = newNote('medidas', undefined, kind)
  if (!a || a.deletedAt || a.businessId !== businessId) return n
  const c = a.contactId ? await db.contact.get(a.contactId) : undefined
  // El título de una cita dice qué se va a hacer («Clóset de recámara») o a quién se visita si no es cliente guardado.
  const what = c || kind ? a.title?.trim() : '', said = [what, a.note?.trim()].filter(Boolean).join('\n')
  const customer = c?.name ?? (kind ? '' : a.title), address = a.address || c?.address
  return { ...n, citaId, ...(c && !c.deletedAt && { contactId: c.id }), ...(customer && { customer }), ...(address && { address }), ...(said && { text: said }), ...(a.linkId && { quoteId: a.linkId }) }
}

/** Las visitas para medir de ese día que siguen pendientes: al abrir una nota vacía se ofrecen, para no volver a escribir el cliente. */
export async function visitsToMeasure(businessId: string, day: string): Promise<{ id: string; who: string; time: string }[]> {
  const list = (await db.appointment.where({ businessId }).toArray()).filter((a) => a.kind === 'medir' && a.date === day && !a.done && !a.deletedAt).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
  return Promise.all(list.map(async (a) => ({ id: a.id, who: (a.contactId && (await db.contact.get(a.contactId))?.name) || a.title || 'Cliente', time: a.time ?? '' })))
}

/** ¿Tiene todas las palabras? Busca en el texto, el cliente, la dirección y las medidas. */
export function noteMatches(n: Note, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean), all = plain(`${n.name} ${noteText(n)} ${n.quick ?? ''}`)
  return words.every((w) => all.includes(w))
}
/** El segundo renglón en las listas. */
export function noteDetail(n: Note): string {
  if (n.type === 'libre') return n.text.trim().split('\n').slice(1).join(' ').trim().slice(0, 90)
  return n.pieces.filter((p) => !pieceEmpty(p)).slice(0, 3).map((p) => (n.pieces.length > 1 ? `${pieceName(n, p)}: ${pieceShort(p)}` : pieceShort(p))).join(' · ') || n.address?.trim() || n.text.trim().slice(0, 90)
}

// Copia inmediata en el teléfono con cada tecla: si se cierra la app antes de que termine de guardar, no se pierde nada.
const DRAFT = (businessId: string) => `houselite-nota:${businessId}:`
/** `base`: lo último guardado antes de esos cambios, para juntarlos si la nota cambió en otro lado. */
type Draft = { note: Note; at: string; base?: Note }
export function keepDraft(businessId: string, note: Note, base?: Note): void {
  try { localStorage.setItem(DRAFT(businessId) + note.id, JSON.stringify({ note, at: new Date().toISOString(), ...(base && { base }) } satisfies Draft)) } catch { /* sin espacio: queda lo que se guarda en la base */ }
}
export function dropDraft(businessId: string, id: string): void { try { localStorage.removeItem(DRAFT(businessId) + id) } catch { /* sin acceso */ } }
function readDraft(key: string): Draft | undefined {
  try { const d = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null; return d?.note?.id && Array.isArray(d.note.pieces) && d.at ? d : undefined } catch { return undefined }
}
/** Pasa a la base lo que se quedó a medias al cerrar la app. Regresa cuántas rescató. */
export async function rescueDrafts(businessId: string): Promise<number> {
  let n = 0
  if (typeof localStorage === 'undefined') return 0
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k): k is string => !!k?.startsWith(DRAFT(businessId)))
  for (const k of keys) {
    const d = readDraft(k), row = d && await db.doc.get(d.note.id)
    if (d && !noteEmpty(d.note) && (!d.base || noteSign(d.base) !== noteSign(d.note))) {
      // Sin saber de dónde partió: si es más nuevo, manda; si no, se junta con lo guardado sin quitar nada.
      const base = d.base ?? (row && !row.deletedAt && d.at > row.updatedAt ? clean(row) : undefined)
      if (base || !row || row.deletedAt) await saveNote(businessId, d.note, base)
      else await saveNote(businessId, mergeNote(undefined, d.note, clean(row)).note)
      n++
    }
    // Si mientras tanto se escribió otra cosa, esa copia se queda.
    if (readDraft(k)?.at === d?.at) localStorage.removeItem(k)
  }
  return n
}

/** Lo que se quedó a medias en la «Hoja de visita» de antes, como nota. Regresa su id, o nada si no había. */
export async function adoptVisitDraft(businessId: string): Promise<string | undefined> {
  const key = `houselite-draft:${businessId}:visita`
  let v: Partial<VisitSheet> | null
  try { v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<VisitSheet> | null } catch { v = null }
  if (!v || typeof v !== 'object') return undefined
  const kind = visitTemplate(v.kind ?? '').key, p = newPiece(kind), said: string[] = []
  for (const [k, raw] of Object.entries(v.values ?? {})) {
    const f = visitTemplate(kind).fields.find((x) => x.k === k), t = String(raw ?? '').trim()
    if (!t) continue
    const x = f?.unit === 'cm' ? leerCm(t, f.rango, f.normal) : undefined
    if (x && x.mm > 0) p.mm[k] = x.mm
    // Lo que era texto libre («240, 239 y 238») no cabe en un número: se queda escrito.
    else if (f && !f.viejo && f.unit !== 'cm') p.texts[k] = t
    else said.push(`${f?.label ?? k}: ${t}`)
  }
  p.checks = (Array.isArray(v.checks) ? v.checks : []).filter((c) => visitTemplate(kind).checks.includes(c))
  const n: Note = { ...newNote('medidas'), pieces: [p], text: [...said, v.note?.trim()].filter(Boolean).join('\n') }
  if (!noteEmpty(n)) await saveNote(businessId, n)
  localStorage.removeItem(key)
  return noteEmpty(n) ? undefined : n.id
}

// ---------- Fotos con medidas ----------

/** Guarda una foto de la nota; con `id`, la misma ya con otras medidas encima. */
export async function addNotePhoto(businessId: string, uri: string, id: string = uid()): Promise<string> {
  if (!/^data:image\/jpeg;base64,/.test(uri) || uri.length > 260_000) throw new Error('La foto pesa demasiado. Toma otra más sencilla.')
  await saveDoc(businessId, 'notePhoto', { id, uri })
  return id
}
export const removeNotePhoto = (id: string): Promise<void> => removeDoc(id)
export async function notePhotos(ids: string[] = []): Promise<{ id: string; uri: string }[]> {
  return (await db.doc.bulkGet(ids)).flatMap((d) => (d && !d.deletedAt && d.kind === 'notePhoto' ? [{ id: d.id, uri: (d.data as { uri: string }).uri }] : []))
}

// ---------- Pasarla a una cotización ----------

/** La hoja de visita que se guarda en la cotización: la primera pieza en sus campos y lo demás en las notas. */
export function noteVisit(n: Note): VisitSheet {
  const ps = n.pieces.filter((p) => !pieceEmpty(p)), p = ps[0]
  const extra: string[] = []
  const values: Record<string, string> = {}
  if (p) {
    for (const f of visitTemplate(p.kind).fields) { const raw = p.texts[f.k]?.trim(), v = f.unit === 'cm' ? (p.mm[f.k] > 0 ? cmTexto(p.mm[f.k]) : '') : raw; if (v) values[f.k] = v; else if (raw) extra.push(`${f.label}: ${raw}`) }
    for (const f of leftovers(p)) extra.push(`${f.label}: ${unitText(f, p)}`)
    for (const o of p.own) if (o.mm > 0 || o.raw?.trim()) extra.push(`${o.name.trim() || 'Otra medida'}: ${o.mm > 0 ? `${cmTexto(o.mm)} cm` : o.raw!.trim()}`)
    if (ps.length > 1 || p.name) extra.unshift(`Lo de arriba es de ${pieceName(n, p)}.`)
  }
  for (const q of ps.slice(1)) extra.push(`${pieceName(n, q)}: ${pieceLines(q).map(([a, b]) => `${a.toLowerCase()} ${b}`).join(', ')}${q.checks.length ? `. Revisado: ${q.checks.join('; ')}` : ''}.`)
  if (n.address?.trim()) extra.push(`Dirección: ${n.address.trim()}`)
  if (n.text.trim()) extra.push(n.text.trim())
  return { kind: p?.kind ?? 'general', values, checks: p?.checks ?? [], ...(extra.length && { note: extra.join('\n') }), at: new Date().toISOString(), noteId: n.id }
}

/**
 * Guarda la nota en una cotización u obra. Lo que la hoja ya decía de otra visita se conserva abajo; la misma nota se reemplaza.
 * Regresa un aviso si alguna foto no cupo.
 */
export async function attachNote(n: Note, quoteId: string): Promise<string> {
  const sheet = noteVisit(n)
  await db.transaction('rw', db.quote, async () => {
    const q = await db.quote.get(quoteId)
    if (!q || q.deletedAt) throw new Error('La cotización ya no existe')
    // Cada visita de antes va una sola vez, aunque se guarden dos notas por turnos.
    const old = q.visit, was = old?.previas ?? (old?.antes ? [{ text: old.antes }] : [])
    const previas = [...was, ...(old ? [{ ...(old.noteId && { noteId: old.noteId }), text: visitText({ ...old, antes: undefined }).replace(/\*/g, '') }] : [])].filter((p) => !('noteId' in p) || p.noteId !== n.id)
    await db.quote.update(quoteId, { visit: { ...sheet, ...(previas.length && { previas, antes: previas.map((p) => p.text).join('\n') }) }, updatedAt: new Date().toISOString() })
  })
  const has = new Set((await db.quote.get(quoteId))?.measurePhotos ?? [])
  let left = 0
  for (const { uri } of await notePhotos(n.photos)) {
    if (has.has(uri)) continue
    if (has.size >= MAX_MEASURE_PHOTOS) { left++; continue }
    await addMeasurePhoto(quoteId, uri); has.add(uri)
  }
  return left ? ` ${left === 1 ? 'Una foto no cupo' : `${left} fotos no cupieron`}: en cada cotización van ${MAX_MEASURE_PHOTOS}. ${left === 1 ? 'Sigue' : 'Siguen'} aquí en la nota.` : ''
}

/** La nota que ya está en una cotización y se corrigió: su hoja se pone al día. No hace nada si dice lo mismo o si ahí ya hay otra. */
export async function refreshSheet(businessId: string, id: string): Promise<void> {
  const n = await getNote(businessId, id)
  if (!n || n === 'borrada' || !n.quoteId) return
  const old = (await db.quote.get(n.quoteId))?.visit
  if (old?.noteId !== n.id) return
  const { at: _a, ...now } = noteVisit(n), { at: _b, previas: _p, antes: _s, ...was } = old
  if (noteSign(now as never) !== noteSign(was as never)) await attachNote(n, n.quoteId)
}

/** Al guardar en el Cotizador lo que salió de unas notas, quedan ligadas solas: así no se pierden el grueso, la dirección ni las fotos. */
export async function linkNotes(businessId: string, ids: string[], quoteId: string, customer?: string): Promise<void> {
  for (const id of ids) {
    const n = await getNote(businessId, id)
    // Si en el Cotizador ya se puso a otro cliente, esa nota no es de ahí.
    if (!n || n === 'borrada' || (esOtroCliente(n.customer, customer) && esOtroCliente(customer, n.customer))) continue
    await attachNote(n, quoteId)
    if (n.quoteId !== quoteId) await saveNote(businessId, { ...n, quoteId }, n)
  }
}

/** Las piezas que el Cotizador sabe cotizar; un muro o una ventana son solo datos. */
const QUOTE_AS: Record<string, string> = { puerta: 'cot_puerta', closet: 'cot_closet', cocina: 'cocina', bano: 'cot_bano', tv: 'cot_tv', recepcion: 'recepcion', general: 'caja_libre' }
/** «Librero» se anota en la misma plantilla que la TV, pero es otro mueble: su alto sí es el del mueble. */
const isShelf = (p: NotePiece) => (p.kind === 'tv' || p.kind === 'general') && /\b(librero|estanter[ií]a|repisero|estante)s?\b/i.test(p.name ?? '')
/** Sin estas medidas el Cotizador pondría las de siempre: [de dónde sale, cómo se llama]. */
const NEEDS: Record<string, [string[], string][]> = {
  puerta: [[['ancho'], 'ancho'], [['alto'], 'alto']], closet: [[['anchoArr', 'anchoMed', 'anchoAba'], 'ancho'], [['altoIzq', 'altoDer'], 'alto']], cocina: [[['largo1'], 'largo del muro principal']],
  bano: [[['ancho'], 'ancho']], tv: [[['ancho'], 'ancho']], recepcion: [[['largo'], 'largo del frente']], general: [[['ancho'], 'ancho'], [['alto'], 'alto']],
}
/** Las medidas principales que faltan para cotizar una pieza; `undefined` si esa pieza no se cotiza (un muro, una ventana). */
export const missingToQuote = (p: NotePiece): string[] | undefined => (p.kind in QUOTE_AS ? [...NEEDS[p.kind], ...(isShelf(p) && p.kind === 'tv' ? [[['alto'], 'alto'] as [string[], string]] : [])].filter(([ks]) => !ks.some((k) => p.mm[k] > 0)).map(([, name]) => name) : undefined)
export const quotable = (p: NotePiece) => missingToQuote(p)?.length === 0
/** Las medidas para el Cotizador, en mm. De un hueco disparejo va la más chica: es la que sí cabe. */
export function quoteMeasures(p: NotePiece): { campo: string; mm: number }[] {
  const min = (...ks: string[]) => { const v = ks.map((k) => p.mm[k]).filter((x) => x > 0); return v.length ? Math.min(...v) : 0 }
  const m: Record<string, number> =
    p.kind === 'closet' ? { ancho: min('anchoArr', 'anchoMed', 'anchoAba'), alto: min('altoIzq', 'altoDer'), fondo: min('fondo') }
      : p.kind === 'cocina' ? { paredA: min('largo1'), paredB: min('largo2'), paredC: min('largo3') }
        : p.kind === 'puerta' ? { ancho: min('ancho'), alto: min('alto') }
          : p.kind === 'recepcion' ? { ancho: min('largo'), fondo: min('fondo'), retorno: min('retorno') }
            // En la TV el alto anotado es el del muro, no el del mueble.
            : p.kind === 'tv' && !isShelf(p) ? { ancho: min('ancho'), fondo: min('fondo') } : { ancho: min('ancho'), alto: min('alto'), fondo: min('fondo') }
  return Object.entries(m).filter(([, mm]) => mm > 0).map(([campo, mm]) => ({ campo, mm }))
}

/** Lo que se deja en el buzón del Cotizador. `undefined`: ninguna pieza se puede cotizar con lo anotado. */
export async function noteForQuoter(n: Note, business: Business): Promise<Omit<QuoteInbox, 'v' | 'id' | 'at'> | undefined> {
  const ps = n.pieces.filter(quotable)
  if (!ps.length) return undefined
  // El cotizador completo pesa: se trae solo al tocar «Cotizar».
  const { resolverFicha, usadosDe } = await import('./ficha')
  const c = n.contactId ? await db.contact.get(n.contactId) : undefined
  const nombre = c?.name ?? n.customer?.trim(), telefono = c?.phone, direccion = n.address?.trim() || c?.address
  const cliente = { ...(nombre && { nombre }), ...(telefono && { telefono }), ...(direccion && { direccion }) }
  const r = resolverFicha({
    accion: 'nuevo', cambios: [], falta: [], cliente,
    muebles: ps.map((p) => ({ clave: isShelf(p) ? 'cot_librero' : QUOTE_AS[p.kind], cantidad: 1, color: '', material: '', detalles: [], datos: quoteMeasures(p).map(({ campo, mm }) => ({ campo, valor: mm, unidad: 'mm' as const, dicho: `${cmTexto(mm)} cm`, origen: 'dicho' as const })) })),
  }, business, [], await usadosDe(business.id))
  if (!r.items.length) return undefined
  // Lo que no viaja se dice: nada se pierde callado.
  const avisos = [...r.avisos]
  const say = (nivel: 'revisar' | 'info', texto: string, mueble = 0) => avisos.push({ mueble, nivel, texto })
  ps.forEach((p, i) => {
    if (p.kind === 'tv' && !isShelf(p) && p.mm.alto > 0) say('revisar', `${pieceName(n, p)}: anotaste ${cmTexto(p.mm.alto)} cm de piso a techo. Es el alto del muro, así que no lo pasé al mueble: ponle su alto.`, i)
    const sinFondo = ['closet', 'tv', 'general', 'bano', 'recepcion'].includes(p.kind) && !(p.mm.fondo > 0), sinAlto = p.kind === 'bano' && !(p.mm.alto > 0)
    if (sinFondo || sinAlto) say('info', `${pieceName(n, p)}: no anotaste ${[sinAlto && 'el alto', sinFondo && 'el fondo'].filter(Boolean).join(' ni ')}; va la medida de siempre.`, i)
  })
  for (const p of n.pieces) { const m = missingToQuote(p); if (m?.length && !pieceEmpty(p)) say('revisar', `${pieceName(n, p)} no se pasó: falta ${m.join(' y ')}.`) }
  return { accion: 'auto', origen: 'pedido', nota: n.id, items: r.items, entendi: r.entendi, avisos, preguntas: r.preguntas, ...(nombre && { client: { ...r.cliente, ...cliente, ...(c && !c.deletedAt && { contactId: c.id }) } }) }
}
