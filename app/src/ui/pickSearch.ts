export type PickItem = { /** Valor que regresa (clave del trabajo o `base:<plantilla>`). */ v: string; n: string; g: string; /** Cómo se cotiza, en corto. */ tag: string; /** Otras palabras con las que se le busca. */ alias?: string }

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Qué tanto se parece a lo buscado: menos es mejor; `undefined` si no tiene que ver. */
function score(i: PickItem, words: string[]): number | undefined {
  const name = norm(i.n)
  const query = words.join(' ')
  const has = (text: string) => words.every((w) => text.includes(w))
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  const parts = name.split(/[^a-z0-9]+/)
  if (words.every((w) => parts.includes(w))) return 2
  if (has(name)) return 3
  const named = `${name} ${norm(i.alias ?? '')}`
  if (has(named)) return 4
  return has(`${named} ${norm(i.g)}`) ? 5 : undefined
}

/** Los muebles que se buscan, del más parecido al menos, sin repetir; en empates se queda el orden de la lista (lo que más se cotiza va primero). */
export function searchPicks(items: PickItem[], q: string): PickItem[] {
  const words = norm(q).split(/\s+/).filter(Boolean)
  const seen = new Set<string>()
  return items
    .flatMap((i) => { const s = score(i, words); if (s === undefined || seen.has(i.v)) return []; seen.add(i.v); return [{ i, s }] })
    .sort((a, b) => a.s - b.s)
    .map((x) => x.i)
}
