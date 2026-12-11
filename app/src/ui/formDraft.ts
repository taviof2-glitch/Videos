// Borrador de un formulario nuevo (venta, gasto): si sales a media captura, al volver sigue lo que llevabas.
// Vive en este teléfono y caduca solo, para que no aparezca una venta vieja días después.
import { pick, type QuoterDraft } from './quoterDraft'

const KEY = (form: string, businessId: string) => `houselite-borrador-${form}-${businessId}`
const HOURS = 12

export function loadFormDraft(form: string, businessId: string, now = Date.now()): QuoterDraft {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(form, businessId)) ?? 'null') as (QuoterDraft & { at?: number }) | null
    if (!d || typeof d !== 'object' || typeof d.at !== 'number' || now - d.at > HOURS * 3_600_000 || now < d.at) return {}
    return d
  } catch { return {} }
}

export function saveFormDraft(form: string, businessId: string, draft: QuoterDraft, now = Date.now()): void {
  try { localStorage.setItem(KEY(form, businessId), JSON.stringify({ ...draft, at: now })) } catch { /* sin espacio: se queda en memoria */ }
}

export function clearFormDraft(form: string, businessId: string): void {
  try { localStorage.removeItem(KEY(form, businessId)) } catch { /* nada que borrar */ }
}

export { pick }
