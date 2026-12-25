// Los accesorios y las jaladeras en el dinero y en el taller: el precio, la obra, «Qué comprar», el armado y los barrenos dicen lo mismo.
import { beforeEach, describe, expect, it } from 'vitest'
import { accDe, ACC_PRECIOS, JALADERAS, type AccPrecio, type Jala } from './accesorios'
import { acomodoDe, buildBase, calcBase, calcBaseOnce, type BaseState } from './bases'
import { createBusiness } from './business'
import { nuevo as sellada, sellarBase } from './carpentry'
import { db } from './db'
import { accsTodos, leaf, split, type Design, type DNode, type Leaf } from './design'
import { jalaEn, piezaDe, quitaAcc, setAcc, setJala, setPuertas, setRepisas } from './designEdit'
import { lugares, mueve, noSeToma } from './designMove'
import { cambiarMueble, leerMueble, vistaPrevia } from './furnitureEdit'
import { listJobs, startJob } from './jobs'
import { quoteItems } from './materialNeeds'
import { costoHora } from './precioMetro'
import { DEFAULT_CONFIG as cfg, DEFAULT_FORM, saveQuoterQuote, type QuoterForm } from './quoter'
import { packBoxes } from './room2'
import { A_DISENO, toDesign } from './toDesign'
import { de, libre, revisa } from './toDesign/revisa.testutil'
import type { Business } from './types'
import { assemblySteps, dejarPiezas, drillPlans, huellaPiezas, obraAvisos, shopData, usarPiezas } from './workshop'

const dis = (root: DNode, x: Partial<Design> = {}): Design => ({ root, zoclo: 0, fondo: true, v: 2, ...x })
const con = (id: string, x: Partial<Leaf> = {}): Leaf => ({ ...leaf(), ...x, id })
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
const gana = 1 + cfg.margen / 100
/** Un mueble con de todo: bote, cubiertero, espejo, luz, zapatera y dos jaladeras distintas. */
const rico = (iguales = 1): BaseState => libre(dis(split('col', [
  con('a', { fill: 'cajones', n: 3, jalas: [{ k: 'concha' }, null, null], acc: [{ id: 'cu', k: 'cubiertero', i: 2 }] }),
  con('b', { fill: 'puerta', jalas: [{ k: 'arco' }], acc: [{ id: 'es', k: 'espejo' }], dentro: con('b2', { acc: [{ id: 'bo', k: 'bote' }, { id: 'lu', k: 'luz' }] }) }),
  con('c', { acc: [{ id: 'za', k: 'zapatera' }] }),
])), 1800, 900, 550, { iguales })
const extras = (s: BaseState) => Object.fromEntries((buildBase(s, cfg).extras ?? []).map((x) => [x.name, x.qty]))

