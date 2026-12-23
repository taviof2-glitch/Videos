// Resumen del día: lo llama el cron de Vercel a las 8:00 (hora de Tepatitlán) y manda un aviso push
// a los teléfonos de cada negocio con lo que hay hoy (citas, entregas, cotizaciones sin respuesta, cobros vencidos).
import webpush from 'web-push'
import { buildDigest, buildWeekly, isSunday, todayIn, type DigestRow } from '../src/data/digest.js'
import { SUPABASE_KEY, SUPABASE_URL } from './_auth.js'
import { repairAll } from './_google.js'
import { warnReconnect } from './push.js'

type Req = { method?: string; headers: Record<string, string | string[] | undefined> }
type Res = { status: (n: number) => Res; json: (b: unknown) => void }
// Leer los datos de todos los negocios y hacer el respaldo puede pasar de los 10 s que da Vercel por omisión.
export const config = { maxDuration: 60 }

type Biz = { businessId: string; subs: { endpoint: string; p256dh: string; auth: string }[] | null; rows: DigestRow[] }

export default async function handler(req: Req, res: Res) {
  const deadline = Date.now() + 45_000
  const secret = process.env.CRON_SECRET
  if (!secret || String(req.headers.authorization ?? '') !== `Bearer ${secret}`) return res.status(401).json({ message: 'sin_permiso' })
  const digest = await sendDigest().catch(() => ({ status: 502, body: { message: 'No se pudo mandar el resumen' } }))
  // Al final: los calendarios de Google se ponen al día con lo que ningún teléfono alcanzó a pedir. No dependen de que los avisos estén configurados ni de que hayan salido.
  const calendars = await repairAll(deadline, warnReconnect).catch(() => -1)
  return res.status(digest.status).json({ ...digest.body, calendars })
}

async function sendDigest(): Promise<{ status: number; body: Record<string, unknown> }> {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv || !process.env.DIGEST_KEY) return { status: 503, body: { message: 'Falta configurar los avisos' } }

  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' }
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/push_digest_data`, { method: 'POST', headers, body: JSON.stringify({ p_key: process.env.DIGEST_KEY }) })
  if (!r.ok) return { status: 502, body: { message: 'No se pudieron leer los datos' } }
  const list = (await r.json()) as Biz[]
  // Respaldo semanal en la nube (el servidor hace uno cada 6 días como mínimo y guarda los últimos 8).
  const backups: number = await fetch(`${SUPABASE_URL}/rest/v1/rpc/make_weekly_backups`, { method: 'POST', headers, body: JSON.stringify({ p_key: process.env.DIGEST_KEY }) }).then((x) => (x.ok ? (x.json() as Promise<number>) : -1), () => -1)
  // Si el respaldo falla nadie se enteraba: se avisa al teléfono junto con el resumen del día.
  const backupFailed = JSON.stringify({ title: '⚠️ No se pudo hacer el respaldo en la nube', body: 'Baja una copia en Más → Copia de seguridad y avísale a quien te ayuda con la app.', url: '/mas', tag: 'respaldo-fallo' })

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:avisos@houselite.app', pub, priv)
  let sent = 0
  for (const b of list) {
    const payloads: string[] = backups === -1 ? [backupFailed] : []
    try {
      const d = buildDigest(b.rows ?? [])
      payloads.push(JSON.stringify({ title: d.title, body: d.body, url: '/agenda', tag: 'resumen-del-dia' }))
      const tz = ((b.rows ?? []).find((r) => r.tbl === 'business')?.data as { timezone?: string } | undefined)?.timezone || 'America/Mexico_City'
      if (isSunday(tz)) {
        const w = buildWeekly(b.rows ?? [])
        payloads.push(JSON.stringify({ title: w.title, body: w.body, url: '/estadisticas', tag: `semana-${todayIn(tz)}` }))
      }
    } catch {
      // Un negocio con datos raros (p. ej. una moneda que no existe) no deja sin resumen a los demás.
    }
    await Promise.all((b.subs ?? []).flatMap((s) => payloads.map(async (payload) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 6 })
        sent++
      } catch {
        // Suscripciones vencidas se limpian cuando alguien manda un aviso desde la app (api/push.ts).
      }
    })))
  }
  return { status: 200, body: { businesses: list.length, sent, backups } }
}
