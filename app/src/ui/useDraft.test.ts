import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readDraft, writeDraft } from './useDraft'

describe('borrador de las herramientas', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })

  it('recuerda lo capturado y no mezcla negocios ni herramientas', () => {
    writeDraft('b1', 'visita', { kind: 'closet', values: { largo: '345' } })
    expect(readDraft('b1', 'visita', { kind: 'cocina', values: {} })).toEqual({ kind: 'closet', values: { largo: '345' } })
    expect(readDraft('b2', 'visita', 'nada')).toBe('nada')
    expect(readDraft('b1', 'canto', 'nada')).toBe('nada')
  })

  it('«Limpiar» borra lo guardado', () => {
    writeDraft('b1', 'barras', [{ largo: '900', cant: '4' }])
    writeDraft('b1', 'barras', undefined)
    expect(readDraft('b1', 'barras', [])).toEqual([])
  })

  it('si lo guardado está dañado o es de otra forma, empieza de nuevo', () => {
    localStorage.setItem('houselite-draft:b1:barras', '{mal')
    expect(readDraft('b1', 'barras', [])).toEqual([])
    writeDraft('b1', 'barras', { viejo: true })
    expect(readDraft('b1', 'barras', [{ largo: '', cant: '1' }])).toEqual([{ largo: '', cant: '1' }])
  })

  it('sin almacenamiento (modo privado) no truena', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } })
    expect(() => writeDraft('b1', 'x', 1)).not.toThrow()
    expect(readDraft('b1', 'x', 7)).toBe(7)
  })
})
