import { expect, test } from 'vitest'
import { DEFAULT_CONFIG } from './quoter'
import * as workshop from './workshop'
import { proposePieces, shopData } from './workshop'
import type { Business, Quote, QuoteJob } from './types'

const business = { id: 'b', name: 'x' } as unknown as Business
const job = { stage: 'anticipo' } as unknown as QuoteJob

test('una obra sin medidas trae un despiece propuesto por su nombre', () => {
  const d = shopData(undefined, business, job, 'Closet para recámara')
  expect(d.source).toBe('propuesto')
  expect(d.pieces.length).toBeGreaterThan(5)
  expect(d.from).toMatch(/Clóset/)
})

test('por metro lineal: sale del tipo de mueble con sus metros', () => {
  const q = { title: 'Cocina', quoter: { type: 'cocina_inf', q: 2.5 } } as unknown as Quote
  const g = proposePieces(q, 'Cocina', DEFAULT_CONFIG)!
  expect(g.from).toContain('2.5 m')
  expect(g.pieces.length).toBeGreaterThan(5)
})

test('si no se sabe qué mueble es, queda vacío para capturarlo', () => {
  expect(shopData(undefined, business, job, 'Trabajo varios').source).toBe('vacio')
})

test('el despiece guardado manda sobre el calculado', () => {
  const saved = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: 'D---' }]
  const d = shopData(undefined, business, { ...job, pieces: saved } as QuoteJob, 'Closet')
  expect(d.source).toBe('guardado')
  expect(d.pieces).toEqual(saved)
})

test('con retazos escogidos, las piezas que caben salen de ahí y las demás de hojas', () => {
  const pieces = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: 'D---' }, { n: 'Techo', l: 2000, a: 500, q: 1, e: 'D---' }]
  const { cutPlan } = workshop
  const sin = cutPlan(undefined, business, { ...job, pieces } as QuoteJob, 'x')
  expect(sin.sheets.every((s) => !s.offcut)).toBe(true)
  const con = cutPlan(undefined, business, { ...job, pieces, useOffcuts: [{ l: 800, a: 850, kind: 'tablero' }] } as QuoteJob, 'x')
  const off = con.sheets.filter((s) => s.offcut)
  expect(off).toHaveLength(1)
  expect(off[0].steps.map((s) => s.name)).toEqual(['Lateral (1 de 2)', 'Lateral (2 de 2)'])
  expect(off[0].steps.every((s) => s.x + s.w <= off[0].l && s.y + s.h <= off[0].a)).toBe(true)
  expect(con.sheets.filter((s) => !s.offcut).flatMap((s) => s.steps.map((x) => x.name))).toEqual(['Techo'])
  expect(con.sheets.flatMap((s) => s.steps).length).toBe(3)
})

test('los retazos no se refilan: una pieza del tamaño justo del retazo sale de ahí', () => {
  const pieces = [{ n: 'Repisa', l: 800, a: 300, q: 1, e: 'D---' }]
  const con = workshop.cutPlan(undefined, business, { ...job, pieces, useOffcuts: [{ l: 800, a: 300, kind: 'tablero' }] } as QuoteJob, 'x')
  const off = con.sheets.filter((s) => s.offcut)
  expect(off).toHaveLength(1)
  expect(off[0].steps[0]).toMatchObject({ x: 0, y: 0, w: 800, h: 300 })
  expect(off[0].cuts).toHaveLength(0)
  expect(con.sheets.filter((s) => !s.offcut)).toHaveLength(0)
})

test('las piezas se giran para caber en el retazo, salvo que se diga que no', () => {
  const pieces = [{ n: 'Tira', l: 125, a: 300, q: 1, e: '----' }]
  const off = (l: number, a: number, rotate?: boolean) => workshop.cutPlan(undefined, business, { ...job, pieces, rotate, useOffcuts: [{ l, a, kind: 'tablero' }] } as QuoteJob, 'x').sheets.filter((s) => s.offcut)
  expect(off(125, 310)[0].steps[0]).toMatchObject({ w: 300, h: 125 })
  expect(off(310, 125, false)).toHaveLength(0)
  // Sin girar, el largo del retazo es el que se escribió: en uno de 125 × 310 la pieza va como está.
  expect(off(125, 310, false)[0].steps[0]).toMatchObject({ w: 125, h: 300 })
})

test('el despiece de la obra sale tal cual para SketchCut, con un archivo por retazo', () => {
  const pieces = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: 'D---' }, { n: 'Techo', l: 2000, a: 500, q: 1, e: 'D---' }, { n: 'Fondo', l: 680, a: 380, q: 1, e: '----', mdf: true }]
  const [main] = workshop.jobSketchCut(undefined, business, { ...job, pieces } as QuoteJob, 'x')
  expect(main.name).toBe('obra.sct')
  expect(main.text.startsWith('<V3.0>')).toBe(true)
  expect(main.text).toContain('700X400X2')
  expect(main.text).not.toContain('680X380')
  expect(workshop.jobSketchCut(undefined, business, { ...job, pieces } as QuoteJob, 'x', true)[0].text).toContain('680X380X1')
  expect(workshop.jobSketchCut(undefined, business, { ...job, pieces: [pieces[0]] } as QuoteJob, 'x', true)).toEqual([])
  const con = workshop.jobSketchCut(undefined, business, { ...job, pieces, useOffcuts: [{ l: 800, a: 850, kind: 'tablero' }] } as QuoteJob, 'x', false, 'buro')
  expect(con.map((f) => f.name)).toEqual(['buro.sct', 'buro-retazo-1-85x80cm.sct'])
  expect(con[1].text).toContain('850X800_1')
  expect(con[1].text).toContain('700X400X2')
  expect(con[0].text).toContain('2000X500X1')
  expect(con[0].text).not.toContain('700X400')
})
