import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAT_MAX, loadAct, loadChat, loadPlatica, saveAct, saveChat, savePlatica, type Platica } from './chatKeep'

describe('plática del asistente guardada', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })
  it('sigue ahí al volver a abrir', () => {
    saveChat('b1', [{ role: 'user', content: 'hola' }, { role: 'assistant', content: 'qué tal' }])
    expect(loadChat('b1')).toHaveLength(2)
    expect(loadChat('b2')).toEqual([])
  })
  it('guarda solo lo último', () => {
    saveChat('b1', Array.from({ length: CHAT_MAX + 10 }, (_, i) => ({ role: 'user' as const, content: String(i) })))
    const got = loadChat('b1')
    expect(got).toHaveLength(CHAT_MAX)
    expect(got[got.length - 1].content).toBe(String(CHAT_MAX + 9))
  })
  it('se olvida a los 3 días y al empezar conversación nueva', () => {
    saveChat('b1', [{ role: 'user', content: 'hola' }], 1_000)
    expect(loadChat('b1', 1_000 + 4 * 86_400_000)).toEqual([])
    saveChat('b1', [{ role: 'user', content: 'hola' }])
    saveChat('b1', [])
    expect(loadChat('b1')).toEqual([])
  })
  it('ignora basura', () => {
    localStorage.setItem('houselite-asistente-b1', JSON.stringify({ at: Date.now(), m: [{ role: 'x', content: 1 }, { role: 'user', content: 'ok' }] }))
    expect(loadChat('b1')).toEqual([{ role: 'user', content: 'ok' }])
  })
  it('la tarjeta por confirmar vuelve, pero no después de 2 horas', () => {
    saveAct('b1', { type: 'gasto', monto: 300 }, 1000)
    expect(loadAct<{ type: string }>('b1', 1000 + 3_600_000)?.type).toBe('gasto')
    expect(loadAct('b1', 1000 + 3 * 3_600_000)).toBeUndefined()
    saveAct('b1', undefined)
    expect(loadAct('b1', 1000)).toBeUndefined()
  })
  const platica = (): Platica => ({
    hilo: { hilo: [{ role: 'user', content: [{ type: 'text', text: 'hola' }] }], pv: 'a91c', dia: '2026-12-23', claves: 'c', resumen: 'r' },
    lote: { v: 1, id: 'l1', businessId: 'b1', at: '', desde: 1, pasos: [{ id: 'a1' } as never] }, hechos: ['a1 guardado'], quitados: [],
  })
  it('el hilo, las tarjetas y lo que falta avisar vuelven juntos, y se olvidan al día siguiente', () => {
    expect(savePlatica('b1', platica(), 1_000)).toBe(true)
    expect(loadPlatica('b1', 2_000)).toEqual(platica())
    expect(loadPlatica('b1-beto', 2_000)).toEqual({ hechos: [], quitados: [] })
    expect(loadPlatica('b1', 1_000 + 25 * 3_600_000).hilo).toBeUndefined()
    savePlatica('b1', { hechos: [], quitados: [] })
    expect(localStorage.getItem('houselite-asistente-v2-b1')).toBeNull()
  })
  it('sin espacio para el hilo guarda las tarjetas; si ni eso cabe, lo dice', () => {
    const real = localStorage.setItem
    let tope = 300
    localStorage.setItem = (k, v) => { if (v.length > tope) throw new Error('lleno'); real(k, v) }
    const p = platica(); p.hilo!.resumen = 'x'.repeat(500)
    expect(savePlatica('b1', p)).toBe(true)
    expect(loadPlatica('b1')).toMatchObject({ lote: { id: 'l1' }, hechos: ['a1 guardado'] })
    expect(loadPlatica('b1').hilo).toBeUndefined()
    tope = 10
    expect(savePlatica('b1', p)).toBe(false)
  })
  it('una plática dañada no tira la pantalla', () => {
    localStorage.setItem('houselite-asistente-v2-b1', JSON.stringify({ at: Date.now(), hilo: { hilo: 'x' }, lote: { v: 9 }, hechos: [1, 'ok'] }))
    expect(loadPlatica('b1')).toEqual({ hechos: ['ok'], quitados: [] })
  })
})
