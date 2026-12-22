// Factura electrónica: habla con api/factura.ts (que timbra con Facturapi).
import type { FiscalData } from '../data/types'
import { fetchWithTimeout, noAnswer } from './net'
import { sessionToken } from './runner'

async function token(): Promise<string> {
  if (!navigator.onLine) throw new Error('Sin conexión. Para facturar se necesita internet.')
  const t = await sessionToken().catch(() => undefined)
  if (!t) throw new Error('Entra a tu cuenta en «Cuenta y nube» para facturar.')
  return t
}

// Con mala señal la llamada se quedaba esperando sin fin y el botón no volvía.
const NO_ANSWER = 'No hay conexión. Vuelve a intentar.'
/** Al timbrar, que no llegue la respuesta no quiere decir que no se hizo: repetir a ciegas haría dos facturas. */
const MAYBE_DONE = 'No llegó la respuesta. Puede que la factura sí se haya hecho: revísalo en tu panel de Facturapi antes de repetir.'

async function post<T>(body: { action: string } & Record<string, unknown>, ms = 30_000): Promise<T> {
  const auth = await token()
  const res = await fetchWithTimeout('/api/factura', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: JSON.stringify(body) }, ms).catch((e: unknown) => {
    throw noAnswer(e) ? new Error(body.action === 'create' ? MAYBE_DONE : NO_ANSWER) : e
  })
  const out = (await res.json().catch(() => null)) as (T & { message?: string }) | null
  if (!res.ok || !out) throw new Error(out?.message ?? 'No se pudo hacer la factura. Vuelve a intentar.')
  return out
}

export type CreatedInvoice = { id: string; uuid: string; series: string; folio: string; total: number; status: string; test: boolean }

export const createInvoice = (input: {
  customer?: FiscalData & { rfc: string }
  publicGeneral: boolean
  use: string
  paymentForm: string
  paymentMethod: 'PUE' | 'PPD'
  items: { description: string; quantity: number; unitPrice: number }[]
  taxIncluded: boolean
  productKey: string
  externalId: string
  sendTo?: string
}) => post<CreatedInvoice>({ action: 'create', ...input, customer: input.customer && { legalName: input.customer.legalName, rfc: input.customer.rfc, taxSystem: input.customer.taxSystem, zip: input.customer.zip, email: input.customer.email } }, 45_000)

export const emailInvoice = (id: string, email?: string) => post<{ ok: boolean }>({ action: 'email', id, email })
export const cancelInvoice = (id: string, motive = '02') => post<{ status: string; cancellation: string }>({ action: 'cancel', id, motive })

export async function downloadInvoice(id: string, f: 'pdf' | 'xml'): Promise<Blob> {
  const auth = await token()
  const res = await fetchWithTimeout(`/api/factura?id=${encodeURIComponent(id)}&f=${f}`, { headers: { Authorization: `Bearer ${auth}` } }, 20_000).catch((e: unknown) => {
    throw noAnswer(e) ? new Error(NO_ANSWER) : e
  })
  if (!res.ok) {
    const out = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(out?.message ?? 'No se pudo descargar la factura.')
  }
  return res.blob()
}
