// El despiece suelto: se guarda solo, sus sobrantes entran solos a Mis retazos y, si se vuelve obra, pasan a ella.
import { beforeEach, describe, expect, it } from 'vitest'
import { avisaSobrantes, avisoSobrantes } from '../../data/avisoSobrantes'
import type { BPiece } from '../../data/bases'
import { createBusiness } from '../../data/business'
import { createContact } from '../../data/contacts'
import { newMaterial, newPiece, newProject, saveProject } from '../../data/cutProject'
import { alAbrir, duplicaDespiece, guardaDespiece, renombraDespiece, tituloDe } from '../../data/despieces'
import { db } from '../../data/db'
import { listDocs, removeDoc, restoreDoc } from '../../data/docs'
import { listJobs, startJob } from '../../data/jobs'
import { listOffcuts, removeOffcut, saveOffcuts } from '../../data/offcuts'
import { quoterSettings } from '../../data/quoter'
import { createQuote } from '../../data/quotes'
import { deshacerSobrantes, guardaDeLista, retazosPropios } from '../../data/sobrantes'
import type { Business } from '../../data/types'
import { cutPlan, guardarLista, hojasSueltas, setPieceStates, shopData } from '../../data/workshop'
import { avanceDe } from './avance'
import { lectorDe } from './Hojas'
import { claveDe, conSobras, gruposDe, hojasDe, tablaDe, type HojaCortada, type Lista } from './materiales'

let biz: Business, n = 0
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'Taller' }); avisaSobrantes(undefined) })
const cfg = () => quoterSettings(biz).cfg
const off = async () => listOffcuts((await db.business.get(biz.id))!)
const ver = () => new Date(Date.UTC(2026, 11, 23, 12, 0, 0, n++)).toISOString()
const docs = () => listDocs<Lista>(biz.id, 'cutProject')
function lista(): Lista {
  const p = newProject(cfg()), m = { ...newMaterial(cfg(), 'Melamina Nogal'), l: 2440, a: 1220 }
  return { ...p, name: '', materials: [m], sobras: {}, creado: '2026-12-23T18:00:00.000Z', pieces: [newPiece(m.id, { name: 'Lateral', l: 1800, a: 500, qty: 2 }), newPiece(m.id, { name: 'Repisa', l: 700, a: 400, qty: 4 })] }
}
const grupo = (p: Lista, i = 0) => { const g = gruposDe(p, cfg().sierra, cfg().refile)[i]; return { g, plan: lectorDe(g)() } }
/** Marca esos lugares de la hoja como lo hace la pantalla. */
function marca(p: Lista, si: number, hechas?: number[]): Lista {
  const { g, plan } = grupo(p), s = plan.sheets[si], h: HojaCortada = { n: si, sheet: s, ids: s.placed.map((x) => g.ids[x.i]), num: si + 1, ...(hechas && { parte: true, hechas }) }
  return { ...p, cortadas: { [g.id]: [...(p.cortadas?.[g.id] ?? []).filter((x) => x.n !== si), h] } }
}
const guarda = (p: Lista, base?: string, v = ver()) => guardaDespiece(biz.id, p, { base, ver: v, hojas: hojasDe(p), timezone: 'America/Mexico_City' })
const medidas = (xs: { l: number; a: number }[]) => xs.map((o) => `${o.l}x${o.a}`).sort()

