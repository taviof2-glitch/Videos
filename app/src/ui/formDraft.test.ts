import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFormDraft, loadFormDraft, pick, saveFormDraft } from './formDraft'

describe('borrador de venta y gasto', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })

  it('guarda y recupera lo que llevabas', () => {
    saveFormDraft('venta', 'b1', { amount: '350', credit: true })
    const d = loadFormDraft('venta', 'b1')
    expect(pick(d, 'amount', '')).toBe('350')
    expect(pick(d, 'credit', false)).toBe(true)
  })

  it('no mezcla negocios ni formularios', () => {
    saveFormDraft('venta', 'b1', { amount: '350' })
    expect(loadFormDraft('venta', 'b2')).toEqual({})
    expect(loadFormDraft('gasto', 'b1')).toEqual({})
  })

  it('caduca a las 12 horas', () => {
    saveFormDraft('gasto', 'b1', { amount: '90' }, 1_000)
    expect(pick(loadFormDraft('gasto', 'b1', 1_000 + 11 * 3_600_000), 'amount', '')).toBe('90')
    expect(loadFormDraft('gasto', 'b1', 1_000 + 13 * 3_600_000)).toEqual({})
  })

  it('se borra al guardar', () => {
    saveFormDraft('venta', 'b1', { amount: '350' })
    clearFormDraft('venta', 'b1')
    expect(loadFormDraft('venta', 'b1')).toEqual({})
  })

  it('ignora basura guardada', () => {
    localStorage.setItem('houselite-borrador-venta-b1', '{mal')
    expect(loadFormDraft('venta', 'b1')).toEqual({})
  })
})
