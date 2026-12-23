// Despieces en dos teléfonos y al pasar a la obra: nada revive, nada se repite y nada se pierde.
import { beforeEach, describe, expect, it } from 'vitest'
import { avisaSobrantes } from '../../data/avisoSobrantes'
import type { BPiece } from '../../data/bases'
import { createBusiness } from '../../data/business'
import { createContact } from '../../data/contacts'
import { newMaterial, newPiece, newProject, saveProject } from '../../data/cutProject'
import { alAbrir, guardaDespiece, type Guardado } from '../../data/despieces'
import { db } from '../../data/db'
import { listDocs, removeDoc, type Doc } from '../../data/docs'
import { listJobs, nombreObra, startJob } from '../../data/jobs'
import { listOffcuts, removeOffcut } from '../../data/offcuts'
import { quoterSettings } from '../../data/quoter'
import { createQuote } from '../../data/quotes'
import { deshacerSobrantes, guardaDeLista, type HojaSuelta } from '../../data/sobrantes'
import type { Business } from '../../data/types'
import { versDe } from '../../data/versiones'
import { cutPlan, guardarLista, setPieceStates, shopData } from '../../data/workshop'
import { type Change, type PullRow, syncData, type SyncTransport } from '../../sync/engine'
import { lectorDe } from './Hojas'
import { gruposDe, hojasDe, type HojaCortada, type Lista } from './materiales'

let biz: Business, n = 0
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'Taller' }); avisaSobrantes(undefined) })
const cfg = () => quoterSettings(biz).cfg
const off = async () => listOffcuts((await db.business.get(biz.id))!)
const ver = () => new Date(Date.UTC(2026, 11, 23, 12, 0, 0, n++)).toISOString()
const docs = () => listDocs<Lista>(biz.id, 'cutProject')
const medidas = (xs: { l: number; a: number }[]) => xs.map((o) => `${o.l}x${o.a}`).sort()
function lista(ps: [string, number, number, number][]): Lista {
  const m = { ...newMaterial(cfg(), 'Melamina Nogal'), l: 2440, a: 1220 }
  return { ...newProject(cfg()), name: '', materials: [m], sobras: {}, creado: '2026-12-23T18:00:00.000Z', pieces: ps.map(([name, l, a, qty]) => newPiece(m.id, { name, l, a, qty })) }
}
const grupo = (p: Lista) => { const g = gruposDe(p, cfg().sierra, cfg().refile)[0]; return { g, plan: lectorDe(g)() } }
function marca(p: Lista, si: number): Lista {
  const { g, plan } = grupo(p), s = plan.sheets[si], h: HojaCortada = { n: si, sheet: s, ids: s.placed.map((x) => g.ids[x.i]), num: si + 1 }
  return { ...p, cortadas: { [g.id]: [...(p.cortadas?.[g.id] ?? []), h] } }
}
const guarda = (p: Lista, base?: string, v = ver(), hojas: HojaSuelta[] = hojasDe(p)): Promise<Guardado> => guardaDespiece(biz.id, p, { base, ver: v, hojas, timezone: 'America/Mexico_City' })
const MUEBLE: [string, number, number, number][] = [['Lateral', 1800, 500, 2], ['Repisa', 700, 400, 4]]
const sobrasDe = (p: Lista) => hojasDe(p).flatMap((h) => h.hoja.rest!).map((x) => ({ ...x, esp: 15, color: 'Nogal', kind: 'tablero' as const, from: 'Lateral' }))