describe('se guarda solo', () => {
  it('sin nombre se llama como su primera pieza y el día; al abrirlo la caja sale vacía', async () => {
    const p = lista()
    await guarda(p)
    const [d] = await docs()
    expect(d.name).toBe('Lateral · 23 dic')
    expect(alAbrir(d).name).toBe('')
    expect(tituloDe({ ...p, pieces: [{ ...p.pieces[0], name: '' }] })).toBe('Melamina Nogal · 23 dic')
    await renombraDespiece(p.id, ' Clóset ')
    expect(alAbrir((await docs())[0]).name).toBe('Clóset')
  })
  it('si otro teléfono lo cambió, el de aquí queda aparte y no lo encima', async () => {
    const p = lista(), v1 = ver()
    await guarda(p, undefined, v1)
    await guarda({ ...p, name: 'El de allá' }, v1)
    const r = await guarda({ ...p, name: 'El de aquí' }, v1)
    expect(r.copia).toBe('El de aquí (copia)')
    expect((await docs()).map((d) => d.name).sort()).toEqual(['El de allá', 'El de aquí (copia)'])
  })
  it('la copia por choque no guarda otra vez los sobrantes ni se los quita al otro', async () => {
    const p = lista(), v1 = ver()
    await guarda(p, undefined, v1)
    const c = marca(p, 0)
    await guarda(c, v1)
    const antes = await off()
    expect(antes.length).toBeGreaterThan(0)
    const r = await guarda({ ...c, name: 'Otro' }, v1)
    expect(r.copia).toBeTruthy()
    expect(await off()).toEqual(antes)
  })
  it('borrado y recuperado se sigue guardando en el mismo; borrado de veras vuelve a guardarse', async () => {
    const p = lista()
    await guarda(p); await removeDoc(p.id)
    await restoreDoc(biz.id, p.id)
    const r = await guarda({ ...p, name: 'Sigue' })
    expect((await docs()).map((d) => [d.id, d.name])).toEqual([[r.id, 'Sigue']])
    await removeDoc(r.id)
    const otra = await guarda({ ...p, id: r.id, name: 'Otra vez' })
    expect((await docs()).map((d) => [d.id, d.name])).toEqual([[otra.id, 'Otra vez']])
  })
  it('la copia va sin nada cortado y el avance se cuenta', async () => {
    const p = marca(lista(), 0), a = avanceDe(p, 2)
    expect(a).toEqual({ piezas: 6, hojas: 2, cortadas: 1, parte: 0 })
    await guardaDespiece(biz.id, { ...p, avance: a }, { ver: ver(), hojas: hojasDe(p) })
    const id = await duplicaDespiece(biz.id, (await docs())[0]), c = (await docs()).find((d) => d.id === id)!
    expect(c.cortadas).toBeUndefined()
    expect(avanceDe(c)).toMatchObject({ piezas: 6, hojas: 2, cortadas: 0 })
    const van = await off()
    await guarda(c)
    expect(await off()).toEqual(van)
  })
})

describe('los sobrantes entran solos', () => {
  it('al completar la hoja, no antes; al quitar la marca salen y al volver a marcar entran una sola vez', async () => {
    const p = lista()
    await guarda(marca(p, 0, [0]))
    expect(await off()).toEqual([])
    const c = marca(p, 0), r = await guarda(c), got = await off()
    expect(got.length).toBeGreaterThan(0)
    expect(medidas(got)).toEqual(medidas(hojasDe(c)[0].hoja.rest!))
    expect(got[0]).toMatchObject({ color: 'Nogal', esp: 15, kind: 'tablero', job: p.id, from: 'Lateral · 23 dic' })
    expect(avisoSobrantes()).toEqual(r.aviso)
    expect((await retazosPropios(biz.id, p.id)).size).toBeLessThanOrEqual(got.length)
    await guarda(c)
    expect(await off()).toEqual(got)
    await guarda(p)
    expect(await off()).toEqual([])
    await guarda(c)
    expect(medidas(await off())).toEqual(medidas(got))
  })
  it('el que ya se usó o se borró no regresa, y «Deshacer» del aviso los saca', async () => {
    const c = marca(lista(), 0)
    await guarda(c)
    const [uno] = await off()
    await removeOffcut(biz.id, uno.id)
    const quedan = await off()
    await guarda({ ...c, name: 'Con nombre' })
    expect(await off()).toEqual(quedan)
    const d = lista()
    const r = await guarda(marca(d, 0))
    const n0 = (await off()).length
    await deshacerSobrantes(r.aviso!.jobId, r.aviso!.hojas, r.aviso!.nuevos)
    expect((await off()).length).toBe(n0 - r.aviso!.guardados)
    await guarda(marca(d, 0))
    expect((await off()).length).toBe(n0 - r.aviso!.guardados)
  })
  it('con «Guardar retazos», antes o después, no se repiten', async () => {
    const p = lista(), c = marca(p, 0), son = hojasDe(c)[0].hoja.rest!.map((x) => ({ ...x, esp: 15, color: 'Nogal', kind: 'tablero' as const, from: 'Lateral' }))
    await guarda(p)
    const { ids } = await guardaDeLista(biz.id, undefined, son, undefined, (await docs())[0])
    const a = await off()
    expect(a).toHaveLength(son.length)
    await guarda({ ...c, retazos: ids })
    expect(medidas(await off())).toEqual(medidas(a))
    await guardaDeLista(biz.id, undefined, son, ids, (await docs())[0])
    expect(medidas(await off())).toEqual(medidas(a))
  })
  it('las listas de antes, con hojas ya cortadas, no guardan nada solas', async () => {
    const { sobras: _s, ...vieja } = marca(lista(), 0)
    await saveProject(biz.id, vieja)
    const d = conSobras(alAbrir((await docs())[0]))
    await guarda({ ...d, name: 'Vieja' }, d.updatedAt)
    expect(await off()).toEqual([])
    expect(claveDe('m', [{ n: 0, sheet: {} } as HojaCortada], 0, false)).toBe('t|m|h1')
  })
  it('el retazo de la retacera que se cortó sale, y regresa al quitar la marca', async () => {
    await saveOffcuts(biz.id, [{ l: 1900, a: 600, esp: 15, color: 'Nogal', kind: 'tablero', from: 'Otra' }])
    const [o] = await off(), p0 = lista(), p: Lista = { ...p0, materials: [{ ...p0.materials[0], stock: [{ l: o.l, a: o.a, q: 1, de: o.id }] }] }
    const { plan } = grupo(p), si = plan.sheets.findIndex((s) => s.size)
    expect(si).toBeGreaterThanOrEqual(0)
    await guarda(marca(p, si))
    expect((await off()).some((x) => x.id === o.id)).toBe(false)
    const r = await guarda(p), id = r.ids?.[o.id] ?? o.id
    expect((await off()).map((x) => [x.id, x.l, x.a])).toEqual([[id, 1900, 600]])
    expect((await docs())[0].materials[0].stock![0].de).toBe(id)
  })
})

