import { describe, expect, it } from 'vitest'
import { expandLabels } from './labels'
import { avanceTaller } from './pasoTaller'
import type { JobStage, QuoteJob } from './types'
import type { AssemblyStep } from './workshop'

const units = expandLabels([{ n: 'Lateral', l: 720, a: 560, q: 2, e: 'D---' }, { n: 'Amarre', l: 500, a: 100, q: 1, e: '----' }, { n: 'Fondo', l: 700, a: 500, q: 1, e: '----', mdf: true }])
const pasos = ['Revisa', 'Arma', 'Revisión final'].map((title): AssemblyStep => ({ title, text: '', pieces: [], hardware: [] }))
const job = (stage: JobStage, x: Partial<QuoteJob> = {}) => ({ stage, ...x }) as QuoteJob
const con = (st: Record<number, number>) => ({ pieceState: Object.fromEntries(Object.entries(st)) })

describe('qué toca en el taller', () => {
  it('va en orden: cortar, pegar canto solo a las que llevan, armar y entregar', () => {
    const a = avanceTaller(job('corte'), units, pasos)
    expect(a.ahora).toBe('cortar'); expect(a.cortar.faltan).toEqual([1, 2, 3, 4]); expect(a.enchapar.total).toBe(2)
    const b = avanceTaller(job('corte', con({ 1: 1, 2: 1, 3: 1, 4: 1 })), units, pasos)
    expect(b.ahora).toBe('enchapar'); expect(b.enchapar.grupos).toHaveLength(1); expect(b.enchapar.grupos[0]).toMatchObject({ nos: [1, 2], listas: [1, 2], hechas: 0 })
    const c = avanceTaller(job('corte', con({ 1: 2, 2: 2, 3: 1, 4: 1 })), units, pasos)
    expect(c.ahora).toBe('armar'); expect(c.armar).toEqual({ total: 3, hechas: 0, i: 0 })
    expect(avanceTaller(job('armado', { ...con({ 1: 2 }), assemblyDone: [0, 2] }), units, pasos).armar.i).toBe(1)
    expect(avanceTaller(job('armado', { assemblyDone: [0, 1, 2] }), units, pasos).ahora).toBe('entregar')
  })
  it('una obra que ya va en armado no pide cortes que nadie marcó', () => {
    expect(avanceTaller(job('armado'), units, pasos).ahora).toBe('armar')
    expect(avanceTaller(job('listo'), units, pasos).ahora).toBe('entregar')
  })
  it('se puede pegar canto a lo ya cortado aunque falten piezas', () => {
    expect(avanceTaller(job('corte', con({ 2: 1 })), units, pasos).enchapar.grupos[0].listas).toEqual([2])
  })
})
