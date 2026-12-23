import { beforeEach, expect, it } from 'vitest'
import { cambioDeHojas, cuantas } from '../ui/cortes/Hojas'
import { newMaterial, newPiece, newProject, planSct, quoteProject, stockDe, pricesOf } from './cutProject'
import { db } from './db'
import { applyOffcutPlan, listOffcuts, planWithOffcuts, saveOffcuts, setOffcutVeta, usableRests } from './offcuts'
import { createBusiness } from './business'
import { quoterSettings } from './quoter'

let id = ''
beforeEach(async () => { await db.business.clear(); id = (await createBusiness({ name: 'Taller' })).id })
const lee = async () => listOffcuts((await db.business.get(id))!)
const pieza = (l: number, a: number, q = 1) => ({ n: 'Puerta', l, a, q })
const roble = { kind: 'tablero' as const, esp: 15 }

it('un sobrante con veta se guarda sin voltear y no recibe una puerta atravesada', async () => {
  // Queda un hueco de 700 a lo largo de la hoja (con la veta) por 1220.
  const [r] = usableRests([{ w: 700, h: 1220 }], true)
  expect(r).toEqual({ l: 700, a: 1220, veta: true })
  await saveOffcuts(id, [{ ...r, ...roble, color: 'Roble' }])
  const [o] = await lee()
  expect(o).toMatchObject({ l: 700, a: 1220, veta: true })
  // La puerta de 1200 a lo largo de la veta no cabe; una de 690 sí, y su sobrante guarda la misma veta.
  expect(planWithOffcuts([pieza(1200, 600)], [o], roble, { fixed: true }).used).toEqual([])
  const p = planWithOffcuts([pieza(690, 600)], [o], roble, { fixed: true })
  expect(p.fits).toBe(true)
  expect(p.leftovers.map(({ l, a, veta }) => ({ l, a, veta }))).toEqual([{ l: 700, a: 618, veta: true }])
  await applyOffcutPlan(id, p, 'Buró')
  expect((await lee()).map(({ l, a, veta }) => ({ l, a, veta }))).toEqual([{ l: 700, a: 618, veta: true }])
  // Sin veta se puede girar.
  expect(planWithOffcuts([pieza(1200, 600)], [o], roble).fits).toBe(true)
})

it('el que no dice por dónde le corre la veta se pregunta antes de usarse, y la respuesta se queda guardada', async () => {
  await saveOffcuts(id, [{ l: 1220, a: 700, ...roble, color: 'Roble' }])
  const de = async () => planWithOffcuts([pieza(1200, 600)], await lee(), roble, { fixed: true })
  expect(await de()).toMatchObject({ fits: false, used: [], candidates: 1, dudosos: [{ l: 1220 }] })
  const [o] = await lee()
  await setOffcutVeta(id, o.id, false)
  expect(await lee()).toMatchObject([{ id: o.id, l: 700, a: 1220, veta: true }])
  expect(await de()).toMatchObject({ fits: false, dudosos: [] })
  await setOffcutVeta(id, o.id, true)
  expect(await de()).toMatchObject({ fits: true, dudosos: [] })
})

const cfg = async () => quoterSettings((await db.business.get(id))!).cfg
it('la lista de cortes guarda la veta de los retazos y no mete los que están en duda', async () => {
  const c = await cfg(), m = { ...newMaterial(c), l: 2440, a: 1220, veta: true }
  const p = { ...newProject(c), materials: [m], pieces: [newPiece(m.id, { name: 'Entrepaño', l: 868, a: 580, qty: 4, fiel: true })] }
  const de = (x: typeof p) => quoteProject(x, pricesOf({}), 2, 0).plans[0]
  expect(de(p).offcuts[0]).toEqual({ w: 700, h: 1220 })
  const con = { ...m, stock: [{ l: 1220, a: 700, q: 1, duda: true as const }, { l: 900, a: 600, q: 1 }] }
  expect(stockDe(con)).toEqual([{ l: 900, a: 600, q: 1 }])
  expect(stockDe({ ...con, veta: false })).toHaveLength(2)
})

it('el archivo de SketchCut lleva solo las hojas nuevas, y cada retazo va aparte con su medida', async () => {
  const c = await cfg(), m = { ...newMaterial(c), l: 2440, a: 1220, stock: [{ l: 1800, a: 450, q: 2 }] }
  const p = { ...newProject(c), materials: [m], pieces: [newPiece(m.id, { name: 'Repisa', l: 1790, a: 440, qty: 2 }), newPiece(m.id, { name: 'Costado', l: 2400, a: 1200, qty: 2 })] }
  const pl = quoteProject(p, pricesOf({}), 2, 0).plans[0]
  expect([pl.sheets, pl.stockUsed]).toEqual([2, 2])
  const f = planSct(pl, 0, 'lista')
  expect(f.map((x) => [x.name, x.text.split('\n')[2]])).toEqual([['lista.sct', '2440X1220_2'], ['lista-retazo-1-180x45cm.sct', '1800X450_1'], ['lista-retazo-2-180x45cm.sct', '1800X450_1']])
  expect(f[0].text).toContain('2400X1200X2')
  expect(f[0].text).not.toContain('1790X440')
  expect(f[1].text).toContain('1790X440X1')
})

it('al mover una pieza se cuentan las hojas y aparte los retazos', () => {
  const s = (n: number, r: number) => cuantas({ sheets: [...Array.from({ length: n }, () => ({})), ...Array.from({ length: r }, () => ({ size: { l: 1, a: 1 } }))] as never })
  expect(cambioDeHojas(s(7, 2), s(8, 2))).toBe(' Ahora son 8 hojas y 2 retazos, una hoja más.')
  expect(cambioDeHojas(s(8, 2), s(8, 1))).toBe(' Ahora son 8 hojas y 1 retazo.')
  expect(cambioDeHojas(s(2, 0), s(1, 0))).toBe(' Ahora es 1 hoja, una hoja menos.')
  expect(cambioDeHojas(s(2, 1), s(2, 1))).toBe('')
})
