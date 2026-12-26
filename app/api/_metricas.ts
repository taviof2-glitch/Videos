// El gadget del celular lee aquí los totales del negocio: api/galeria.ts?metricas=<enlace>.
// Solo números (0025_metrics_feed.sql). El enlace nunca se escribe en los registros.
import { SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

type Res = { status: (n: number) => Res; setHeader: (k: string, v: string) => void; send: (b: string) => void }

export async function sendMetrics(token: string, res: Res): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  const fail = (code: number) => res.status(code).send(JSON.stringify({ error: code === 404 ? 'No existe.' : 'Intenta más tarde.' }))
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return fail(404)
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/metrics_feed_read`, { method: 'POST', signal: AbortSignal.timeout(8_000), headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }) })
    // 503 y no 404: así el gadget conserva los números que ya tenía y vuelve a intentar.
    if (!r.ok) return fail(503)
    const data = (await r.json()) as unknown
    return data ? res.status(200).send(JSON.stringify(data)) : fail(404)
  } catch {
    return fail(503)
  }
}