describe('cuánto cuesta', () => {
  it('un clóset por metro cobra aparte solo lo del accesorio, con sus horas y su ganancia', () => {
    const r = toDesign(sellarBase(de('closet_corredizo'), 3), cfg)
    if ('no' in r) throw new Error(r.no)
    const s = r.base, p0 = calcBase(s, cfg)
    expect(p0.porMetro).toBe(true)
    let n = 0
    for (const id of ['cesto', 'canasta', 'pasacables', 'corbatero', 'joyero', 'contacto', 'divisor']) {
      const l = lugares(s, { t: 'nuevo', que: id }, cfg)[0], it2 = accDe(id)!
      if (!l) { expect(noSeToma(s, { t: 'nuevo', que: id }, cfg), id).toMatch(/necesita/); continue }
      n++
      const p = calcBase(l.base, cfg)
      expect(p.porMetro).toBe(true)
      expect(p.precio! - p0.precio!, id).toBeCloseTo(gana * (ACC_PRECIOS[it2.compra!.precio as AccPrecio].precio + it2.hrs * cfg.hAcc * costoHora(cfg)), 0)
    }
    expect(n).toBeGreaterThan(3)
    // La jaladera especial solo cobra la diferencia con la normal.
    const caj = acomodoDe(s, cfg).boxes.find((b) => b.ref?.part === 'cajon')!, j = setJala(s, { k: 'arco' }, caj.ref, cfg)
    expect(j.ok).toBe(true)
    // Con la normal se van también sus dos tornillos de 30 mm.
    const t30 = (calcBase(s, cfg).screws!.t30 - calcBase(j.base, cfg).screws!.t30), dif = gana * (ACC_PRECIOS.jalArco.precio - cfg.jal), sube = calcBase(j.base, cfg).precio! - p0.precio!
    expect(t30).toBe(2); expect(sube).toBeGreaterThan(0); expect(sube).toBeLessThanOrEqual(dif + 0.01); expect(sube).toBeGreaterThan(dif - 3)
  })
  it('tres iguales llevan el triple', () => {
    const uno = extras(rico()), tres = extras(rico(3))
    for (const k of ['Bote de basura', 'Cubiertero', 'Espejo en puerta', 'Jaladera arco de 96 mm', 'Jaladera concha de 76 mm']) { expect(uno[k], k).toBeGreaterThan(0); expect(Math.abs(tres[k] - 3 * uno[k]), k).toBeLessThan(uno[k] % 1 ? 0.35 : 1e-6) }
    const [a, b] = [calcBase(sellarBase(rico(), 3), cfg), calcBase(sellarBase(rico(3), 3), cfg)]
    expect(b.built.hw.jal).toBe(3 * a.built.hw.jal)
    expect(b.precio! / a.precio!).toBeGreaterThan(2.4)
  })
  it('cambiar un precio en «Mis costos» cambia el del mueble', () => {
    expect(calcBase(sellarBase(rico(), 3), { ...cfg, accBote: cfg.accBote + 1000 }).precio!).toBeGreaterThan(precio(rico()) + 900)
  })
  it('la jaladera de todo el mueble y la de una sola se ponen y se quitan sin dejar rastro', () => {
    const s = libre(dis(con('a', { fill: 'cajones', n: 3 })), 700, 700, 500), p = precio(s), ref = { node: 'a', part: 'cajon' as const, i: 1 }
    for (const k of JALADERAS.map((j) => j.id)) {
      const r = setJala(s, { k }, undefined, cfg)
      if (r.ok) { revisa(r.base, k); expect(jalaEn(r.base, ref).k, k).toBe(k) } else expect(r.avisos[0], k).toMatch(/no cabe/)
      const una = setJala(s, { k }, ref, cfg)
      if (!una.ok) continue
      expect(jalaEn(una.base, ref).k).toBe(k); expect(jalaEn(una.base, { ...ref, i: 0 }).k).toBe('barra')
      expect(precio(setJala(una.base, null, ref, cfg).base)).toBe(p)
    }
  })
  it('en el despiece, cada frente dice su jaladera y suman lo mismo que las piezas', () => {
    const b = buildBase(rico(3), cfg), suma = (l: { q: number }[]) => l.reduce((a, x) => a + x.q, 0)
    expect(suma(b.jalas!)).toBe(suma(b.pieces.filter((p) => /^(Puerta|Tapa de caj|Frente de caj)/i.test(p.n))))
  })
})

