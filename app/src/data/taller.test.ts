import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { createQuote } from './quotes'
import type { Business } from './types'
import { saveJobPieces, setPieceState, toggleAssemblyStep, voiceCommand } from './workshop'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

async function job() {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
  const q = await createQuote(biz.id, { title: 'Buró', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Buró', quantity: 1, unitPriceCents: 205000 }] })
  await startJob(q.id)
  return (await listJobs(biz.id))[0]
}
const saved = async () => (await listJobs(biz.id))[0].job

describe('pasos del armado', () => {
  it('las palomitas se guardan en la obra y se pueden quitar', async () => {
    const j = await job()
    await toggleAssemblyStep(j.id, 2)
    await toggleAssemblyStep(j.id, 0)
    expect((await saved()).assemblyDone).toEqual([0, 2])
    await toggleAssemblyStep(j.id, 2)
    expect((await saved()).assemblyDone).toEqual([0])
    await toggleAssemblyStep(j.id, 0)
    expect((await saved()).assemblyDone).toBeUndefined()
  })

  it('dos toques seguidos no se pisan, ni con el avance de las piezas', async () => {
    const j = await job()
    await Promise.all([toggleAssemblyStep(j.id, 1), toggleAssemblyStep(j.id, 3), setPieceState(j.id, 4, 1)])
    expect(await saved()).toMatchObject({ assemblyDone: [1, 3], pieceState: { '4': 1 } })
  })

  it('corregir el despiece a mano reinicia los pasos, igual que el avance de las piezas', async () => {
    const j = await job()
    await toggleAssemblyStep(j.id, 1)
    await saveJobPieces(j.id, [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }])
    expect((await saved()).assemblyDone).toBeUndefined()
  })
})

describe('manos libres en el corte', () => {
  it('solo las palabras completas marcan la pieza', () => {
    for (const t of ['listo', 'Listo.', 'ya quedó', 'ya quedo', 'ya está', 'la siguiente', 'cortada', 'está lista']) expect(voiceCommand(t), t).toBe('listo')
    for (const t of ['pásame la raya', 'vaya', 'en la playa', 'apoya aquí', 'ya casi', 'ya', 'playlist', '']) expect(voiceCommand(t), t).toBeUndefined()
  })
  it('regresar a la pieza anterior', () => {
    for (const t of ['atrás', 'atras', 'la anterior', 'regresa']) expect(voiceCommand(t), t).toBe('atras')
    expect(voiceCommand('contraste')).toBeUndefined()
  })
})
