import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { createContact } from './contacts'
import { startJob, updateJob } from './jobs'
import { listMaterials, saveMaterial } from './materials'
import { applyMaterialUse, autoUseOnCut, boardColor, cutNote, findMaterial, matchMaterial, materialShortage, needsChoice, planMaterialUse, undoMaterialUse, materialUseCost } from './materialUse'
import { saveQuoterQuote } from './quoter'
import { materialNeeds } from './materialNeeds'
import { purchaseList } from './purchaseList'
import { createQuote, getQuote } from './quotes'
import { setQuoteColor } from './swatches'
import type { Business } from './types'

let biz: Business
const tv = { type: 'tv', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv }
const fresh = async () => (await db.business.get(biz.id))!

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'Taller' })
})

describe('material de una obra', () => {
  it('encuentra el material del taller por nombre', async () => {
    const list = [
      { id: 'a', name: 'Hoja de melamina blanca 15 mm', unit: 'hojas', stock: 5, prices: [] },
      { id: 'b', name: 'Hoja de fondo 3 mm', unit: 'hojas', stock: 2, prices: [] },
      { id: 'c', name: 'Bisagra cierre suave', unit: 'piezas', stock: 20, prices: [] },
    ]
    expect(matchMaterial('Hoja de melamina de 15 mm (2.44 × 1.22 m)', list)).toBe('a')
    expect(matchMaterial('Hoja de fondo de 3 mm (2.44 × 1.22 m)', list)).toBe('b')
    expect(matchMaterial('Bisagras', list)).toBe('c')
    expect(matchMaterial('Correderas', list)).toBe('')
  })

  it('en tableros el color manda: nogal no se cuenta como blanca', () => {
    const blanca = { id: 'a', name: 'Hoja de melamina blanca 15 mm', unit: 'hojas', stock: 1, prices: [] }
    const nogal = { id: 'n', name: 'Hoja de melamina nogal 15 mm', unit: 'hojas', stock: 4, prices: [] }
    expect(matchMaterial('Hoja de melamina nogal 15 mm', [blanca, nogal])).toBe('n')
    expect(matchMaterial('Melamina Nogal (15 mm)', [blanca, nogal])).toBe('n')
    expect(matchMaterial('Hoja de melamina blanco de 15 mm', [nogal, blanca])).toBe('a')
    // Un color que no hay en el taller no se cambia por otro.
    expect(matchMaterial('Hoja de melamina gris 15 mm', [blanca, nogal])).toBe('')
    expect(matchMaterial('Hoja de melamina nogal 15 mm', [blanca])).toBe('')
    // Sin color en el renglón: con un solo tablero es ese; con varios colores no se adivina.
    expect(matchMaterial('Hoja de melamina de 15 mm (2.44 × 1.22 m)', [nogal])).toBe('n')
    expect(matchMaterial('Hoja de melamina de 15 mm (2.44 × 1.22 m)', [blanca, nogal])).toBe('')
    expect(needsChoice('Hoja de melamina de 15 mm (2.44 × 1.22 m)', [blanca, nogal])).toBe(true)
    // Si hay uno sin color, ese es el de siempre.
    const lisa = { id: 'l', name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 2, prices: [] }
    expect(matchMaterial('Hoja de melamina de 15 mm (2.44 × 1.22 m)', [blanca, lisa, nogal])).toBe('l')
    // Los herrajes siguen como antes: no llevan color.
    expect(matchMaterial('Tubo para colgar', [{ id: 't', name: 'Tubo para closet', unit: 'metros', stock: 6, prices: [] }])).toBe('t')
  })

  it('si el taller lo cuenta en otra unidad no se descuenta (8 piezas no son 8 cajas)', async () => {
    const cajas = await saveMaterial(biz.id, { name: 'Bisagras', unit: 'cajas', stock: 2 })
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const q = await createQuote(biz.id, { title: 'Closet', contactId: ana.id, validUntil: '2027-01-01', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 100000 }] })
    await startJob(q.id)
    await updateJob(q.id, { materialList: [{ name: 'Bisagras', qty: 8, unit: 'piezas' }] })
    expect(materialShortage(await fresh(), (await getQuote(q.id))!)).toEqual([])
    const cut = await autoUseOnCut(biz.id, q.id)
    expect(cut).toMatchObject({ used: [], skipped: [{ name: 'Bisagras', qty: 8, why: 'unidad' }] })
    expect(cutNote(cut)).toMatchObject({ ok: false, text: 'No se descontó: 8 bisagras (el taller lo cuenta en otra unidad).' })
    expect((await getQuote(q.id))!.job!.materialUse).toBeUndefined()
    const use = await applyMaterialUse(biz.id, q.id, [{ name: 'Bisagras', qty: 8, unit: 'piezas', materialId: cajas.id }], [])
    expect(use.lines).toEqual([])
    expect(listMaterials(await fresh())[0].stock).toBe(2)
  })

  it('descuenta lo del despiece, deja retazos y se puede deshacer', async () => {
    const mel = await saveMaterial(biz.id, { name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 5, prices: [{ supplier: 'López', priceCents: 90000 }] })
    const bis = await saveMaterial(biz.id, { name: 'Bisagras', unit: 'piezas', stock: 3, prices: [] })
    const q = await saveQuoterQuote(await fresh(), tv, { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' })
    await startJob(q.id)
    const plan = planMaterialUse(await fresh(), (await getQuote(q.id))!)!
    const sheets = plan.lines.find((l) => l.name.startsWith('Hoja de melamina'))!
    expect(sheets).toMatchObject({ qty: 2, materialId: mel.id })
    expect(plan.lines.find((l) => l.name === 'Bisagras')).toMatchObject({ qty: 4, materialId: bis.id })
    for (const o of plan.offcuts) expect(o.a).toBeGreaterThanOrEqual(150)

    const use = await applyMaterialUse(biz.id, q.id, plan.lines, plan.offcuts)
    let list = listMaterials(await fresh())
    expect(list.find((m) => m.id === mel.id)!.stock).toBe(3)
    expect(list.find((m) => m.id === bis.id)!.stock).toBe(0) // no baja de cero
    expect(materialUseCost(use)).toBe(180000)
    expect((await fresh()).offcuts?.length).toBe(plan.offcuts.length)
    await expect(applyMaterialUse(biz.id, q.id, plan.lines, [])).rejects.toThrow(/ya se descontó/)

    await undoMaterialUse(biz.id, q.id)
    list = listMaterials(await fresh())
    expect(list.find((m) => m.id === mel.id)!.stock).toBe(5)
    expect(list.find((m) => m.id === bis.id)!.stock).toBe(3)
    expect((await fresh()).offcuts ?? []).toEqual([])
    expect((await getQuote(q.id))!.job!.materialUse).toBeUndefined()
  })

  it('si la obra no se puede marcar, el material no se queda descontado', async () => {
    const mel = await saveMaterial(biz.id, { name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 5 })
    // Un movimiento con obra que no es venta: se encuentra, pero no se puede guardar la marca.
    const now = new Date().toISOString()
    await db.txn.add({ id: 'raro', businessId: biz.id, type: 'expense', amountCents: 100, concept: 'Raro', date: now, paymentMethod: 'cash', status: 'paid', createdAt: now, updatedAt: now, job: { stage: 'corte', stageAt: now, startedAt: now } })
    await expect(applyMaterialUse(biz.id, 'raro', [{ name: mel.name, qty: 2, unit: 'hojas', materialId: mel.id }], [{ l: 800, a: 400, esp: 15, color: '', kind: 'tablero' }])).rejects.toThrow()
    expect(listMaterials(await fresh())[0].stock).toBe(5)
    expect((await fresh()).offcuts ?? []).toEqual([])
  })

  describe('con la melamina en dos colores', () => {
    let blanca: string, nogal: string, id: string
    const stock = async (m: string) => listMaterials(await fresh()).find((x) => x.id === m)!.stock
    const job = async () => (await getQuote(id))!
    const need = async () => (await materialNeeds(await fresh())).lines.filter((l) => l.name.startsWith('Hoja de melamina'))
    beforeEach(async () => {
      blanca = (await saveMaterial(biz.id, { name: 'Hoja de melamina blanca 15 mm', unit: 'hojas', stock: 10 })).id
      nogal = (await saveMaterial(biz.id, { name: 'Hoja de melamina nogal 15 mm', unit: 'hojas', stock: 10 })).id
      await saveMaterial(biz.id, { name: 'Bisagras', unit: 'piezas', stock: 20 })
      const q = await saveQuoterQuote(await fresh(), tv, { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' })
      id = q.id
      await startJob(id)
    })

    it('usa el color de la cotización: avisa, compra y descuenta de esa hoja', async () => {
      await setQuoteColor(id, 'Nogal')
      expect(materialShortage(await fresh(), await job()).some((x) => x.name.includes('melamina'))).toBe(false)
      expect(await need()).toMatchObject([{ materialId: nogal, need: 2, have: 10, short: 0 }])
      const cut = await autoUseOnCut(biz.id, id)
      expect(cut!.used).toContainEqual(expect.objectContaining({ materialId: nogal, qty: 2 }))
      expect([await stock(blanca), await stock(nogal)]).toEqual([10, 8])
    })

    it('sin color no descuenta nada ni marca la obra, y dice que falta elegirlo', async () => {
      expect(materialShortage(await fresh(), await job()).filter((x) => x.name.includes('melamina'))).toMatchObject([{ choose: true, missing: false, need: 2 }])
      const n = await materialNeeds(await fresh())
      expect(n.lines.find((l) => l.choose)).toMatchObject({ need: 2, short: 0, materialId: '', choose: { id, kind: 'obra' } })
      expect(n.unknown.some((l) => l.name.includes('melamina'))).toBe(false)
      expect(n.jobs[0].ready).toBe(false)
      expect((await purchaseList(await fresh())).some((l) => l.name.includes('melamina'))).toBe(false)
      const note = cutNote(await autoUseOnCut(biz.id, id))
      expect(note).toMatchObject({ ok: false, choose: true })
      expect(note!.text).toMatch(/Falta elegir el color: 2 hojas de melamina/)
      expect((await job()).job!.materialUse).toBeUndefined()
      expect([await stock(blanca), await stock(nogal)]).toEqual([10, 10])
      // Escogido después, se descuenta completo (también lo de la lista editada, sin material fijo).
      await updateJob(id, { materialList: [{ name: 'Hoja de melamina de 15 mm', qty: 3, unit: 'hojas' }] })
      await setQuoteColor(id, 'Blanco')
      expect(planMaterialUse(await fresh(), await job())!.lines).toMatchObject([{ qty: 3, materialId: blanca }])
      await autoUseOnCut(biz.id, id)
      expect(await stock(blanca)).toBe(7)
    })

    it('un color que no hay se compra con su color; al cortar queda anotado que no se descontó', async () => {
      await setQuoteColor(id, 'Gris Oxford')
      expect(await need()).toMatchObject([{ name: expect.stringMatching(/color Gris Oxford$/), short: 2, materialId: '' }])
      const note = cutNote(await autoUseOnCut(biz.id, id))
      expect(note!.ok).toBe(false)
      expect(note!.text).toMatch(/No se descontó: .*2 hojas de melamina.*color Gris Oxford/)
      expect((await job()).job!.materialUse!.skipped).toContainEqual(expect.objectContaining({ qty: 2, why: 'falta' }))
      expect([await stock(blanca), await stock(nogal)]).toEqual([10, 10])
    })

    it('un color parecido no se toma: Gris Oxford no descuenta la gris claro, pide elegir', async () => {
      const claro = (await saveMaterial(biz.id, { name: 'Hoja de melamina gris claro 15 mm', unit: 'hojas', stock: 10 })).id
      await setQuoteColor(id, 'Gris Oxford')
      expect(materialShortage(await fresh(), await job()).filter((x) => x.name.includes('melamina'))).toMatchObject([{ choose: true, need: 2 }])
      expect(cutNote(await autoUseOnCut(biz.id, id))).toMatchObject({ ok: false, choose: true })
      expect(await stock(claro)).toBe(10)
      expect((await job()).job!.materialUse).toBeUndefined()
    })

    it.each(['Por definir', 'El cliente lo escoge', 'Pendiente', 'No sé', 'Nogal por confirmar'])('«%s» no es un color: pide elegirlo y no descuenta nada', async (color) => {
      await setQuoteColor(id, color)
      const cut = await autoUseOnCut(biz.id, id)
      expect(cut).toMatchObject({ used: [], choose: [{ name: expect.not.stringContaining('color') }] })
      expect((await job()).job!.materialUse).toBeUndefined()
      expect([await stock(blanca), await stock(nogal)]).toEqual([10, 10])
      expect(await need()).toMatchObject([{ short: 0, choose: { id } }])
    })

    it('si no alcanza descuenta lo que hay y dice cuánto faltó', async () => {
      await setQuoteColor(id, 'nogal')
      await saveMaterial(biz.id, { id: nogal, name: 'Hoja de melamina nogal 15 mm', unit: 'hojas', stock: 1 })
      const cut = await autoUseOnCut(biz.id, id)
      expect(cut!.skipped).toContainEqual(expect.objectContaining({ name: 'Hoja de melamina nogal 15 mm', qty: 1, why: 'poco' }))
      expect(await stock(nogal)).toBe(0)
    })
  })

  it('dos colores que solo comparten una palabra no son el mismo; si uno contiene al otro, sí', () => {
    const m = (id: string, name: string) => ({ id, name, unit: 'hojas', stock: 1, prices: [] })
    const hoja = 'Hoja de melamina de 15 mm'
    const claro = m('c', 'Melamina gris claro 15 mm')
    expect(findMaterial(hoja, [claro, m('b', 'Melamina blanca 15 mm')], 'Gris Oxford')).toEqual({ id: '', among: ['c'] })
    expect(findMaterial('Hoja de melamina gris oxford 15 mm', [claro])).toEqual({ id: '', among: ['c'] })
    expect(needsChoice(hoja, [m('r', 'Melamina roble claro 15 mm')], 'Roble Merida')).toBe(true)
    expect(needsChoice(hoja, [m('t', 'Melamina nogal tzalam 15 mm'), m('n', 'Melamina nogal neo mate 15 mm')], 'Nogal')).toBe(true)
    expect(matchMaterial(hoja, [claro, m('o', 'Melamina gris oxford 15 mm')], 'Gris Oxford')).toBe('o')
    expect(matchMaterial(hoja, [m('t', 'Melamina nogal tzalam 15 mm')], 'Nogal')).toBe('t')
    expect(matchMaterial(hoja, [m('n', 'Melamina negra 15 mm')], 'Negro mate')).toBe('n')
    expect(matchMaterial(hoja, [m('n', 'Melamina nogal 15 mm')], 'Nogal (lo escogió el cliente)')).toBe('n')
    // Al fondo no lo detiene un color parecido ni uno sin decidir.
    for (const c of ['Gris Oxford', 'Por definir']) expect(matchMaterial('Hoja de fondo de 3 mm', [m('f', 'Fondo gris claro 3 mm')], c)).toBe('f')
  })

  it('los retazos se proponen del color de la hoja elegida, no «Blanco»', () => {
    const m = (id: string, name: string) => ({ id, name, unit: 'hojas', stock: 1, prices: [] })
    const list = [m('n', 'Hoja de melamina nogal tzalam 15 mm'), m('b', 'Hoja de melamina blanca 15 mm'), m('l', 'Hoja de melamina 15 mm'), m('f', 'Fondo blanco 3 mm')]
    const hoja = (materialId: string) => [{ name: 'Hoja de melamina de 15 mm', materialId }, { name: 'Hoja de fondo de 3 mm', materialId: 'f' }]
    expect(boardColor(hoja('n'), list)).toBe('Nogal tzalam')
    expect(boardColor(hoja('b'), list, 'Nogal')).toBe('Blanca')
    expect(boardColor(hoja('l'), list, 'Gris Oxford')).toBe('Gris Oxford')
    expect(boardColor(hoja(''), list)).toBe('')
    expect(boardColor(hoja(''), list, 'Por definir')).toBe('')
    expect(boardColor([...hoja('n'), ...hoja('b')], list)).toBe('')
  })

  it('el color se compara por su tono, no por el acabado, y si dos empatan se elige', () => {
    const m = (id: string, name: string) => ({ id, name, unit: 'hojas', stock: 1, prices: [] })
    const hoja = 'Hoja de melamina de 15 mm'
    expect(matchMaterial(hoja, [m('b', 'Melamina blanca mate 15 mm'), m('n', 'Melamina nogal 15 mm')], 'Nogal mate')).toBe('n')
    const dos = [m('t', 'Melamina nogal tzalam 15 mm'), m('o', 'Melamina nogal neo 15 mm')]
    expect(matchMaterial(hoja, dos, 'Nogal Tzalam')).toBe('t')
    expect(needsChoice(hoja, dos, 'Nogal')).toBe(true)
    // El fondo suele ir de otro color: el de la cotización solo da preferencia.
    expect(matchMaterial('Hoja de fondo de 3 mm', [m('f', 'Fondo blanco 3 mm')], 'Nogal')).toBe('f')
    // Un renglón que dice su color no toma el de la cotización.
    expect(matchMaterial('Melamina blanca (15 mm)', [m('b', 'Melamina blanca 15 mm'), m('n', 'Melamina nogal 15 mm')], 'Nogal')).toBe('b')
  })
})

describe('color de la hoja: acabados, marcas y notas', () => {
  const wm = (id: string, name: string) => ({ id, name, unit: 'hojas', qty: 5 }) as never
  const list = [wm('b', 'Melamina blanca Arauco 15 mm 4x8 pies'), wm('n', 'Melamina nogal Arauco 15 mm 4x8 pies')]
  const pick = (c: string) => findMaterial('Hoja de melamina de 15 mm', list, c)
  it.each([['Nogal mate', 'n'], ['Blanco mate', 'b'], ['Blanco', 'b']])('«%s» toma su hoja aunque el nombre traiga marca y medida', (c, id) => expect(pick(c).id).toBe(id))
  it.each(['Nogal, lo eligieron los dos', 'Nogal, lo escogieron', 'Nogal, confirmó Ana', 'Nogal (no se pinta)', 'Nogal (lo escogió el cliente)'])('«%s» ya está decidido', (c) => expect(pick(c).id).toBe('n'))
  it.each(['Por definir', 'No sé', 'no se sabe', 'Nogal por confirmar', 'que lo escoja el cliente'])('«%s» pide elegir', (c) => expect(pick(c).among).toHaveLength(2))
  it('un gris claro no se toma por gris oscuro', () => {
    expect(findMaterial('Hoja de melamina de 15 mm', [wm('o', 'Melamina gris oscuro 15 mm'), wm('b', 'Melamina blanca 15 mm')], 'Gris claro').id).toBe('')
  })
})