async function obraNueva() {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana' }), q = await createQuote(biz.id, { title: 'Clóset', contactId: ana.id, validUntil: '2027-01-30', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 500000 }] })
  await startJob(q.id)
  return async () => { const j = (await listJobs(biz.id)).find((x) => x.id === q.id)!, b = (await db.business.get(biz.id))!; return { j, b, d: shopData(j.quote, b, j.job, j.title), hojas: () => cutPlan(j.quote, b, j.job, j.title).sheets } }
}
async function aLaObra(obra: Awaited<ReturnType<typeof obraNueva>>, p: Lista, cortadas: number[], conSuelto = true) {
  const { j, b, d } = await obra(), { g, plan } = grupo(p)
  return guardarLista(j.id, p.pieces.map((x): BPiece => ({ n: x.name, l: x.l, a: x.a, q: x.qty, e: '----' })), { grupos: [{ de: g.ids.map((id) => p.pieces.findIndex((x) => x.id === id)), plan, hoja: g.spec, cortadas }], rotate: true, retazos: p.retazos, ...(conSuelto && { suelto: { id: p.id, hojas: hojasDe(p).map((h) => ({ k: h.k, hoja: h.hoja })) } }) }, d, j.quote, b)
}

describe('borrado en otro teléfono', () => {
  it('si aquí se siguió cambiando vuelve, pero sus retazos no se repiten', async () => {
    const c = marca(lista(MUEBLE), 0), v = ver()
    await guarda(c, undefined, v)
    const antes = await off()
    expect(antes.length).toBeGreaterThan(0)
    await removeDoc(c.id)
    const r = await guarda({ ...c, name: 'Sigue' }, v)
    expect((await docs()).map((d) => [d.id, d.name])).toEqual([[r.id, 'Sigue']])
    expect(await off()).toEqual(antes)
    await guarda({ ...c, id: r.id, cortadas: {} }, r.ver)
    expect(await off()).toEqual([])
  })
  it('uno sin piezas no revive', async () => {
    const p = lista(MUEBLE)
    await guarda(p); await removeDoc(p.id)
    expect((await guarda({ ...p, pieces: [] })).ver).toBe('')
    expect(await docs()).toEqual([])
  })
})

it('sin piezas también se guarda, y los retazos de lo que se deshizo salen', async () => {
  const c = marca(lista(MUEBLE), 0), v = ver()
  await guarda(c, undefined, v)
  await guarda({ ...c, pieces: [], cortadas: {} }, v)
  expect((await docs())[0].pieces).toEqual([])
  expect(await off()).toEqual([])
})

describe('«Guardar retazos» y el que ya se usó', () => {
  async function conBoton() {
    const p = lista(MUEBLE), c = marca(p, 0), v = ver()
    await guarda(p, undefined, v)
    const { ids } = await guardaDeLista(biz.id, undefined, sobrasDe(c), undefined, (await docs())[0]), hay = await off()
    await removeOffcut(biz.id, hay[0].id)
    return { c: { ...c, retazos: ids }, v, ids, quedan: medidas(hay.slice(1)) }
  }
  it('no regresa al cortar la hoja, ni al quitar y poner la marca', async () => {
    const { c, v, quedan } = await conBoton()
    const r = await guarda(c, v)
    expect(medidas(await off())).toEqual(quedan)
    const s = await guarda({ ...c, cortadas: {} }, r.ver)
    await guarda(c, s.ver)
    expect(medidas(await off())).toEqual(quedan)
  })
  it('ni al volver a tocar el botón, ni al cortarla ya en la obra', async () => {
    const { c, ids, quedan } = await conBoton()
    const r = await guardaDeLista(biz.id, undefined, sobrasDe(c), ids, (await docs())[0])
    expect(medidas(await off())).toEqual(quedan)
    const obra = await obraNueva()
    await aLaObra(obra, { ...c, cortadas: {}, retazos: r.ids }, [])
    const { j, d, hojas } = await obra()
    await setPieceStates(j.id, hojas()[0].steps.map((s) => s.no), 1, d)
    expect(medidas(await off())).toEqual(quedan)
  })
})

