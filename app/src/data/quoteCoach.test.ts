import { describe, expect, it } from 'vitest'
import type { JobItem } from './jobs'
import { coach, m2Health, raisedPrices, realExtraCents, realLearning, winLearning } from './quoteCoach'
import { calcQuote, DEFAULT_FORM, quoterSettings } from './quoter'
import type { Business, Quote, QuoterSnapshot } from './types'

const business = { id: 'b', quoter: undefined } as unknown as Business
const snap = { ...DEFAULT_FORM, type: 'closet', q: 2, km: 0 } as unknown as QuoterSnapshot
const quote = (status: string, lostReason?: string) => ({ status, lostReason, createdAt: new Date().toISOString(), quoter: snap }) as unknown as Quote

describe('entrenador del cotizador', () => {
  it('aprende de las horas y el material reales de las obras', () => {
    const { cfg, types, mats } = quoterSettings(business)
    const est = calcQuote(cfg, types, snap as never, mats)
    const job = (h: number, m: number) => ({ job: { realHours: est.hours * h, realMaterialCents: Math.round(est.materialCents * m) }, quote: quote('accepted'), spentCents: 0 }) as unknown as JobItem
    const [row] = realLearning(business, [job(1.2, 1.1), job(1.2, 1.1)])
    expect(row).toMatchObject({ key: 'closet', jobs: 2, hoursPct: 20, matPct: 10 })
    const extra = realExtraCents(row, est, cfg.margen)
    expect(extra).toBeGreaterThan(0)
    expect(extra % 5000).toBe(0)
    // Si le sobra, no se le resta nada.
    expect(realExtraCents({ key: 'closet', jobs: 1, hoursPct: -20, matPct: -5 }, est, cfg.margen)).toBe(0)
  })
  it('dice cuántas le aceptan y por qué se le van', () => {
    const many = winLearning([quote('accepted'), quote('rejected', 'Precio'), quote('rejected', 'Precio'), quote('rejected', 'Tiempo de entrega'), quote('pending')])
    expect(many[0]).toMatchObject({ sent: 5, won: 1, lost: 3, winPct: 25, why: 'Precio' })
    expect(many[0].tip).toContain('precio')
    expect(winLearning([quote('accepted'), quote('accepted'), quote('converted')])[0].tip).toContain('subirle')
    // Con menos de 3 cerradas todavía no opina.
    expect(winLearning([quote('accepted'), quote('pending')])[0].winPct).toBeUndefined()
  })
  it('avisa cuando el tablero se come el precio por m²', () => {
    expect(m2Health({ hoja: 1100, desp: 15, m2Precio: 1000 })).toMatchObject({ tone: 'ok', sharePct: 42 })
    const bad = m2Health({ hoja: 1700, desp: 15, m2Precio: 1000 })!
    expect(bad.tone).toBe('bad')
    expect(bad.suggest).toBeGreaterThan(1000)
    expect(m2Health({ hoja: 1100, desp: 15, m2Precio: 0 })).toBeUndefined()
  })
  it('sube los precios de lista de un jalón sin tocar costos', () => {
    const { cfg, types } = quoterSettings(business)
    const next = raisedPrices(cfg, types, 5)
    expect(next.cfg.m2Precio).toBe(1050)
    expect(next.cfg.hoja).toBe(cfg.hoja)
    expect(next.types.closet.lista).toBe(6300)
    expect(next.types.tv.lista).toBe(0)
    expect(next.types.closet.h).toBe(types.closet.h)
  })
  it('junta todo por mueble', () => {
    const rows = coach(business, [quote('accepted'), quote('rejected', 'Precio')], [])
    expect(rows[0]).toMatchObject({ key: 'closet', name: 'Closet' })
    expect(rows[0].win?.sent).toBe(2)
  })
})