describe('siempre se cobra lo que se agrega', () => {
  const aPrecio = (id: string) => { const it2 = accDe(id)!; return gana * (ACC_PRECIOS[it2.compra!.precio as AccPrecio].precio * (id === 'percheros' ? 3 : 1) + it2.hrs * cfg.hAcc * costoHora(cfg)) }
  it('por metro o con precio de lista, aunque los frentes vayan sin jaladera', () => {
    let vistos = 0
    for (const key of ['closet', 'ropero', 'closet_corredizo', 'multiusos8', 'carrito']) {
      const r = toDesign(sellarBase(de(key), 3), cfg)
      if ('no' in r) continue
      const frentes = acomodoDe(r.base, cfg).boxes.filter((b) => b.ref?.part === 'cajon' || b.ref?.part === 'puerta').map((b) => b.ref!)
      let s = r.base
      for (const [i, ref] of [undefined, ...frentes].entries()) {
        if (ref) { const x = setJala(s, { k: 'ninguna' }, ref, cfg); if (!x.ok) continue; s = x.base }
        if (i > 1 && i < frentes.length) continue
        for (const id of ['pasacables', 'percheros']) {
          const l = lugares(s, { t: 'nuevo', que: id }, cfg)[0]
          if (!l) continue
          vistos++
          expect(calcBase(l.base, cfg).precio! - calcBase(s, cfg).precio!, `${key} con ${i} sin jaladera: ${id}`).toBeCloseTo(aPrecio(id), 0)
        }
      }
    }
    expect(vistos).toBeGreaterThan(12)
  })
  it('en los bajos de cocina por metro igual, y la jaladera especial no se compensa con las que se quitan', () => {
    const r = toDesign(sellarBase(de('closet', { cajones: 2 }), 3), cfg)
    if ('no' in r) throw new Error(r.no)
    const s0: BaseState = { ...r.base, design: { ...r.base.design!, origen: { key: 'cot_bajo', values: { ancho: r.base.values.ancho }, opts: r.base.opts } } }, sin = (s: BaseState, n: number) => acomodoDe(s, cfg).boxes.filter((b) => b.ref?.part === 'cajon').slice(0, n).reduce((x, b) => setJala(x, { k: 'ninguna' }, b.ref, cfg).base, s)
    for (const n of [0, 1, 3]) { const s = sin(s0, n), l = lugares(s, { t: 'nuevo', que: 'pasacables' }, cfg)[0], a = calcBase(s, cfg), b = calcBase(l.base, cfg); expect(b.porMetro).toBe(true); expect(b.precio! - a.precio!, String(n)).toBeCloseTo(aPrecio('pasacables'), 0) }
    const ult = acomodoDe(r.base, cfg).boxes.filter((b) => b.ref?.part === 'cajon').at(-1)!.ref!, sube = (s: BaseState) => calcBase(setJala(s, { k: 'concha' }, ult, cfg).base, cfg).precio! - calcBase(s, cfg).precio!
    expect(sube(r.base)).toBeGreaterThan(100); expect(sube(sin(r.base, 2))).toBeCloseTo(sube(r.base), 0)
  })
  it('en un mueble que sale al precio mínimo también', () => {
    for (const m of [[200, 200, 200], [250, 250, 250], [300, 300, 200], [400, 250, 250], [700, 700, 500]] as [number, number, number][]) {
      const s = libre(dis(con('a')), ...m), l = lugares(s, { t: 'nuevo', que: 'pasacables' }, cfg)[0]
      expect(precio(l.base) - precio(s), m.join()).toBeCloseTo(aPrecio('pasacables'), -2)
      expect(precio(l.base)).toBeGreaterThan(precio(s) + 70)
    }
    expect(calcBase(sellarBase(libre(dis(con('a')), 200, 200, 200), 3), cfg).precio).toBe(cfg.m2Min)
  })
})

describe('no se pierde ni truena', () => {
  it('un accesorio que esta versión no conoce se queda guardado y avisa', () => {
    const s = libre(dis(con('a', { acc: [{ id: 'q', k: 'robot' }] })), 700, 700, 500), L = acomodoDe(s, cfg)
    expect(L.ok).toBe(false)
    expect(L.faltas[0].texto).toMatch(/actualiza la app/)
    expect(accsTodos(setRepisas(s.design!, 'a', 2))).toHaveLength(1)
    expect(accsTodos(setPuertas(s.design!, 'a', 1))).toHaveLength(1)
    expect(() => calcBase(sellarBase(s, 3), cfg)).not.toThrow()
  })
  it('ponerle y quitarle puertas o repisas a su espacio no se lleva el accesorio', () => {
    const d = dis(con('a', { acc: [{ id: 'q', k: 'luz' }] })), k = (x: Design) => accsTodos(x).map((a) => a.k)
    expect(k(setPuertas(d, 'a', 2))).toEqual(['luz'])
    expect(k(setPuertas(setPuertas(d, 'a', 2), 'a', 0))).toEqual(['luz'])
    expect(k(setRepisas(setRepisas(d, 'a', 3), 'a', 0))).toEqual(['luz'])
  })
  it('se cambia en centímetros y se dice por qué no', () => {
    const s = libre(dis(con('a', { acc: [{ id: 'p', k: 'percheros' }] })), 900, 900, 500), ref = { node: 'p', part: 'accesorio' as const, i: 0 }
    expect(piezaDe(s, ref, cfg)!.campos.map((c) => c.k)).toEqual(expect.arrayContaining(['acc_y', 'acc_w', 'acc_n']))
    const r = setAcc(s, ref, { n: 5, w: 600, x: 20 }, cfg)
    expect(r.ok).toBe(true)
    expect(acomodoDe(r.base, cfg).boxes.find((b) => b.ref?.node === 'p')).toMatchObject({ x: 35, w: 600, acc: { k: 'percheros', n: 5 } })
    expect(extras(r.base)['Gancho para colgar']).toBe(5)
    const m = setAcc(s, ref, { n: 12 }, cfg)
    expect(m).toMatchObject({ ok: false, base: s })
    expect(m.avisos[0]).toMatch(/necesita 120 cm de ancho/)
  })
  it('al cliente se le mandan los accesorios fijos, no los que van en una puerta', () => {
    const L = acomodoDe(rico(), cfg), van = packBoxes(L.boxes)
    expect(L.boxes.some((b) => b.acc?.k === 'espejo')).toBe(true)
    expect(van).toHaveLength(L.boxes.filter((b) => !b.acc?.pega).length)
    expect(van.every((b) => b.every((v) => Number.isFinite(v)) && b[0] >= 0)).toBe(true)
  })
})

