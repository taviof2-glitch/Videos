// «Mis muebles de siempre»: lo que está armado en el Cotizador se guarda con un nombre para sacarlo después con un toque.
// Vive en el negocio, así que se ve en los dos teléfonos. Solo guarda el mueble (medidas y opciones), no el cliente.
import { db } from './db'
import { MAX_FAVORITES, withFavorite, type Favorite } from './favorites'
import type { Business } from './types'

export const listTemplates = (business: Pick<Business, 'quoteTemplates'>): Favorite[] => business.quoteTemplates ?? []

export async function saveTemplate(business: Business, name: string, state: unknown): Promise<void> {
  const cur = (await db.business.get(business.id))?.quoteTemplates ?? business.quoteTemplates
  await db.business.update(business.id, { quoteTemplates: withFavorite(cur, name, state), updatedAt: new Date().toISOString() })
}

export async function removeTemplate(business: Business, name: string): Promise<void> {
  const cur = (await db.business.get(business.id))?.quoteTemplates ?? business.quoteTemplates ?? []
  await db.business.update(business.id, { quoteTemplates: cur.filter((f) => f.name !== name), updatedAt: new Date().toISOString() })
}

export { MAX_FAVORITES as MAX_TEMPLATES }
