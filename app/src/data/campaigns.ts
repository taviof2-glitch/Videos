// Campañas de temporada: un mensaje para clientes que ya compraron. No se manda nada solo: el dueño toca
// «WhatsApp» con cada cliente y el mensaje se abre listo para enviar. Lo «ya enviado» solo anota ese toque.
import { db } from './db'
import { listDocs, removeDoc, saveDoc } from './docs'
import { dayKey } from './dates'
import type { Contact } from './types'

export type Campaign = { key: string; name: string; text: string }

export const CAMPAIGNS: Campaign[] = [
  { key: 'navidad', name: 'Navidad y fin de año', text: 'Hola {nombre} 👋, le saluda {negocio}. Se acercan las fiestas: si quiere estrenar cocina, closet o mueble de TV antes de Navidad, todavía hay lugares en el taller. ¿Le preparo una cotización sin compromiso?' },
  { key: 'aguinaldo', name: 'Aguinaldo', text: 'Hola {nombre}, le saluda {negocio}. Aproveche su aguinaldo para el mueble que tiene pendiente: le damos facilidades con anticipo y abonos. ¿Le mando una cotización?' },
  { key: 'madres', name: 'Día de las Madres', text: 'Hola {nombre} 🌷, le saluda {negocio}. Para el 10 de mayo, una cocina o un closet nuevo es el regalo que dura años. Agende su visita para medir sin costo.' },
  { key: 'clases', name: 'Regreso a clases', text: 'Hola {nombre}, le saluda {negocio}. Para el regreso a clases hacemos escritorios, libreros y repisas a la medida del cuarto de los niños. ¿Le cotizo uno?' },
  { key: 'buenfin', name: 'Buen Fin', text: 'Hola {nombre}, le saluda {negocio}. Este Buen Fin tenemos precio especial en muebles a la medida que se aparten con anticipo. ¿Le interesa que le cotice algo?' },
  { key: 'gracias', name: 'Gracias y recomendación', text: 'Hola {nombre}, le saluda {negocio}. Gracias otra vez por su confianza. Si algún familiar o amigo necesita muebles a la medida, con gusto lo atendemos. ¿Todo bien con su mueble?' },
]

export const fillCampaign = (text: string, o: { name: string; business: string }) => text.replaceAll('{nombre}', o.name.split(' ')[0] || '').replaceAll('{negocio}', o.business)

export type CampaignTarget = { contact: Contact; lastBuy: string; total: number }

/** Clientes con teléfono que compraron alguna vez (o en los últimos `months` meses), del más reciente al más viejo. `today` y los días de compra van en la zona del negocio. */
export async function campaignTargets(businessId: string, contacts: Contact[], months: number | undefined, today: string, timeZone: string): Promise<CampaignTarget[]> {
  const sales = await db.txn.where('[businessId+type]').equals([businessId, 'sale']).filter((t) => !t.deletedAt && !!t.contactId).toArray()
  const by = new Map<string, { lastBuy: string; total: number }>()
  for (const t of sales) {
    const cur = by.get(t.contactId!) ?? { lastBuy: '', total: 0 }
    by.set(t.contactId!, { lastBuy: t.date > cur.lastBuy ? t.date : cur.lastBuy, total: cur.total + t.amountCents })
  }
  const since = months ? new Date(Date.parse(`${today}T12:00:00Z`) - months * 30.44 * 86_400_000).toISOString().slice(0, 10) : ''
  return contacts
    .filter((c) => !c.deletedAt && (c.phone ?? '').replace(/\D/g, '').length >= 10 && by.has(c.id) && dayKey(by.get(c.id)!.lastBuy, timeZone) >= since)
    .map((c) => ({ contact: c, ...by.get(c.id)! }))
    .sort((a, b) => b.lastBuy.localeCompare(a.lastBuy))
}

/** La campaña que toca según la fecha (`today` = AAAA-MM-DD): con esa abre la pantalla. */
export function campaignForDate(today: string): string {
  const md = today.slice(5)
  if (md >= '04-15' && md <= '05-10') return 'madres'
  if (md >= '07-01' && md <= '08-31') return 'clases'
  if (md >= '11-01' && md <= '11-20') return 'buenfin'
  if (md >= '12-01' && md <= '12-14') return 'aguinaldo'
  if (md >= '12-15') return 'navidad'
  return 'gracias'
}

/** Un «ya le escribí»: cada uno es su propia fila sincronizada, para que el otro teléfono también lo vea. */
export type CampaignSent = { id: string; key: string; year: number; contactId: string; at: string }

const yearNow = () => new Date().getFullYear()

async function sentRows(businessId: string, key: string, year: number): Promise<CampaignSent[]> {
  return (await listDocs<CampaignSent>(businessId, 'campaignSent')).filter((d) => d.key === key && d.year === year)
}

/** A quién ya se le mandó esta campaña este año (clientes sin repetir, aunque los dos teléfonos lo hayan marcado). */
export async function campaignSent(businessId: string, key: string, year = yearNow()): Promise<string[]> {
  return [...new Set((await sentRows(businessId, key, year)).map((d) => d.contactId))]
}

export async function markCampaignSent(businessId: string, key: string, contactId: string, year = yearNow()): Promise<void> {
  if ((await sentRows(businessId, key, year)).some((d) => d.contactId === contactId)) return
  await saveDoc<CampaignSent>(businessId, 'campaignSent', { id: crypto.randomUUID(), key, year, contactId, at: new Date().toISOString() })
}

/** Quita la marca (por si se tocó «WhatsApp» y no se mandó). */
export async function unmarkCampaignSent(businessId: string, key: string, contactId: string, year = yearNow()): Promise<void> {
  for (const d of await sentRows(businessId, key, year)) if (d.contactId === contactId) await removeDoc(d.id)
}

/**
 * Antes lo enviado se anotaba solo en cada teléfono (tabla `meta`, llave `campaign:<campaña>:<año>`). Esto lo pasa una
 * vez a filas sincronizadas, solo de los clientes de este negocio, y borra lo viejo.
 */
export async function moveOldCampaignSent(businessId: string): Promise<void> {
  const old = await db.meta.where('key').startsWith('campaign:').toArray()
  for (const m of old) {
    const [, key, year] = m.key.split(':')
    let ids: string[] = []
    try { ids = JSON.parse(m.value) as string[] } catch { /* dañado: se descarta */ }
    const rest: string[] = []
    for (const id of ids) {
      const c = await db.contact.get(id)
      if (c && c.businessId !== businessId) rest.push(id)
      else if (c) await markCampaignSent(businessId, key, id, Number(year))
    }
    if (rest.length) await db.meta.put({ key: m.key, value: JSON.stringify(rest) })
    else await db.meta.delete(m.key)
  }
}
