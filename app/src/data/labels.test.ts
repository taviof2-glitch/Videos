import { describe, expect, it } from 'vitest'
import { cutSizeOf } from './carpentry'
import type { BPiece } from './bases'
import { expandLabels, labelsPdf } from './labels'
import { pieceCodes } from './sheetPlan'

const pieces: BPiece[] = [{ n: 'Costado', l: 720, a: 560, q: 2, e: 'GG--' }, { n: 'Repisa', l: 764.5, a: 540, q: 1, e: 'D---' }, { n: 'Fondo', l: 700, a: 500, q: 1, e: '----', mdf: true }]
const texto = (b: Uint8Array) => new TextDecoder('latin1').decode(b)

describe('etiquetas de las piezas', () => {
  it('la medida final es la del corte: el canto no se descuenta', () => {
    for (const l of expandLabels(pieces)) expect(l.corte).toEqual({ l: l.l, a: l.a })
    const pdf = texto(labelsPdf(pieces, 'Closet'))
    for (const p of pieces) { expect(pdf).toContain(`Final ${p.l} x ${p.a} mm`); expect(pdf).toContain(`Corte ${p.l} x ${p.a} mm`) }
  })
  it('si alguien pide descontar el canto, la de corte sale más chica y la final no cambia', () => {
    const canto = { d: 0.5, g: 2, descontar: true }, [a] = expandLabels(pieces, canto)
    expect([a.l, a.a]).toEqual([720, 560])
    expect(a.corte).toEqual(cutSizeOf(pieces[0], canto))
    expect(a.corte).not.toEqual({ l: 720, a: 560 })
  })
  it('trae la letra de la pieza, la misma de la lista, y su hoja si se sabe', () => {
    const codes = pieceCodes(pieces), l = expandLabels(pieces)
    expect(l.map((x) => x.code)).toEqual([codes[0], codes[0], codes[1], codes[2]])
    const pdf = texto(labelsPdf(pieces, 'Closet', { hojas: new Map([[1, 'Hoja 1'], [4, 'Fondo 1']]) }))
    expect(pdf).toContain('A   #1/4   Hoja 1')
    expect(pdf).toContain('C   #4/4   Fondo 1')
  })
  it('ninguna etiqueta se parte entre dos páginas', () => {
    const muchas = texto(labelsPdf([{ n: 'Repisa', l: 800, a: 500, q: 80, e: '----' }], 'Closet'))
    const paginas = muchas.split('endstream').slice(0, -1).filter((p) => p.includes('Repisa'))
    expect(paginas.length).toBeGreaterThan(2)
    for (const p of paginas) expect(p.match(/Final/g)!.length).toBe(p.match(/Cantos/g)!.length)
  })
})
