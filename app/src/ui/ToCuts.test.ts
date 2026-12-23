import { beforeEach, describe, expect, it, vi } from 'vitest'
import { putCutReturn, takeCutInbox, takeCutReturn, volverACotizar } from './ToCuts'

beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }) })
const plan = { at: 'x', tablero: { sig: 's', plan: { sheets: [] } } } as never

describe('ida y vuelta entre la cotización y la Lista de cortes', () => {
  it('las piezas llegan con su acomodo y se leen una sola vez', () => {
    const x = { title: 'Clóset', pieces: [{ n: 'Lateral', l: 700, a: 560, q: 2, e: '----' }], plan, volver: '/cotizador' }
    localStorage.setItem('houselite-cut-inbox', JSON.stringify(x))
    expect(takeCutInbox()).toEqual(x)
    expect(takeCutInbox()).toBeNull()
  })
  it('lo que mandaba la versión anterior (sin acomodo) también se abre', () => {
    localStorage.setItem('houselite-cut-inbox', JSON.stringify({ title: 'T', pieces: [{ n: 'A', l: 1, a: 1, q: 1, e: '----' }] }))
    expect(takeCutInbox()?.plan).toBeUndefined()
  })
  it('un dato roto o sin piezas no abre nada', () => {
    localStorage.setItem('houselite-cut-inbox', '{mal'); expect(takeCutInbox()).toBeNull()
    localStorage.setItem('houselite-cut-inbox', '{"pieces":[]}'); expect(takeCutInbox()).toBeNull()
  })
  it('el acomodo regresa solo a la pantalla que lo mandó', () => {
    putCutReturn({ volver: '/cotizador', plan }); expect(takeCutReturn('/otra')).toBeNull()
    putCutReturn({ volver: '/cotizador', plan }); expect(takeCutReturn('/cotizador')).toEqual(plan)
    expect(takeCutReturn('/cotizador')).toBeNull()
  })
  it('una guardada sin cambios regresa a ella misma, y otra pantalla no se lleva su acomodo', () => {
    expect([volverACotizar('q1'), volverACotizar('q1', true), volverACotizar()]).toEqual(['/cotizador?q=q1', '/cotizador', '/cotizador'])
    putCutReturn({ volver: volverACotizar('q1'), plan })
    expect(takeCutReturn('/cotizador')).toBeNull()
    expect(takeCutReturn('/cotizador?q=q1')).toEqual(plan)
  })
})
