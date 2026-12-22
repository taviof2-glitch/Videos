// Liga de cobro con tarjeta: habla con api/_cobro.ts por /api/factura?cobro=1 (Mercado Pago).
import { sessionToken } from './runner'

/** Crea una liga de Mercado Pago por ese monto. El dueño decide a quién mandarla. */
export async function payLink(input: { title: string; amountCents: number; reference: string }): Promise<string> {
  if (!navigator.onLine) throw new Error('Sin conexión. Para hacer la liga se necesita internet.')
  const t = await sessionToken().catch(() => undefined)
  if (!t) throw new Error('Entra a tu cuenta en «Cuenta y nube» para hacer ligas de cobro.')
  const res = await fetch('/api/factura?cobro=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify(input) })
  const out = (await res.json().catch(() => null)) as { url?: string; message?: string } | null
  if (!res.ok || !out?.url) throw new Error(out?.message ?? 'No se pudo hacer la liga de cobro. Vuelve a intentar.')
  return out.url
}