describe('cortar paso a paso y pasarlo a una obra', () => {
  it('cada pieza de la hoja sale una vez, con su letra y sus cortes', () => {
    const { g, plan } = grupo(lista()), { sheets, lugar } = hojasSueltas([{ id: g.id, pieces: g.pieces, cods: g.cods, spec: g.spec, plan, mat: tablaDe(g.mat), veta: false, fondo: false }])
    expect(sheets).toHaveLength(plan.sheets.length)
    expect(lugar.size).toBe(6)
    sheets.forEach((s, si) => {
      expect(s.saw!.length).toBeGreaterThan(0)
      for (const x of s.steps) { const u = lugar.get(x.no)!, y = plan.sheets[u.si].placed[u.j]; expect(u.si).toBe(si); expect([x.x, x.y, x.w, x.h]).toEqual([y.x, y.y, y.w, y.h]); expect(x.code).toBe(g.cods[y.i]) }
    })
  })
  it('se lleva el acomodo, lo cortado (también a medias) y no repite los sobrantes', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' }), qt = await createQuote(biz.id, { title: 'Clóset', contactId: ana.id, validUntil: '2027-01-30', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 500000 }] })
    await startJob(qt.id)
    let p = lista()
    p = { ...p, pieces: [...p.pieces, newPiece(p.materials[0].id, { name: 'Puerta', l: 2000, a: 600, qty: 3 })] }
    const c = marca(marca(p, 0), 1, [0])
    await guarda(c)
    const antes = await off(), { g, plan } = grupo(c)
    expect(antes.length).toBeGreaterThan(0)
    expect(plan.sheets.length).toBeGreaterThan(1)
    const jobDe = async () => (await listJobs(biz.id)).find((j) => j.id === qt.id)!, j = await jobDe(), b = (await db.business.get(biz.id))!
    const piezas = c.pieces.map((x): BPiece => ({ n: x.name, l: x.l, a: x.a, q: x.qty, e: '----' }))
    const r = await guardarLista(j.id, piezas, { grupos: [{ de: g.ids.map((id) => c.pieces.findIndex((x) => x.id === id)), plan, hoja: g.spec, cortadas: [0], partes: [{ si: 1, hechas: [0] }] }], rotate: true, suelto: { id: p.id, hojas: hojasDe(c).map((h) => ({ k: h.k, hoja: h.hoja })) } }, shopData(j.quote, b, j.job, j.title), j.quote, b)
    expect(r).toEqual({ acomodo: true })
    expect(medidas(await off())).toEqual(medidas(antes))
    expect((await off()).every((o) => o.job === j.id)).toBe(true)
    const k = await jobDe(), b2 = (await db.business.get(biz.id))!, d = shopData(k.quote, b2, k.job, k.title), hojas = cutPlan(k.quote, b2, k.job, k.title).sheets
    expect(Object.keys(k.job.pieceState!)).toHaveLength(plan.sheets[0].placed.length + 1)
    const s0 = hojas[0]
    // Quitar la marca allá los saca; el despiece ya no los vuelve a meter.
    await setPieceStates(j.id, [s0.steps[0].no], 0, d)
    expect((await off()).length).toBeLessThan(antes.length)
    const van = await off()
    expect((await docs())[0].obra).toBe(j.id)
    await guarda({ ...c, name: 'Ya es obra' })
    expect(await off()).toEqual(van)
  })
})
