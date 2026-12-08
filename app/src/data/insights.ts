// La app aprende de tus obras: horas reales contra cotizadas (para corregir el cotizador), desperdicio de hoja y
// «¿qué pasa si…?» (cambiar ganancia, sueldo o precio de la hoja y ver cómo se mueven tus precios).
import { jobHours } from './capacity'
import type { JobItem } from './jobs'
import { calcQuote, quoterSettings, saveQuoterSettings, type QuoterConfig, type QuoterForm } from './quoter'
import type { Business, Quote } from './types'
import { cutPlan } from './workshop'

export type HoursRow = { type: string; name: string; jobs: number; quoted: number; real: number; /** real ÷ cotizado */ ratio: number; canFix: boolean; hrNow: number; hrNew: number }

/** Por tipo de trabajo: lo que se cotizó de horas contra lo que de verdad se tardó (solo obras con horas reales anotadas). */
export function hoursLearning(business: Business, jobs: JobItem[]): HoursRow[] {
  const { types } = quoterSettings(business)
  const acc = new Map<string, { jobs: number; quoted: number; real: number }>()
  for (const j of jobs) {
    const real = j.job.realHours
    const type = j.quote?.quoter?.type
    if (!real || real <= 0 || !type) continue
    const quoted = jobHours(business, j, true)
    if (!(quoted > 0)) continue
    const cur = acc.get(type) ?? { jobs: 0, quoted: 0, real: 0 }
    acc.set(type, { jobs: cur.jobs + 1, quoted: cur.quoted + quoted, real: cur.real + real })
  }
  const r1 = (x: number) => Math.round(x * 10) / 10
  return [...acc].map(([type, v]) => {
    const ratio = v.real / v.quoted
    const hrNow = types[type]?.hr ?? 0
    return { type, name: types[type]?.n ?? type, jobs: v.jobs, quoted: r1(v.quoted), real: r1(v.real), ratio: Math.round(ratio * 100) / 100, canFix: hrNow > 0 && v.jobs >= 2 && Math.abs(ratio - 1) >= 0.1, hrNow, hrNew: r1(hrNow * ratio) }
  }).sort((a, b) => Math.abs(b.ratio - 1) - Math.abs(a.ratio - 1))
}

/** Pone en el cotizador las horas por unidad que de verdad te llevas en ese tipo de trabajo. */
export async function applyHours(business: Business, row: HoursRow): Promise<void> {
  const { cfg, types, mats, serv, over } = quoterSettings(business)
  if (!types[row.type] || !(row.hrNew > 0)) throw new Error('Ese trabajo no se puede ajustar desde aquí')
  await saveQuoterSettings(business.id, cfg, { ...types, [row.type]: { ...types[row.type], hr: row.hrNew } }, mats, serv, over)
}

export type WasteRow = { id: string; label: string; sheets: number; usedPct: number; wasteCents: number }

/** Aprovechamiento de las hojas de tablero por obra y lo que cuesta lo que sobra. */
export function wasteByJob(business: Business, jobs: JobItem[]): { rows: WasteRow[]; sheets: number; usedPct: number; wasteCents: number } {
  const { cfg } = quoterSettings(business)
  const rows: WasteRow[] = []
  for (const j of jobs) {
    const boards = cutPlan(j.quote, business).sheets.filter((s) => s.kind === 'Tablero')
    if (!boards.length) continue
    const used = boards.reduce((s, b) => s + b.usedPct, 0) / boards.length
    rows.push({ id: j.id, label: j.title, sheets: boards.length, usedPct: Math.round(used), wasteCents: Math.round(boards.length * (1 - used / 100) * cfg.hoja * 100) })
  }
  const sheets = rows.reduce((s, r) => s + r.sheets, 0)
  return { rows: rows.sort((a, b) => a.usedPct - b.usedPct), sheets, usedPct: sheets ? Math.round(rows.reduce((s, r) => s + r.usedPct * r.sheets, 0) / sheets) : 0, wasteCents: rows.reduce((s, r) => s + r.wasteCents, 0) }
}

export type WhatIf = { quotes: number; nowCents: number; newCents: number; profitNowCents: number; profitNewCents: number }

/** Recalcula tus cotizaciones del cotizador con otros costos: cuánto cambiarían los precios y la ganancia. */
export function whatIf(business: Business, quotes: Quote[], change: Partial<Pick<QuoterConfig, 'margen' | 'sueldo' | 'hoja' | 'gastos'>>): WhatIf {
  const { cfg, types, mats, over } = quoterSettings(business)
  const next = { ...cfg, ...change }
  const out: WhatIf = { quotes: 0, nowCents: 0, newCents: 0, profitNowCents: 0, profitNewCents: 0 }
  for (const q of quotes) {
    if (!q.quoter || q.deletedAt) continue
    try {
      const a = calcQuote(cfg, types, q.quoter as unknown as QuoterForm, mats, over)
      const b = calcQuote(next, types, q.quoter as unknown as QuoterForm, mats, over)
      if (!(a.priceCents > 0) || !(a.costCents > 0)) continue
      out.quotes++
      out.nowCents += a.priceCents; out.newCents += b.priceCents
      // La ganancia del negocio más tu sueldo: lo que de verdad te llevas.
      out.profitNowCents += a.profitCents + a.laborCents; out.profitNewCents += b.profitCents + b.laborCents
    } catch { /* cotización vieja */ }
  }
  return out
}
