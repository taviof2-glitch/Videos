// De cuál pieza habla cada parte de una frase dictada para una nota que ya existe: «la segunda puerta», «otra puerta», «la del baño».
// Es al revés que una lista de frases malas: junto al nombre solo se aceptan palabras que no cambian de cuál se habla; con cualquier
// otra («del otro baño», «principal», «de arriba») no se sabe cuál es.
import { acabaNombre, tipoDe, type PiezaLeida } from './noteReader'

export const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
// Lo que se pega al nombre al hablar («la puerta del baño ponle 75», «del cuarto de baño») y no es parte de él.
const NOT_NAME = /^(ponle|ponla|ponlo|pon|ahora|quedo|queda|quede|mejor|mide|cuarto|del?|la|el|los|las|un|una|y)$/
export const wordsOf = (s: string): string[] => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
export const nameWords = (s: string): string[] => { const all = wordsOf(s), own = all.filter((w) => !NOT_NAME.test(w)); return own.length ? own : all }
export const sameName = (a: string, b: string) => nameWords(a).join(' ') === nameWords(b).join(' ')

/** No dicen cuál es ni que sea otra. */
const NEUTRAL = /^(a|al|en|e|o|con|para|por|que|su|sus|mi|es|son|era|eran|sea|sean|fue|va|van|lleva|llevan|tiene|tienen|trae|miden?|midio|quedaron|quiero|agrega\p{L}*|anota\p{L}*|apunta\p{L}*|pon\p{L}*|cambi\p{L}*|corri\p{L}*|tambien|entonces|solo|ya|se|le|lo|nota|medidas?)$/u
const neutral = (w: string) => NOT_NAME.test(w) || NEUTRAL.test(w)
const ORDINAL = [/^primer[ao]?$/, /^segund[ao]$/, /^tercer[ao]?$/, /^cuart[ao]$/, /^quint[ao]$/, /^sext[ao]$/]
const ordinal = (w = '') => ORDINAL.findIndex((r) => r.test(w)) + 1
const OTHER = /^(otr[ao]s?|nuev[ao]s?)$/, ONE = /^un[ao]?s?$/
/** Sueltas en la frase, hablan de una en especial. */
const WHICH = /^(primer[ao]?|segund[ao]|tercer[ao]?|cuarta|quint[ao]|sext[ao]|ultim[ao]|siguiente|otr[ao]s?)$/
const DIGIT = /^([1-9]|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)$/

export type PieceRef = {
  /** «La segunda puerta» → 2. */
  nth?: number
  /** Dijeron que es otra: «otra puerta», «una puerta», «puerta nueva». */
  other: boolean
  /** La palabra con la que ya no se sabe de cuál hablan. */
  odd?: string
  /** De dónde es, dicho después de la medida: «puerta muro 15 de la entrada». */
  tail: string[]
}

/** Lo que la frase dice de cada pieza leída, en el mismo orden. */
export function pieceRefs(phrase: string, read: PiezaLeida[]): PieceRef[] {
  const raw = phrase.normalize('NFC').match(/\p{L}+|\d+(?:[.,/]\d+)*|[^\s\p{L}\d]/gu) ?? [], ts = raw.map(plain), say = (i: number) => raw[i].toLowerCase(), word = (w = '') => /^\p{L}/u.test(w), taken = new Set<number>()
  // Cada pieza leída, con la palabra que la nombró. Si no hay una para cada una, no se reparte.
  const at = read.map((r) => {
    const mine = read.filter((x) => x.kind === r.kind), said = ts.flatMap((t, i) => (r.kind && tipoDe(t) === r.kind ? [i] : []))
    return said.length === mine.length ? said[mine.indexOf(r)] : undefined
  })
  /** Lo que sigue a «de», «en» o «para» desde ahí, o la última palabra pegada a un número. */
  const tailOf = (kind: string, from: number): string[] => {
    const out: string[] = []
    let j = from
    while (j < ts.length && !/^\d/.test(ts[j]) && !acabaNombre(ts[j], kind)) j++
    for (; j < ts.length && !at.includes(j); j++) {
      const w = ts[j], back = ts.slice(0, j).findLastIndex((x) => !/^(la|el|los|las|un|una|su)$/.test(x))
      if (word(w) && w.length > 2 && !neutral(w) && !acabaNombre(w, kind) && !tipoDe(w)?.startsWith(kind || '-') && !/^(cm|mm|met|cent|mil)/.test(w) && (/^(del?|en|para)$/.test(ts[back] ?? '') || (/^\d/.test(ts[j - 1] ?? '') && !word(ts[j + 1])))) out.push(say(j))
    }
    return out
  }
  const refs = read.map((r, n): PieceRef => {
    const name = new Set(wordsOf(r.nombre ?? '')), known = (w = '') => !word(w) || neutral(w) || name.has(w.length > 3 ? w.replace(/s$/, '') : w) || tipoDe(w) === r.kind
    const i = at[n]
    /** Desde ahí hasta su primera medida, lo que no se conoce. */
    const strange = (from: number): string | undefined => {
      let j = from
      for (; j < ts.length && !/^\d/.test(ts[j]) && !at.includes(j) && !(acabaNombre(ts[j], r.kind) && !name.has(ts[j])); j++) {
        if (r.kind && OTHER.test(ts[j]) && j === from) continue
        if (!known(ts[j])) return say(j)
      }
      // «Recámara 2 muro 15»: ese 2 dice cuál.
      return name.size && DIGIT.test(ts[j] ?? '') && word(ts[j + 1]) && acabaNombre(ts[j + 1], r.kind) ? `${say(j - 1)} ${say(j)}` : undefined
    }
    const tail = i === undefined && (r.kind || read.length > 1) ? [] : tailOf(r.kind, (i ?? -1) + 1)
    if (i === undefined) return r.kind ? { tail, other: ts.some((w, k) => (OTHER.test(w) && ts[k + 1] === 'de') || ((OTHER.test(w) || (ONE.test(w) && !/^(es|son|era)$/.test(ts[k - 1] ?? ''))) && tipoDe(ts[k + 1] ?? '') === r.kind)) } : { tail, other: false, odd: n ? undefined : strange(0) }
    const prev = ts[i - 1], nth = ordinal(prev), one = ONE.test(prev ?? '') && !/^(es|son|era)$/.test(ts[i - 2] ?? ''), other = OTHER.test(prev ?? '') || OTHER.test(ts[i + 1] ?? '') || one
    if (nth || OTHER.test(prev ?? '')) taken.add(i - 1)
    // «En el otro baño la puerta…», «segundo baño: puerta…»: el lugar se dijo antes.
    let from = i - 1
    while (from >= 0 && !/^\d/.test(ts[from]) && !at.includes(from)) from--
    const which = ts.slice(from + 1, i).findIndex((w, k) => WHICH.test(w) && !taken.has(from + 1 + k)), odd = (!nth && !other && !known(prev) ? say(i - 1) : undefined) ?? (which >= 0 ? say(from + 1 + which) : undefined) ?? strange(i + 1)
    return { ...(nth && { nth }), tail, other, ...(odd && { odd }) }
  })
  // Un «la segunda» que no quedó con ninguna pieza: puede ser de cualquiera. «Y otra de 70» sí es una pieza leída.
  const loose = ts.findIndex((w, i) => WHICH.test(w) && !taken.has(i) && !(OTHER.test(w) && /^(de|\d.*)$/.test(ts[i + 1] ?? '')))
  return refs.map((r) => (loose >= 0 && !r.odd ? { ...r, odd: say(loose) } : r))
}
