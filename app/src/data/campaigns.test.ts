import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { campaignForDate, campaignSent, markCampaignSent, moveOldCampaignSent, unmarkCampaignSent } from './campaigns'
import { createContact } from './contacts'
import { db } from './db'
import type { Business } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

describe('campañas: a quién ya se le escribió', () => {
  it('cada envío queda en una fila sincronizada (tabla doc), sin repetir, y se puede deshacer', async () => {
    await markCampaignSent(biz.id, 'navidad', 'c1', 2026)
    await markCampaignSent(biz.id, 'navidad', 'c1', 2026)
    await markCampaignSent(biz.id, 'navidad', 'c2', 2026)
    expect((await db.doc.toArray()).filter((d) => d.kind === 'campaignSent' && d.businessId === biz.id)).toHaveLength(2)
    expect((await campaignSent(biz.id, 'navidad', 2026)).sort()).toEqual(['c1', 'c2'])
    // Otra campaña, otro año y otro negocio no se mezclan.
    expect(await campaignSent(biz.id, 'gracias', 2026)).toEqual([])
    expect(await campaignSent(biz.id, 'navidad', 2027)).toEqual([])
    expect(await campaignSent('otro', 'navidad', 2026)).toEqual([])
    await unmarkCampaignSent(biz.id, 'navidad', 'c1', 2026)
    expect(await campaignSent(biz.id, 'navidad', 2026)).toEqual(['c2'])
    // Queda marcado como borrado para que también se quite en el otro teléfono.
    expect((await db.doc.toArray()).filter((d) => d.deletedAt)).toHaveLength(1)
  })

  it('si los dos teléfonos marcaron al mismo cliente, cuenta una vez y deshacer quita las dos', async () => {
    const row = (id: string) => ({ id, businessId: biz.id, kind: 'campaignSent' as const, data: { id, key: 'navidad', year: 2026, contactId: 'c1', at: '' }, createdAt: '2026-12-20', updatedAt: '2026-12-20' })
    await db.doc.bulkPut([row('a'), row('b')])
    expect(await campaignSent(biz.id, 'navidad', 2026)).toEqual(['c1'])
    await unmarkCampaignSent(biz.id, 'navidad', 'c1', 2026)
    expect(await campaignSent(biz.id, 'navidad', 2026)).toEqual([])
  })

  it('pasa lo que estaba anotado solo en este teléfono, sin tocar lo de otro negocio', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781234567' })
    const otro = await createBusiness({ name: 'Otro' })
    const beto = await createContact(otro.id, 'customer', { name: 'Beto', phone: '3787654321' })
    await db.meta.put({ key: 'campaign:navidad:2026', value: JSON.stringify([ana.id, beto.id, 'ya-no-existe']) })
    await moveOldCampaignSent(biz.id)
    expect(await campaignSent(biz.id, 'navidad', 2026)).toEqual([ana.id])
    expect(JSON.parse((await db.meta.get('campaign:navidad:2026'))!.value)).toEqual([beto.id])
    await moveOldCampaignSent(otro.id)
    expect(await campaignSent(otro.id, 'navidad', 2026)).toEqual([beto.id])
    expect(await db.meta.get('campaign:navidad:2026')).toBeUndefined()
  })
})

describe('campaña que toca según la fecha', () => {
  it.each([
    ['2026-04-14', 'gracias'], ['2026-04-15', 'madres'], ['2026-05-10', 'madres'], ['2026-05-11', 'gracias'],
    ['2026-07-01', 'clases'], ['2026-08-31', 'clases'], ['2026-11-01', 'buenfin'], ['2026-11-21', 'gracias'],
    ['2026-12-01', 'aguinaldo'], ['2026-12-14', 'aguinaldo'], ['2026-12-15', 'navidad'], ['2026-12-31', 'navidad'], ['2027-01-02', 'gracias'],
  ])('%s → %s', (day, key) => expect(campaignForDate(day)).toBe(key))
})
