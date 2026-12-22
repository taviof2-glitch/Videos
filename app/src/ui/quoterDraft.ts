// Borrador del Cotizador: lo que llevas se guarda en este teléfono para que no se pierda
// al cambiar de pestaña, cerrar la app o que el teléfono la saque de memoria.
const KEY = (businessId: string) => `houselite-cotizador-${businessId}`
const VERSION = 1

/** Lo guardado es JSON suelto: cada campo se revisa al usarlo y, si no viene, se usa el valor de siempre. */
export type QuoterDraft = Record<string, unknown>

export function loadQuoterDraft(businessId: string): QuoterDraft {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(businessId)) ?? 'null') as (QuoterDraft & { v?: number }) | null
    return d && typeof d === 'object' && d.v === VERSION ? d : {}
  } catch { return {} }
}

export function saveQuoterDraft(businessId: string, draft: QuoterDraft): void {
  try { localStorage.setItem(KEY(businessId), JSON.stringify({ ...draft, v: VERSION })) } catch { /* sin espacio: se queda solo en memoria */ }
}

/** Valor del borrador si es del mismo tipo que el de siempre; si no, el de siempre. */
export function pick<T>(draft: QuoterDraft, key: string, fallback: T): T {
  const v = draft[key]
  if (v === undefined || v === null) return fallback
  if (Array.isArray(fallback) !== Array.isArray(v)) return fallback
  if (fallback !== undefined && fallback !== null && typeof v !== typeof fallback) return fallback
  if (typeof fallback === 'object' && fallback !== null && !Array.isArray(fallback)) return { ...fallback, ...(v as object) }
  return v as T
}

/**
 * Medidas y precios con que abre un trabajo de cotizador propio (picnic, tapizado, tarima, anuncio). Lo que se está armando
 * toma los precios de hoy del negocio; en una cotización ya guardada mandan los precios con que se hizo.
 */
export function startSpec<T extends object>(draft: QuoterDraft, key: string, factory: T, prices: Partial<T> | undefined): T {
  const mine = pick<Partial<T>>(draft, key, {})
  return draft.quoteId ? { ...factory, ...prices, ...mine } : { ...factory, ...mine, ...prices }
}

/** Opciones del producto como recién abierto. La distancia (`km`) es de la obra, no del mueble: no va aquí. */
export const F0 = { q: '1', suave: true, pint: false, cub: true, xmat: '0', xhrs: '0' }
export type QuoterF = typeof F0 & { type: string; km: string }

/** Al cambiar de mueble todo vuelve a como recién abierto: cubierta, pintado, extras y cantidad del anterior no se arrastran. */
export const nextF = (prev: QuoterF, type: string): QuoterF => ({ ...F0, type, km: prev.km })

/** Piezas y juegos se cuentan enteros: lo que se ve es lo que se cobra. */
export const wholeQty = (unit: string, q: number): number => (/^(piezas?|juegos?)$/.test(unit) && q > 0 ? Math.max(1, Math.round(q)) : q)

/** Donde antes se guardaban, solo en este teléfono, los precios de picnic, tapizados, tarima y anuncios. */
const LOCAL_PRICES = { picnic: 'houselite-picnic', tapiz: 'houselite-tapiz2', tarima: 'houselite-tarima', anuncio: 'houselite-anuncio' } as const

/** Los precios que quedaron en este teléfono (para subirlos una vez al negocio); `undefined` si no hay. */
export function localPrices(): Partial<Record<keyof typeof LOCAL_PRICES, object>> | undefined {
  const out: Partial<Record<keyof typeof LOCAL_PRICES, object>> = {}
  for (const k of Object.keys(LOCAL_PRICES) as (keyof typeof LOCAL_PRICES)[]) {
    try { const v: unknown = JSON.parse(localStorage.getItem(LOCAL_PRICES[k]) ?? 'null'); if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = v } catch { /* guardado dañado: se ignora */ }
  }
  return Object.keys(out).length ? out : undefined
}

export function clearLocalPrices(): void {
  try { for (const k of Object.values(LOCAL_PRICES)) localStorage.removeItem(k) } catch { /* sin acceso al almacenamiento */ }
}
