// De qué versiones viene un despiece. Dos teléfonos pueden cambiar el mismo sin señal: con esto se sabe si lo que llega de la
// nube ya traía lo de aquí o si son dos cambios distintos, y entonces se guardan los dos.
import type { SobrasHoja } from './types'

type Con = { id: string; name?: string; updatedAt?: string; /** Las versiones de las que viene, la última es la suya. */ vers?: string[]; pieces?: unknown; materials?: unknown; cortadas?: unknown; sobras?: Record<string, SobrasHoja>; yaRetazos?: { id: string; l: number; a: number }[]; obra?: string; auto?: unknown }
const MAX = 150
const corta = (iso: string) => Date.parse(iso).toString(36)
/** Un teléfono sin actualizar cambia la fecha pero deja `vers` como estaba al abrirlo: su versión también cuenta. */
const linaje = (d?: Pick<Con, 'updatedAt' | 'vers'>) => [...new Set([...(d?.vers ?? []), ...(d?.updatedAt ? [corta(d.updatedAt)] : [])])]
/** Las versiones del que se guarda ahora encima de `d`. */
export const versDe = (d: Pick<Con, 'updatedAt' | 'vers'> | undefined, ver: string): string[] => [...new Set([...linaje(d), corta(ver)])].slice(-MAX)
const conoce = (d: Con, at: string) => linaje(d).includes(at)
/** `at` es más vieja que las que caben en la lista de `d`: no se puede saber si venía de ella. */
const noSeSabe = (d: Con, at: string) => (d.vers?.length ?? 0) >= MAX && parseInt(at, 36) < parseInt(d.vers![0], 36)
/** Lo guardó un teléfono sin actualizar: no puso su versión en la lista. */
const deAntes = (d: Con) => d.vers?.at(-1) !== corta(d.updatedAt!)

/** El mismo texto aunque la nube regrese los campos en otro orden. */
const parejo = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
/** Lo que hace distinto a un despiece de otro, para saber si de veras cambió. */
export const huellaDe = (x: Pick<Con, 'pieces' | 'materials' | 'cortadas'>) => parejo([x.pieces, x.materials, x.cortadas ?? {}])
export const nombreCopia = (name = '') => `${name.replace(/( \(copia\))+$/, '').trim() || 'Despiece'} (copia)`

type Fila = { id: string; businessId: string; kind: string; data: unknown; createdAt: string; updatedAt: string; deletedAt?: string; restoredFrom?: string }
/**
 * `d` con lo que `o` anotó sin hacer otra versión: que se pasó a una obra, los sobrantes que se deshicieron y los retazos
 * guardados a mano (`retazos`). Lo que ya es de una obra o ya se dio por usado no regresa.
 */
function conNotas(d: Con, o: Con, retazos = true): Con {
  const sobras = d.sobras && Object.fromEntries(Object.entries(d.sobras).map(([k, s]): [string, SobrasHoja] => {
    const x = o.sobras?.[k]
    if (!x || s.antes) return [k, s]
    if (x.antes) return [k, { antes: true }]
    // Se quitó y se volvió a poner la marca: lo de esa vez ya es otra cuenta.
    if (!x.no?.some((n) => !s.no?.includes(n)) || (s.on && (s.v ?? 0) !== (x.v ?? 0))) return [k, s]
    const no = [...new Set([...(s.no ?? []), ...x.no])]
    return [k, { ...s, no, ...(s.ids && { ids: s.ids.filter((i) => !no.includes(i.k)) }) }]
  }))
  const hojas = Object.values(sobras ?? {}), deHoja = (r: { id: string; l: number; a: number }) => hojas.some((s) => s.ids?.some((i) => i.id === r.id) || s.no?.some((n) => n.startsWith(`${r.l}x${r.a}.`)))
  const mas = retazos ? (o.yaRetazos ?? []).filter((r) => !d.yaRetazos?.some((y) => y.id === r.id) && !deHoja(r)) : []
  return { ...d, ...(sobras && { sobras }), ...(!d.obra && o.obra && { obra: o.obra }), ...(mas.length && { yaRetazos: [...mas, ...(d.yaRetazos ?? [])] }) }
}

/** `queda`: la fila que se queda en su lugar. `sube`: hay que subirla. `aparte`: la de aquí, como un despiece nuevo. `avisa`: se quedó la de aquí sin saber de la otra. */
export type Junta = { queda: Fila; sube: boolean; aparte?: Fila; avisa?: true }
/**
 * Llegó `suya` de la nube y aquí está `mia` (`pendiente`: le falta subir algo). Se queda la que ya traía a la otra. Si cada
 * teléfono la cambió por su lado, la de la nube se queda en su lugar y la de aquí pasa a un despiece aparte con ese `id`.
 * Nada si no son dos despieces con versiones: ahí manda la regla de siempre.
 */
export function juntaDespiece(mia: Fila | undefined, suya: Fila, id: string, pendiente: boolean): Junta | undefined {
  if (!mia || mia.kind !== 'cutProject' || suya.kind !== 'cutProject' || mia.deletedAt || suya.deletedAt) return undefined
  const a = mia.data as Con, b = suya.data as Con
  if (!a?.updatedAt || !b?.updatedAt || !(a.vers || b.vers)) return undefined
  const at = corta(a.updatedAt), bt = corta(b.updatedAt), now = new Date().toISOString()
  const con = (fila: Fila, data: Con, sube = false): Junta => { const cambia = parejo(data) !== parejo(fila.data); return { queda: cambia ? { ...fila, data, updatedAt: now } : fila, sube: sube || cambia } }
  if (at === bt && !pendiente) return undefined
  // La de aquí ya subió y nadie la tocó aquí: la guardó un teléfono sin actualizar, o es tan vieja que ya no cabe en la lista.
  if (conoce(b, at) || (!pendiente && (noSeSabe(b, at) || (deAntes(a) && !conoce(a, bt))))) return con(suya, conNotas(b, a, pendiente))
  // La de aquí es más nueva. Si ya había subido, el otro teléfono la encimó con una vieja: vuelve a subir.
  if (conoce(a, bt)) return con(mia, conNotas(a, b), true)
  if ((a.name ?? '') === (b.name ?? '') && huellaDe(a) === huellaDe(b)) return pendiente ? { ...con(mia, conNotas(a, b), true), avisa: true } : con(suya, conNotas(b, a, false))
  const { auto: _a, ...data } = a
  // Lo que dejaron las hojas que las dos traen es de una sola: de la obra si la de aquí se pasó a una; si no, de la que se queda.
  const sobras = Object.fromEntries(Object.entries(a.sobras ?? {}).map(([k, s]) => [k, b.sobras?.[k]?.on || b.sobras?.[k]?.antes ? { antes: true as const } : s]))
  const suyas = a.obra && !b.obra && b.sobras ? { ...b, sobras: Object.fromEntries(Object.entries(b.sobras).map(([k, s]) => [k, a.sobras?.[k]?.antes ? { antes: true as const } : s])) } : b
  const { restoredFrom: _r, ...fila } = mia
  // Conserva su fecha: así la pantalla que lo tiene abierto lo reconoce y sigue en él.
  return { ...con(suya, suyas), aparte: { ...fila, id, data: { ...data, id, name: nombreCopia(a.name), copiaDe: mia.id, sobras }, updatedAt: now } }
}
