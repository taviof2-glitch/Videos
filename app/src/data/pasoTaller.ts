// Qué toca hacer en una obra, en orden: cortar, enchapar, armar y entregar. Sale de las piezas marcadas y de la etapa: si la obra ya
// va en armado, no se regresa a pedir cortes que nadie marcó.
import type { Label } from './labels'
import type { QuoteJob } from './types'
import { stateOf, type AssemblyStep } from './workshop'

export type PasoTaller = 'cortar' | 'enchapar' | 'armar' | 'entregar'
export const PASOS: PasoTaller[] = ['cortar', 'enchapar', 'armar', 'entregar']
export const PASO_NOMBRE: Record<PasoTaller, string> = { cortar: 'Cortar', enchapar: 'Pegar canto', armar: 'Armar', entregar: 'Entregar' }
/** Piezas iguales juntas: `nos` son todas; `listas`, las que ya se pueden marcar; `hechas`, las que ya están. */
export type GrupoPiezas = { code: string; name: string; l: number; a: number; edges: string; nos: number[]; listas: number[]; hechas: number }
export type AvanceTaller = {
  ahora: PasoTaller
  cortar: { total: number; hechas: number; faltan: number[] }
  enchapar: { total: number; hechas: number; grupos: GrupoPiezas[] }
  armar: { total: number; hechas: number; /** Cuál sigue. */ i?: number }
}

const conCanto = (u: Pick<Label, 'mdf' | 'edges'>) => !u.mdf && !!u.edges && !/^(sin canto|fondo)/i.test(u.edges)

export function avanceTaller(job: QuoteJob, units: Label[], pasos: AssemblyStep[]): AvanceTaller {
  const de = (u: Label) => stateOf(job, u.no), faltan = units.filter((u) => de(u) < 1).map((u) => u.no), canto = units.filter(conCanto), grupos = new Map<string, GrupoPiezas>()
  for (const u of canto) {
    const k = `${u.code}|${u.l}|${u.a}|${u.edges}`, g = grupos.get(k) ?? { code: u.code, name: u.name.replace(/ \(\d+ de \d+\)$/, ''), l: u.l, a: u.a, edges: u.edges, nos: [], listas: [], hechas: 0 }
    g.nos.push(u.no); if (de(u) === 1) g.listas.push(u.no); if (de(u) >= 2) g.hechas++
    grupos.set(k, g)
  }
  const ench = canto.filter((u) => de(u) >= 2).length, done = new Set((job.assemblyDone ?? []).filter((i) => i < pasos.length)), i = pasos.findIndex((_p, n) => !done.has(n))
  const etapa = job.stage, yaArma = etapa === 'armado', yaSale = etapa === 'listo' || etapa === 'instalado' || etapa === 'liquidado'
  const ahora: PasoTaller = yaSale ? 'entregar' : !yaArma && faltan.length ? 'cortar' : !yaArma && ench < canto.length ? 'enchapar' : i >= 0 ? 'armar' : 'entregar'
  return { ahora, cortar: { total: units.length, hechas: units.length - faltan.length, faltan }, enchapar: { total: canto.length, hechas: ench, grupos: [...grupos.values()] }, armar: { total: pasos.length, hechas: done.size, ...(i >= 0 && { i }) } }
}
