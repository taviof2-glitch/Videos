// Liga de cobro con tarjeta (Mercado Pago, Checkout Pro). Opcional: solo funciona si el dueño guardó su llave de
// Mercado Pago en Vercel (MP_ACCESS_TOKEN). La app manda el concepto y el monto; aquí se crea la liga y se regresa.
// Vive dentro de api/factura.ts (POST /api/factura?cobro=1) porque el plan de Vercel solo deja 12 funciones.
// No se le manda nada al cliente: el dueño decide a quién pasarle la liga.
import { allowed } from './_auth.js'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

type Body = { title?: string; amountCents?: number; reference?: string }

export async function payLinkHandler(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return json({ message: 'Entra a tu cuenta en «Cuenta y nube» para hacer ligas de cobro.' }, 401)
  if (!process.env.MP_ACCESS_TOKEN) return json({ error: 'sin_llave', message: 'El cobro con tarjeta no está activado: falta la llave de Mercado Pago en Vercel (MP_ACCESS_TOKEN).' }, 503)
  try {
    if (!(await allowed(token))) return json({ message: 'Tu sesión no tiene un negocio en la cuenta.' }, 403)
  } catch {
    return json({ message: 'No se pudo comprobar tu sesión. Intenta de nuevo.' }, 502)
  }
  const b = (await request.json().catch(() => null)) as Body | null
  const cents = Math.round(Number(b?.amountCents))
  const title = String(b?.title ?? '').trim().slice(0, 120)
  if (!title || !(cents >= 100) || cents > 100_000_000) return json({ message: 'Falta el concepto o el monto no es válido.' }, 400)
  const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ title, quantity: 1, unit_price: cents / 100, currency_id: 'MXN' }], external_reference: String(b?.reference ?? '').slice(0, 60) || undefined, statement_descriptor: 'HOUSE LITE' }),
  }).catch(() => null)
  if (!r) return json({ message: 'No se pudo conectar con Mercado Pago. Intenta de nuevo.' }, 502)
  const out = (await r.json().catch(() => null)) as { id?: string; init_point?: string; message?: string } | null
  if (!r.ok || !out?.init_point) return json({ message: out?.message ? `Mercado Pago: ${out.message}` : `Mercado Pago respondió con error (${r.status}).` }, 502)
  return json({ id: out.id, url: out.init_point })
}