describe('en la obra', () => {
  let biz: Business
  beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'House Lite' }) })
  const cotiza = (base: BaseState) => { const c = calcBaseOnce(base, cfg); return saveQuoterQuote(biz, sellada({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: c.material, xhrs: c.hours, base } as QuoterForm), { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 0 } as Parameters<typeof saveQuoterQuote>[2]) }
  it('la cotización, la obra, «Qué comprar» y el armado traen lo mismo', async () => {
    const q = await cotiza(rico(2)), e = extras(rico(2)), items = Object.fromEntries(quoteItems(q, biz).map((i) => [i.name, i.qty])), d = shopData(q, biz)
    const suyos = Object.keys(e).filter((n) => /Bote|Cubiertero|Jaladera|Espejo|Tira LED/.test(n))
    expect(suyos).toHaveLength(6)
    for (const n of suyos) { expect(items[n], n).toBeCloseTo(e[n], 1); expect(d.accesorios!.find((a) => a.name === n)?.qty, n).toBeCloseTo(e[n], 1) }
    expect(items['Fuente para LED']).toBe(e['Fuente para LED'])
    expect(d.pieces.some((p) => p.n === 'Repisa para zapatos')).toBe(true)
    const pasos = assemblySteps(d), t = pasos.map((p) => p.title)
    expect(t.indexOf('Accesorios')).toBe(t.indexOf('Revisión final') - 1)
    expect(pasos.find((p) => p.title === 'Accesorios')!.hardware.join()).toMatch(/Bote de basura: 2/)
  })
  it('agregarle un bote a una obra no cambia lo que se le cobra, pero sí lo que se compra', async () => {
    const q = await cotiza(libre(dis(split('col', [con('a', { fill: 'cajones', n: 3 }), con('b')])), 1200, 900, 550))
    await startJob(q.id)
    const antes = (await db.quote.get(q.id))!, m = leerMueble(antes, 'main')!, l = lugares(m.base, { t: 'nuevo', que: 'bote' }, cfg).find((x) => x.id.startsWith('|b|'))!, b = (await db.business.get(biz.id))!
    const v = await vistaPrevia(antes, b, 'main', l.base)
    expect(JSON.stringify(v.cambios)).toMatch(/Bote de basura/)
    await cambiarMueble(b, q.id, 'main', l.base, { huella: m.huella })
    const hoy = (await db.quote.get(q.id))!, j = (await listJobs(biz.id))[0]
    expect(hoy.totalCents).toBe(antes.totalCents)
    expect(shopData(hoy, biz, j.job, j.title).accesorios).toEqual([{ name: 'Bote de basura', qty: 1, unit: 'piezas' }])
    expect(quoteItems(hoy, biz).find((i) => i.name === 'Bote de basura')?.qty).toBe(1)
  })
  it('un mueble sin nada de esto deja la obra y el armado como siempre', async () => {
    const s = libre(dis(split('col', [con('a', { fill: 'cajones', n: 3 }), con('b', { fill: 'puerta' })])), 1200, 900, 550), d = shopData(await cotiza(s), biz)
    expect(d.accesorios).toBeUndefined(); expect(d.jalas).toBeUndefined()
    expect(assemblySteps(d).map((p) => p.title)).not.toContain('Accesorios')
    expect(drillPlans(d.pieces, false, d.jalas)).toEqual(drillPlans(d.pieces))
  })
  it('los barrenos salen de la jaladera; si las piezas iguales llevan distintas, no se marcan', () => {
    const planes = (jalas: (Jala | null)[]) => { const b = buildBase(libre(dis(con('a', { fill: 'cajones', n: 3, jalas })), 700, 700, 500), cfg); return drillPlans(b.pieces, false, b.jalas).filter((p) => /^(Tapa|Frente) de caj/.test(p.name)) }
    const iguales = planes([{ k: 'arco', c: 128 }, { k: 'arco', c: 128 }, { k: 'arco', c: 128 }])
    expect(iguales.flatMap((p) => p.holes)).toHaveLength(2 * iguales.length)
    for (const p of iguales) expect(Math.abs(p.holes[0].x - p.holes[1].x)).toBe(128)
    const mezcla = planes([{ k: 'concha' }, null, null])
    expect(mezcla.some((p) => p.holes.length === 0 && /distinta|cada/i.test(p.notes.join(' ')))).toBe(true)
  })
  it('en una tapa más alta que ancha, los barrenos corren a lo ancho aunque el ancho sea el lado corto', () => {
    const plan = (x: Partial<Leaf>, w = 230, h = 400) => { const b = buildBase(libre(dis(con('a', { fill: 'cajones', n: 1, ...x })), w, h, 450), cfg); return drillPlans(b.pieces, false, b.jalas).filter((p) => /^Tapa de caj/.test(p.name)) }
    const corre = (p: { holes: { x: number; y: number }[] }) => [Math.abs(p.holes[0].x - p.holes[1].x), Math.abs(p.holes[0].y - p.holes[1].y)]
    expect(plan({})[0]).toMatchObject({ l: 397, a: 227 })
    expect(corre(plan({ jalas: [{ k: 'arco' }] })[0])).toEqual([0, 96])
    expect(corre(plan({ jalas: [{ k: 'arco', o: 'v' }] })[0])).toEqual([96, 0])
    expect(corre(plan({}, 700, 300)[0])).toEqual([96, 0]); expect(corre(plan({ jalas: [{ k: 'arco' }] }, 700, 300)[0])).toEqual([96, 0])
    // Mismas medidas, una parada y otra acostada: no se marcan mal.
    expect(drillPlans([{ n: 'Tapa de cajón', l: 397, a: 227, q: 2, e: 'GGGG' }], false, [{ n: 'Tapa de cajón', l: 397, a: 227, q: 1, j: { k: 'arco' } }, { n: 'Tapa de cajón', l: 397, a: 227, q: 1, j: { k: 'arco' }, alta: true }])[0]).toMatchObject({ holes: [], notes: [expect.stringMatching(/Marca cada una/), expect.anything()] })
  })
  it('la puerta que sube: su jaladera va abajo, al centro, y la cerradura pide su barreno de 22', () => {
    for (const jalas of [undefined, [{ k: 'arco' }]]) {
      const s = libre(dis(con('a', { fill: 'puerta', abatible: true, ...(jalas && { jalas }) })), 700, 400, 400), b = buildBase(s, cfg)
      expect(drillPlans(b.pieces, false, b.jalas)[0]).toBeDefined()
      expect(drillPlans(b.pieces, false, b.jalas).find((p) => /^Puerta/.test(p.name))!.notes.join(' ')).toMatch(/al centro de su ancho y a 60 mm de abajo/)
      expect(acomodoDe(s, cfg).boxes.find((x) => x.ref?.part === 'puerta')!.sube).toBe(true)
    }
    expect(accDe('cerradura')!.nota).toMatch(/22 mm/)
  })
  it('una obra que empezó un teléfono sin actualizar avisa que le faltan tablas o accesorios', async () => {
    const vieja = async (base: BaseState, sinTablas: boolean) => {
      const q = await cotiza(base), d = shopData(q, biz), pieces = sinTablas ? d.pieces.filter((p) => p.n !== 'Repisa para zapatos') : d.pieces
      await startJob(q.id)
      const h = (await db.quote.get(q.id))!, sinMarca = { ...h.job!, pieces }, de0 = h.job!.piezasDe!
      // Lo que guarda la versión de antes: `con3D`, sin la marca nueva ni los accesorios, y la huella de SUS piezas.
      const { accesorios: _a, jalas: _j, conAcc: _c, ...her } = h.job!.herrajes!
      const huella = huellaPiezas(pieces)
      await db.quote.update(q.id, { job: { ...sinMarca, herrajes: { ...her, de: huella }, piezasDe: `${de0.split('-')[0]}-${huella}` } })
      return (await db.quote.get(q.id))!
    }
    const zap = await vieja(libre(dis(split('col', [con('a', { fill: 'cajones', n: 3 }), con('b', { acc: [{ id: 'bo', k: 'bote' }] }), con('c', { acc: [{ id: 'za', k: 'zapatera' }] })])), 1800, 900, 550), true)
    const av = obraAvisos(shopData(zap, biz, zap.job), zap, biz, zap.job)
    expect(av.cambio?.otro).toBe(true)
    expect(av.cambio!.notas.join(' ')).toMatch(/Bote de basura: 1/); expect(av.cambio!.notas.join(' ')).toMatch(/Repisa para zapatos: se agregan? 3/)
    expect(av.cambio!.nuevas.reduce((a, p) => a + p.q, 0) - zap.job!.pieces!.reduce((a, p) => a + p.q, 0)).toBe(3)
    // Con las mismas piezas pero sin lo que se compra, también.
    const bote = await vieja(libre(dis(con('a', { acc: [{ id: 'bo', k: 'bote' }] })), 700, 900, 550), false)
    expect(obraAvisos(shopData(bote, biz, bote.job), bote, biz, bote.job).cambio).toMatchObject({ otro: true, notas: [expect.stringMatching(/Bote de basura: 1/)] })
    // Al tomarlas queda al día; «Dejarla como está» también deja de avisar; y una de esta versión nunca avisa.
    await usarPiezas(zap.id, av.cambio!.nuevas, shopData(zap, biz, zap.job))
    const z2 = (await db.quote.get(zap.id))!; expect(obraAvisos(shopData(z2, biz, z2.job), z2, biz, z2.job)).toEqual({}); expect(shopData(z2, biz, z2.job).accesorios).toHaveLength(1)
    await dejarPiezas(bote.id, shopData(bote, biz, bote.job)); const b2 = (await db.quote.get(bote.id))!; expect(obraAvisos(shopData(b2, biz, b2.job), b2, biz, b2.job)).toEqual({})
    const nueva = await cotiza(rico()); await startJob(nueva.id); const n = (await db.quote.get(nueva.id))!; expect(n.job!.herrajes!.conAcc).toBe(true); expect(obraAvisos(shopData(n, biz, n.job), n, biz, n.job)).toEqual({})
    // Uno sin nada de esto sigue sin aviso aunque lo haya empezado el otro teléfono.
    const liso = await vieja(libre(dis(con('a', { fill: 'cajones', n: 3 })), 700, 900, 550), false); expect(obraAvisos(shopData(liso, biz, liso.job), liso, biz, liso.job)).toEqual({})
  })
  it('en un mueble de dos cajas, el accesorio se pone en la que se escoge, cuesta y se quita', () => {
    let vistos = 0
    for (const key of A_DISENO) {
      const x = toDesign(de(key), cfg)
      if ('no' in x || !x.base.design?.cuerpos?.length || !acomodoDe(x.base, cfg).ok) continue
      const l = lugares(x.base, { t: 'nuevo', que: 'pasacables' }, cfg).find((z) => !z.id.startsWith('|'))
      if (!l) continue
      vistos++
      revisa(l.base, key)
      const ref = l.sel.t === 'pieza' ? l.sel.ref : {} as never, q = quitaAcc(l.base, ref, cfg)
      expect(ref.cuerpo, key).toBeTruthy()
      expect(extras(l.base)['Pasacables'], key).toBe(1)
      expect(precio(l.base), key).toBeGreaterThan(precio(x.base))
      expect(q.ok, key).toBe(true); expect(precio(q.base), key).toBe(precio(x.base))
    }
    expect(vistos).toBeGreaterThan(0)
  })
  it('mover un accesorio de un lado a otro no cambia ni el precio ni la lista', () => {
    const s = libre(dis(split('col', [con('a', { acc: [{ id: 'x', k: 'bote' }] }), con('b')])), 1200, 900, 550), t = { t: 'pieza' as const, ref: { node: 'x', part: 'accesorio' as const, i: 0 } }
    const r = mueve(s, t, '|b|0', cfg), z = mueve(r.base, r.sel, '|a|0', cfg)
    expect(r.ok && z.ok).toBe(true)
    expect(precio(r.base)).toBe(precio(s)); expect(extras(r.base)).toEqual(extras(s))
    expect(acomodoDe(z.base, cfg).boxes).toEqual(acomodoDe(s, cfg).boxes)
  })
})
