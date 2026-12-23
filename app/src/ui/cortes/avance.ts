import type { Avance } from '../../data/despieces'
import { slotsDe } from '../../data/sheetPlan'
import { enLista, type Lista } from './materiales'

/** Cuántas piezas y hojas lleva un despiece y cuántas ya se cortaron. `hojas`: las que se ven; si faltan, las que tenga guardadas. */
export function avanceDe(d: Lista, hojas?: number): Avance {
  const hs = Object.values(d.cortadas ?? {}).flat(), planes = Object.entries(d.planes ?? {}).filter(([id]) => d.pieces.some((x) => x.materialId === id)).map(([, s]) => s.plan)
  const guardadas = planes.length ? planes : slotsDe(d.sheetPlan).flatMap((s) => s?.plan ?? [])
  return { piezas: d.pieces.reduce((s, x) => s + (enLista(x) ? x.qty : 0), 0), hojas: hojas ?? d.avance?.hojas ?? guardadas.reduce((s, x) => s + x.sheets.length, 0), cortadas: hs.filter((h) => !h.parte).length, parte: hs.filter((h) => h.parte).length }
}