describe('al pasar a la obra', () => {
  it('con hojas iguales, los retazos son de la que se cortó', async () => {
    const p = lista([['Puerta', 1100, 1150, 5]]), c = marca(p, 1), obra = await obraNueva()
    await guarda(c)
    const antes = medidas(await off())
    expect(antes).toHaveLength(1)
    await aLaObra(obra, c, [1])
    expect(medidas(await off())).toEqual(antes)
    const { j, d, hojas } = await obra()
    expect(Object.entries(j.job.sobras!).filter(([, s]) => s.ids?.length).map(([k]) => k.split('|')[2])).toEqual(['h2'])
    await setPieceStates(j.id, hojas()[1].steps.map((s) => s.no), 0, d)
    expect(await off()).toEqual([])
  })
  it('la misma hoja marcada en los dos lados deja sus retazos una vez, y el usado no regresa', async () => {
    const p = lista([['Puerta', 2000, 600, 3]]), c = marca(p, 0), obra = await obraNueva()
    await aLaObra(obra, p, [], false)
    await guarda(c)
    const una = await off(), { j, d, hojas } = await obra()
    await setPieceStates(j.id, hojas()[0].steps.map((s) => s.no), 1, d)
    expect(await off()).toHaveLength(una.length * 2)
    await removeOffcut(biz.id, una[0].id)
    await aLaObra(obra, c, [0])
    const quedan = await off()
    expect(medidas(quedan)).toEqual(medidas(una.slice(1)))
    expect(quedan.every((o) => o.job === j.id)).toBe(true)
  })
})

it('el nombre puesto con la versión anterior se queda', async () => {
  const p = lista(MUEBLE)
  await guarda(p)
  await saveProject(biz.id, { ...(await docs())[0], name: 'Clóset de Ana' })
  const d = alAbrir((await docs())[0])
  await guarda(d, d.updatedAt)
  expect((await docs())[0].name).toBe('Clóset de Ana')
})

