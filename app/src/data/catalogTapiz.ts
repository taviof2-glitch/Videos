// Tapizados en el catálogo: un producto «sobre pedido» por cada tipo, con su medida estándar, su precio del Cotizador
// (sin flete) y, si se da, su dibujo como foto. Si ya existe (mismo nombre), solo se actualizan precio y descripción.
import { ensureCategory } from './categories'
import { createProduct, listProducts, updateProduct } from './products'
import { calcQuote, quoterSettings, TAPIZ_KEY, type QuoterForm } from './quoter'
import { TAPIZ_KINDS, tapizOf, tapizSummary, type TapizKind, type TapizSpec } from './tapiz'
import type { Business } from './types'

export const TAPIZ_CATEGORY = 'Tapizados'

/** Precio estándar de un tipo (una pieza, sin flete) con los precios de tela, espuma y madera dados. */
export function tapizStandardPrice(business: Pick<Business, 'quoter'>, kind: TapizKind, prices: Partial<TapizSpec> = {}): number {
  const { cfg, types, mats, over } = quoterSettings(business)
  const f = { type: TAPIZ_KEY, q: 1, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tapiz: tapizOf(kind, prices) } as unknown as QuoterForm
  return calcQuote(cfg, types, f, mats, over).priceCents
}

export async function addTapizToCatalog(business: Business, opts: { prices?: Partial<TapizSpec>; photos?: Partial<Record<TapizKind, Blob>> } = {}): Promise<{ added: number; updated: number }> {
  const cat = await ensureCategory(business.id, 'product', TAPIZ_CATEGORY)
  const existing = new Map((await listProducts(business.id)).map((p) => [p.name.trim().toLowerCase(), p]))
  let added = 0, updated = 0
  for (const kind of Object.keys(TAPIZ_KINDS) as TapizKind[]) {
    const name = TAPIZ_KINDS[kind].n
    const priceCents = tapizStandardPrice(business, kind, opts.prices)
    const description = `${tapizSummary(tapizOf(kind))}. Hecho sobre pedido: se puede hacer a tu medida y en la tela que elijas (el precio cambia).`
    const photo = opts.photos?.[kind]
    const p = existing.get(name.toLowerCase())
    if (p) {
      await updateProduct(p.id, { priceCents, description, ...(!p.photos.length && photo && { photos: [photo] }) })
      updated++
    } else {
      await createProduct(business.id, { name, priceCents, description, categoryId: cat.id, madeToOrder: true, visibleInCatalog: true, ...(photo && { photos: [photo] }) })
      added++
    }
  }
  return { added, updated }
}
