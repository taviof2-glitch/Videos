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