describe('los dos teléfonos lo cambian sin señal', () => {
  /** Guarda lo último que llega de cada fila. Regresa los campos en otro orden, como la nube. */
  function nube() {
    const rows = new Map<string, PullRow>(); let rev = 0
    const volteado = (x: unknown): unknown => (Array.isArray(x) ? x.map(volteado) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, volteado(v)])) : x)
    const put = (tbl: string, data: Record<string, unknown>) => rows.set(`${tbl}:${String(data.id)}`, { tbl, id: String(data.id), parent_id: null, data: volteado(JSON.parse(JSON.stringify(data))) as Record<string, unknown>, deleted_at: null, rev: ++rev })
    const t: SyncTransport = { push: async (_b, cs: Change[]) => { for (const c of cs) if ('row' in c) put(c.tbl, c.row); return [] }, pull: async (_b, after) => [...rows.values()].filter((r) => Number(r.rev) > after).sort((a, b) => Number(a.rev) - Number(b.rev)) }
    const suyos = () => [...rows.values()].filter((r) => r.tbl === 'doc').map((r) => (r.data as unknown as Doc).data as Lista)
    return { t, put, suyos }
  }
  const con = (p: Lista, name: string): Lista => ({ ...p, pieces: [...p.pieces, newPiece(p.materials[0].id, { name, l: 500, a: 300, qty: 1 })] })
  const nombres = (d: Lista) => d.pieces.map((x) => x.name).join()
  /** El otro teléfono lo guarda encima de `d`. */
  const alla = async (s: ReturnType<typeof nube>, id: string, p: Lista) => { const row = (await db.doc.get(id))!, d = row.data as Lista, v = ver(); s.put('doc', { ...row, updatedAt: v, data: { ...d, ...p, name: d.name, updatedAt: v, vers: versDe(d, v) } }) }

  it('quedan los dos, aquí y en la nube, y la pantalla sigue en el suyo', async () => {
    const p = lista([['A', 700, 400, 1]]), s = nube(), v = ver()
    await guarda(p, undefined, v)
    await syncData(db, s.t, biz.id)
    await alla(s, p.id, con(p, 'DEL OTRO'))
    const mia = con(p, 'MIA'), r = await guarda(mia, v)
    await syncData(db, s.t, biz.id)
    for (const son of [await docs(), s.suyos()]) expect(son.map(nombres).sort()).toEqual(['A,DEL OTRO', 'A,MIA'])
    expect((await docs()).find((d) => d.id === p.id)!.pieces.map((x) => x.name)).toEqual(['A', 'DEL OTRO'])
    // La pantalla todavía tenía el id de antes: lo que sigue escribiendo va al suyo, sin otra copia.
    const z = await guarda(con(mia, 'OTRA'), r.ver)
    expect(z.copia).toMatch(/\(copia\)$/)
    expect((await docs()).map(nombres).sort()).toEqual(['A,DEL OTRO', 'A,MIA,OTRA'])
    await syncData(db, s.t, biz.id)
    expect(await docs()).toHaveLength(2)
  })
  it('aunque el de aquí ya hubiera subido y el otro lo encimara en la nube', async () => {
    const p = lista([['A', 700, 400, 1]]), s = nube(), v = ver()
    await guarda(p, undefined, v)
    await syncData(db, s.t, biz.id)
    const comun = (await db.doc.get(p.id))!
    await guarda(con(p, 'MIA'), v)
    await syncData(db, s.t, biz.id)
    const w = ver()
    s.put('doc', { ...comun, updatedAt: w, data: { ...(comun.data as Lista), ...con(p, 'DEL OTRO'), updatedAt: w, vers: versDe(comun.data as Lista, w) } })
    await syncData(db, s.t, biz.id)
    expect((await docs()).map(nombres).sort()).toEqual(['A,DEL OTRO', 'A,MIA'])
  })
  it('sin choque no sale ninguna copia: cambios seguidos, cambios de un solo lado y la versión anterior', async () => {
    const p = lista([['A', 700, 400, 1]]), s = nube()
    let r = await guarda(p)
    await syncData(db, s.t, biz.id)
    for (const x of ['B', 'C']) { r = await guarda(con(p, x), r.ver); await syncData(db, s.t, biz.id) }
    await alla(s, p.id, con(p, 'D'))
    await syncData(db, s.t, biz.id)
    // La versión anterior cambia la fecha y deja lo demás como venía.
    const row = (await db.doc.get(p.id))!, w = ver()
    s.put('doc', { ...row, updatedAt: w, data: { ...(row.data as Lista), ...con(p, 'E'), updatedAt: w, name: 'X' } })
    await syncData(db, s.t, biz.id)
    expect((await docs()).map(nombres)).toEqual(['A,E'])
  })
  it('los retazos de las hojas cortadas no se repiten', async () => {
    const c = marca(lista(MUEBLE), 0), s = nube(), v = ver()
    await guarda(c, undefined, v)
    await syncData(db, s.t, biz.id)
    const antes = medidas(await off())
    await alla(s, c.id, { ...c, customer: 'Beto', pieces: [...c.pieces, newPiece(c.materials[0].id, { name: 'Z', l: 300, a: 200, qty: 1 })] })
    const r = await guarda({ ...c, pieces: [...c.pieces, newPiece(c.materials[0].id, { name: 'Y', l: 300, a: 200, qty: 1 })] }, v)
    await syncData(db, s.t, biz.id)
    const mia = (await docs()).find((d) => d.copiaDe === c.id)!
    await guarda({ ...alAbrir(mia), name: 'Lo mío' }, r.ver)
    expect(medidas(await off())).toEqual(antes)
  })

  /** Dos teléfonos de veras: cada uno con su base (con su cola y hasta dónde bajó). `en` hace algo en uno. */
  function telefonos(s: ReturnType<typeof nube>) {
    const lee = async () => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()] as const)))
    const bases: Record<string, Awaited<ReturnType<typeof lee>> | undefined> = {}
    let hoy = 'A'
    const ve = async (cual: 'A' | 'B') => {
      if (cual === hoy) return
      bases[hoy] = await lee(); hoy = cual
      const suya = bases[cual]!
      for (const t of db.tables) { await t.clear(); await t.bulkPut(suya[t.name]) }
      await db.outbox.clear(); await db.outbox.bulkPut(suya.outbox)
    }
    return {
      en: async <T,>(cual: 'A' | 'B', f: () => Promise<T>) => { await ve(cual); return f() },
      sinc: async (...cuales: ('A' | 'B')[]) => { for (const c of cuales) { await ve(c); await syncData(db, s.t, biz.id) } },
      /** El otro se estrena con lo mismo que este. */ copia: async () => { bases.B = await lee() },
    }
  }
  const sigue = async (id: string, name: string) => { const d = alAbrir((await docs()).find((x) => x.id === id)!); return guarda(con(d, name), d.updatedAt) }
  async function parejos(p: Lista) {
    const s = nube(), t = telefonos(s)
    await guarda(p); await syncData(db, s.t, biz.id); await t.copia()
    const todos = async () => { const out = []; for (const c of ['A', 'B'] as const) out.push((await t.en(c, docs)).map(nombres).sort()); return out }
    return { s, t, todos }
  }

  it('la respuesta de la nube se perdió y el otro siguió encima: se queda lo de los dos', async () => {
    const p = lista([['L', 700, 400, 1]]), { s, t, todos } = await parejos(p), push = s.t.push
    await t.en('A', () => sigue(p.id, 'DE_A'))
    s.t.push = async (...x) => { await push(...x); throw new Error('Failed to fetch') }
    await t.sinc('A').catch(() => undefined)
    s.t.push = push
    await t.sinc('B'); await t.en('B', () => sigue(p.id, 'DE_B')); await t.sinc('B', 'A', 'B')
    expect(await todos()).toEqual([['L,DE_A,DE_B'], ['L,DE_A,DE_B']])
  })
  it('deshacer los retazos aquí no borra lo que el otro agregó, y los retazos no regresan', async () => {
    const p = lista(MUEBLE), { t, todos } = await parejos(p), c = marca(p, 0)
    const r = await t.en('A', async () => guarda(c, (await docs())[0].updatedAt))
    await t.sinc('A', 'B')
    await t.en('A', () => deshacerSobrantes(p.id, r.aviso!.hojas, r.aviso!.nuevos))
    await t.en('B', () => sigue(p.id, 'DE_B')); await t.sinc('B', 'A', 'B')
    expect(await todos()).toEqual([['Lateral,Repisa,DE_B'], ['Lateral,Repisa,DE_B']])
    for (const x of ['A', 'B'] as const) await t.en(x, async () => {
      expect((await docs())[0].sobras![r.aviso!.hojas[0]]).toMatchObject({ on: true, ids: [], no: expect.any(Array) })
      expect(await off()).toEqual([])
    })
  })
  it('el de aquí, más nuevo, no se pierde si el otro lo encima con uno viejo', async () => {
    const p = lista([['L', 700, 400, 1]]), { s, t, todos } = await parejos(p), vieja = (await db.doc.get(p.id))!
    await t.en('A', () => sigue(p.id, 'DE_A')); await t.sinc('A')
    s.put('doc', vieja as unknown as Record<string, unknown>)
    await t.sinc('A', 'B')
    expect(await todos()).toEqual([['L,DE_A'], ['L,DE_A']])
  })
  it('la versión anterior guarda muchas veces: ninguna copia, y al chocar de veras sale una', async () => {
    const p = lista([['L', 700, 400, 1]]), { s, t, todos } = await parejos(p), abierto = (await docs())[0]
    const vieja = (d: Lista, name: string) => t.en('B', async () => { await new Promise((ok) => setTimeout(ok, 2)); await saveProject(biz.id, con(d, name)) })
    for (const n of ['B1', 'B2', 'B3', 'B4']) { await vieja(abierto, n); await t.sinc('B', 'A') }
    expect(await todos()).toEqual([['L,B4'], ['L,B4']])
    // Aquí se cambia y sube; allá sigue con lo que tenía abierto.
    await t.en('A', () => sigue(p.id, 'DE_A')); await t.sinc('A')
    for (const n of ['B5', 'B6']) { await vieja(abierto, n); s.put('doc', (await t.en('B', () => db.doc.get(p.id))) as unknown as Record<string, unknown>); await t.sinc('A') }
    expect((await t.en('A', docs)).map(nombres).sort()).toEqual(['L,B4,DE_A', 'L,B6'])
  })
  it('más de 150 guardados de un lado y uno sin subir del otro: quedan los dos', async () => {
    const p = lista([['L', 700, 400, 1]]), { t } = await parejos(p)
    await t.en('A', () => sigue(p.id, 'DE_A'))
    await t.en('B', async () => { let r = await sigue(p.id, 'DE_B'); const d = alAbrir((await docs())[0]); for (let i = 0; i < 160; i++) r = await guarda({ ...d, customer: `${i}` }, r.ver) })
    await t.sinc('B', 'A', 'B')
    for (const c of ['A', 'B'] as const) expect((await t.en(c, docs)).map(nombres).sort()).toEqual(['L,DE_A', 'L,DE_B'])
    // El que no tenía nada por subir toma el de la nube aunque le falten más de 150.
    await t.en('B', async () => { let d = (await docs()).find((x) => x.id === p.id)!; for (let i = 0; i < 160; i++) { await guarda({ ...alAbrir(d), customer: `x${i}` }, d.updatedAt); d = (await docs()).find((x) => x.id === p.id)! } })
    await t.sinc('B', 'A')
    expect(await t.en('A', docs)).toHaveLength(2)
  })
  it('el que se pasó a la obra y el que quedó en su lugar no comparten retazos', async () => {
    const obra = await obraNueva(), p = lista(MUEBLE), c = marca(p, 0), { t } = await parejos(c), suyos = medidas(await off())
    expect(suyos).toHaveLength(3)
    await t.en('B', () => sigue(p.id, 'DE_B')); await t.sinc('B')
    await t.en('A', async () => { await guarda(c, (await docs())[0].updatedAt); await aLaObra(obra, c, [0]) })
    await t.sinc('A', 'B', 'A')
    const ve = () => docs().then((ds) => ds.find((d) => d.id === p.id)!)
    expect((await docs()).map((d) => [!!d.copiaDe, !!d.obra]).sort()).toEqual([[false, false], [true, true]])
    const marcada = alAbrir(await ve())
    await guarda({ ...marcada, cortadas: {} }, marcada.updatedAt)
    expect(medidas(await off())).toEqual(suyos)
    await guarda(marcada, (await ve()).updatedAt)
    expect(medidas(await off())).toEqual(suyos)
    const pasa = async (e: 0 | 1) => { const { j, d, hojas } = await obra(); await setPieceStates(j.id, hojas()[0].steps.map((x) => x.no), e, d) }
    await pasa(0)
    expect(await off()).toEqual([])
    await pasa(1)
    expect(medidas(await off())).toEqual(suyos)
  })
})

it('una obra sin título se llama por su folio al mandarla al despiece', async () => {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana' }), q = await createQuote(biz.id, { title: '', contactId: ana.id, validUntil: '2027-01-30', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 500000 }] })
  await startJob(q.id)
  expect(nombreObra((await listJobs(biz.id))[0])).toBe('Obra #1')
})

it('la página se cerró a media guardada: al volver se reconoce lo suyo y no sale copia', async () => {
  const p = lista(MUEBLE), v = ver(), w = ver()
  await guarda(p, undefined, v)
  await guarda({ ...p, customer: 'Ana' }, v, w)
  const r = await guardaDespiece(biz.id, { ...p, customer: 'Ana' }, { base: v, mias: [w], ver: ver() })
  expect(r.copia).toBeUndefined()
  expect(await docs()).toHaveLength(1)
})
