export type PickItem = { /** Valor que regresa (clave del trabajo o `base:<plantilla>`). */ v: string; n: string; g: string; /** Cómo se cotiza, en corto. */ tag: string; /** Otras palabras con las que se le busca. */ alias?: string }

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Palabras que no dicen qué mueble es. */
const SOBRAN = new Set('a al con de del el en la las lo los mi mis para por que un una uno unos y o mueble muebles grande grandes grandote chico chica chicos chicas mediano mediana nuevo nueva quiero hacer cotizar cm mts metros'.split(' '))
/** Sin la terminación: «corredizo» y «corredizas» son lo mismo. */
const raiz = (w: string) => { const s = w.length > 4 ? w.replace(/s$/, '') : w; return s.length > 4 ? s.replace(/[aeo]$/, '') : s }
/** Lo que lleva un mueble (ya sin terminación): no se exige para encontrarlo. */
const CUENTAN = new Set(['puert', 'cajon', 'entrepan', 'nivel', 'division', 'espaci', 'hoj', 'pza', 'piez'])
const partir = (q: string) => norm(q).split(/[^a-z0-9²]+/).filter(Boolean)

/** Qué tanto se parece a lo buscado: menos es mejor; `undefined` si no tiene que ver. */
function score(i: PickItem, words: string[]): number | undefined {
  const name = norm(i.n)
  const query = words.join(' ')
  const has = (text: string, ws = words) => ws.every((w) => text.includes(w))
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  const parts = name.split(/[^a-z0-9]+/)
  if (words.every((w) => parts.includes(w))) return 2
  if (has(name)) return 3
  const named = `${name} ${norm(i.alias ?? '')}`, todo = `${named} ${norm(i.g)}`
  if (has(named)) return 4
  if (has(todo)) return 5
  // Como se dice en el taller: «ropero grande», «mueble para tele», «clóset corredizo».
  const claves = utiles(words)
  if (!claves.length) return undefined
  // «Ropero 2 puertas»: cuántas lleva no dice qué mueble es, solo ayuda a ordenar.
  const duras = claves.filter((w) => !CUENTAN.has(w)), que = duras.length ? duras : claves, mejor = duras.length && has(named, claves) ? 0 : 0.5
  return has(name, que) ? 6 + mejor : has(named, que) ? 7 + mejor : has(todo, que) ? 8 + mejor : undefined
}
/** Las palabras que sí dicen qué es, sin medidas ni terminaciones. */
const utiles = (words: string[]) => words.filter((w) => !SOBRAN.has(w) && !/^\d+(cms?|mm|mts?|m)?$/.test(w)).map(raiz)

const ordena = (items: PickItem[], de: (i: PickItem) => number | undefined): PickItem[] => {
  const seen = new Set<string>()
  return items
    .flatMap((i) => { const s = de(i); if (s === undefined || seen.has(i.v)) return []; seen.add(i.v); return [{ i, s }] })
    .sort((a, b) => a.s - b.s)
    .map((x) => x.i)
}
/** Los que llevan todo lo que se buscó, del más parecido al menos, sin repetir; en empates se queda el orden de la lista (lo que más se cotiza va primero). */
export function buscaIgual(items: PickItem[], q: string): PickItem[] { const words = partir(q); return ordena(items, (i) => score(i, words)) }
/** Lo mismo; si ninguno lleva todo, los que llevan alguna de las palabras. */
export function searchPicks(items: PickItem[], q: string): PickItem[] {
  const iguales = buscaIgual(items, q), claves = utiles(partir(q)).filter((w) => w.length > 2)
  if (iguales.length || claves.length < 2) return iguales
  return ordena(items, (i) => {
    const name = norm(i.n), named = `${name} ${norm(i.alias ?? '')}`, n = claves.filter((w) => named.includes(w)).length
    return n ? -10 * n - claves.filter((w) => name.includes(w)).length : undefined
  })
}
