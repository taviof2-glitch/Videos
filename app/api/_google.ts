// Calendario de Google: conectar la cuenta, mandar las citas a un calendario propio «Houselite» y desconectar.
// Lo usan api/push.ts (?google=…) y api/daily.ts. (Los archivos con _ no cuentan como función en Vercel.)
// Nunca se escribe en el registro: ni permisos, ni códigos, ni respuestas de Google.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { defaultAlarms } from '../src/data/ics.js'
import { safeZone } from './_cal.js'
import { allowed, SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const API = 'https://www.googleapis.com/calendar/v3/calendars'
const TOKEN = 'https://oauth2.googleapis.com/token'
const COOKIE = '__Host-houselite-google'
/** Pantalla de la app a la que se regresa, con ?google=listo|cancelado|vencido|permiso|fallo. */
const BACK = '/mi-calendario'
/** Cambios por vuelta y calendario; si hay más, el teléfono pide otra. */
const MAX_CHANGES = 150

export type GoogleReq = { method?: string; headers: Record<string, string | string[] | undefined>; query?: Record<string, string | string[] | undefined>; body?: unknown }
export type GoogleRes = { status: (n: number) => GoogleRes; json: (b: unknown) => void; send?: (b: string) => void; setHeader: (k: string, v: string) => void }
export type Sub = { endpoint: string; p256dh: string; auth: string }

/** ¿Están todas las llaves? Si falta una, la app esconde la opción automática. */
export const googleReady = (): boolean =>
  !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET && (process.env.CAL_TOKEN_KEY ?? '').trim().length >= 32 && !!process.env.DIGEST_KEY

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const secret = () => createHash('sha256').update((process.env.CAL_TOKEN_KEY ?? '').trim()).digest()

/** AES-256-GCM. `bind` amarra el texto a su dueño: copiado a otra conexión, ya no abre. */
export function seal(text: string, bind: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', secret(), iv)
  c.setAAD(Buffer.from(bind))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.')
}

export function unseal(sealed: string, bind: string): string {
  const [v, iv, tag, body] = sealed.split('.')
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('cifrado')
  const d = createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64url'), { authTagLength: 16 })
  d.setAAD(Buffer.from(bind))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8')
}

class RpcError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(`base ${status}`)
    this.status = status
    this.code = code
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown>, token = SUPABASE_KEY): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new RpcError(r.status, String(((await r.json().catch(() => ({}))) as { code?: unknown }).code ?? ''))
  return (r.status === 204 ? null : await r.json()) as T
}
const key = () => process.env.DIGEST_KEY ?? ''

// --- Google ---

/** El permiso ya no sirve: hay que volver a conectar. */
class Expired extends Error {}
/** Falla pasajera (sin red, límite de uso, Google caído): se intenta después. */
class Later extends Error {}

type TokenAnswer = { access_token?: string; refresh_token?: string; scope?: string; id_token?: string; error?: string }

async function tokenCall(form: Record<string, string>): Promise<{ ok: boolean; data: TokenAnswer }> {
  const r = await fetch(TOKEN, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? '', client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '', ...form }).toString(),
  })
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as TokenAnswer }
}

async function accessFrom(refresh: string): Promise<string> {
  const { ok, data } = await tokenCall({ grant_type: 'refresh_token', refresh_token: refresh })
  if (ok && data.access_token) return data.access_token
  if (data.error === 'invalid_grant') throw new Expired()
  throw new Later()
}

async function call(access: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  let r: Response
  try {
    r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10_000) })
  } catch {
    throw new Later()
  }
  const data = (r.status === 204 ? {} : await r.json().catch(() => ({}))) as Record<string, unknown>
  if (r.status === 401) throw new Expired()
  if (r.status === 429 || r.status >= 500) throw new Later()
  if (r.status === 403) {
    const reason = String((data.error as { errors?: { reason?: string }[] } | undefined)?.errors?.[0]?.reason ?? '')
    if (/insufficient/i.test(reason)) throw new Expired()
    throw new Later()
  }
  return { status: r.status, data }
}

const gone = (status: number) => status === 404 || status === 410

async function newCalendar(access: string, zone: string): Promise<string> {
  const r = await call(access, 'POST', '', { summary: 'Houselite', timeZone: zone })
  if (typeof r.data.id !== 'string') throw new Later()
  return r.data.id
}

// --- La cita como evento ---

export type WorkRow = { id: string; sig: string | null; deleted: boolean; kind: string | null; date: string | null; time: string | null; title: string | null; address: string | null; done: boolean; alarms: unknown; who: string | null }

const KIND: Record<string, string> = { medir: 'Ir a medir', instalar: 'Instalar', entregar: 'Entregar', recordatorio: 'Recordatorio', otro: 'Otra cita' }

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

// Google acepta 5 avisos por cita, de 0 a 40320 minutos antes (4 semanas).
const alarmsOf = (kind: string, time: string | undefined, chosen: unknown): number[] =>
  [...new Set(Array.isArray(chosen) ? (chosen as unknown[]) : defaultAlarms(kind as Parameters<typeof defaultAlarms>[0], time))]
    .filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= 40320).slice(0, 5)

/** Evento de Google (los textos ya salen de la base sin teléfonos ni montos), o nada si la cita no trae un día que sirva. */
export function googleEvent(r: WorkRow, zone: string): Record<string, unknown> | undefined {
  const start = Date.parse(`${r.date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '') || Number.isNaN(start)) return undefined
  const kind = r.kind ?? 'otro'
  const timed = TIME.test(r.time ?? '')
  // En un evento de todo el día los avisos de Google solo pueden ser antes de la medianoche: sin hora se pone a las 8:00.
  const time = timed ? r.time! : '08:00'
  const wall = (extra: number) => new Date(start + (minutesOf(time) + extra) * 60_000).toISOString().slice(0, 19)
  const what = [r.who, r.title].filter(Boolean).join(' · ')
  return {
    summary: `${KIND[kind] ?? 'Cita'}${what ? `: ${what}` : ''}${timed ? '' : ' (sin hora)'}`,
    start: { dateTime: wall(0), timeZone: zone }, end: { dateTime: wall(timed && kind !== 'recordatorio' ? 90 : 15), timeZone: zone },
    ...(r.address && { location: r.address }), status: 'confirmed', visibility: 'private',
    // Ya hecha: se queda en el calendario pero no suena.
    reminders: { useDefault: false, overrides: r.done ? [] : alarmsOf(kind, timed ? time : undefined, r.alarms).map((minutes) => ({ method: 'popup', minutes })) },
  }
}

// --- Poner al día ---

type Connection = { id: string; business: string; google: string; refresh: string; calendar: string | null; lease: string; rows: WorkRow[] }
/** `leaving`: las de quien ya no es dueño del negocio; no reciben citas, se quitan. */
type Work = { zone: string; busy: number; connections: Connection[]; leaving?: (Omit<Connection, 'rows'> & { shared: boolean })[] }
export type SyncResult = { connections: number; sent: number; removed: number; reconnect: number; /** Falta algo: conviene volver a pedirlo. */ pending: boolean }

const bindOf = (business: string, google: string) => `${business}:${google}`

/** El permiso guardado. Si ya no abre (cambió CAL_TOKEN_KEY o se dañó), nunca va a abrir: hay que volver a conectar. */
function refreshOf(c: Pick<Connection, 'refresh' | 'business' | 'google'>): string {
  try {
    return unseal(c.refresh, bindOf(c.business, c.google))
  } catch {
    throw new Expired()
  }
}

/** Quien dejó de ser dueño ya no debe tener la agenda: se borra de su Google el calendario «Houselite» y aquí su permiso. */
async function leave(c: NonNullable<Work['leaving']>[number]): Promise<void> {
  try {
    const refresh = refreshOf(c)
    if (c.calendar) {
      const { status } = await call(await accessFrom(refresh), 'DELETE', `/${encodeURIComponent(c.calendar)}`)
      if (status >= 300 && !gone(status)) throw new Later()
    }
    if (!c.shared) await revoke(refresh)
  } catch (e) {
    // Sin permiso ya no hay cómo borrar nada en Google; por una falla pasajera se vuelve a intentar después.
    if (!(e instanceof Expired)) throw e
  }
  await rpc('google_calendar_forget', { p_key: key(), p_id: c.id, p_lease: c.lease })
}

/** Guarda un evento. Su id es el de la cita: repetirlo lo reemplaza, no lo duplica. «sin»: ya no existe el calendario. */
async function putEvent(access: string, cal: string, id: string, event: Record<string, unknown>): Promise<'ok' | 'sin' | 'no'> {
  const base = `/${encodeURIComponent(cal)}/events`
  const put = () => call(access, 'PUT', `${base}/${id}?sendUpdates=none`, event)
  let r = await put()
  if (gone(r.status)) {
    r = await call(access, 'POST', `${base}?sendUpdates=none`, { id, ...event })
    if (gone(r.status)) return 'sin'
    if (r.status === 409) r = await put()
  }
  return r.status < 300 ? 'ok' : 'no'
}

async function syncOne(c: Connection, zone: string, deadline: number, check: boolean, out: SyncResult): Promise<'ok' | 'reconectar'> {
  let cal: string | null = c.calendar
  let sent: { id: string; sig: string; day: string }[] = []
  let removed: string[] = []
  let state: 'ok' | 'reconectar' = 'ok'
  let complete = false
  try {
    const access = await accessFrom(refreshOf(c))
    if (cal && check && gone((await call(access, 'GET', `/${encodeURIComponent(cal)}`)).status)) cal = null
    // Segunda vuelta solo si a la mitad se descubre que borraron el calendario.
    for (let turn = 0; turn < 2 && !complete; turn++) {
      const fresh = !cal
      if (!cal) {
        const made = await newCalendar(access, zone)
        // Se apunta en cuanto existe: si la vuelta se corta después, la siguiente usa este y no crea otro con las alarmas repetidas.
        const kept = await rpc<boolean>('google_calendar_done', { p_key: key(), p_id: c.id, p_lease: null, p_calendar: made, p_sent: [], p_gone: [], p_status: null, p_ok: false }).catch(() => false)
        if (!kept) {
          await call(access, 'DELETE', `/${encodeURIComponent(made)}`).catch(() => undefined)
          throw new Later()
        }
        cal = made
        sent = []
        removed = []
      }
      const target: string = cal
      const jobs: (() => Promise<void>)[] = []
      let lost = false
      for (const r of c.rows) {
        const id = r.id.replace(/-/g, '').toLowerCase()
        const event = r.deleted ? undefined : googleEvent(r, zone)
        const sig = event && sha(JSON.stringify(event))
        const had = !fresh && r.sig
        if (event && sig) {
          if (had === sig) continue
          jobs.push(async () => {
            const done = await putEvent(access, target, id, event)
            if (done === 'sin') lost = true
            else if (done === 'ok') sent.push({ id: r.id, sig, day: r.date! })
          })
        } else if (had) {
          jobs.push(async () => {
            const { status } = await call(access, 'DELETE', `/${encodeURIComponent(target)}/events/${id}?sendUpdates=none`)
            if (status < 300 || gone(status)) removed.push(r.id)
          })
        } else if (r.sig) removed.push(r.id)
      }
      const todo = jobs.slice(0, MAX_CHANGES)
      let next = 0
      let failed: unknown
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (next < todo.length && !lost && !failed) {
          if (Date.now() > deadline) {
            failed = new Later()
            return
          }
          await todo[next++]().catch((e: unknown) => { failed ??= e })
        }
      }))
      if (failed) throw failed
      if (lost) {
        cal = null
        continue
      }
      if (jobs.length > todo.length) throw new Later()
      complete = true
    }
    if (!complete) out.pending = true
  } catch (e) {
    if (e instanceof Expired) state = 'reconectar'
    else out.pending = true
  }
  out.sent += sent.length
  out.removed += removed.length
  const noted = await rpc<boolean>('google_calendar_done', { p_key: key(), p_id: c.id, p_lease: c.lease, p_calendar: null, p_sent: sent, p_gone: removed, p_status: state, p_ok: complete })
  // Mientras corría esta vuelta se volvió a conectar (o perdió su turno): lo que diga del permiso viejo ya no cuenta.
  if (noted === false) {
    out.pending = true
    return 'ok'
  }
  if (state === 'reconectar') out.reconnect++
  return state
}

/**
 * Pone al día los calendarios conectados del negocio. Con `token`, comprueba que la sesión sea de ese negocio (basta ser del equipo:
 * así, lo que cambia una persona llega al calendario de la otra). `check`: revisa además que el calendario siga existiendo.
 */
export async function syncBusiness(business: string, o: { token?: string; check?: boolean; deadline?: number; warn?: (subs: Sub[]) => Promise<void> } = {}): Promise<SyncResult> {
  const w = await rpc<Work>('google_calendar_work', { p_key: key(), p_business: business, p_session: o.token !== undefined }, o.token)
  const out: SyncResult = { connections: w.connections.length + w.busy, sent: 0, removed: 0, reconnect: 0, pending: w.busy > 0 }
  const zone = safeZone(w.zone)
  await Promise.all([...(w.leaving ?? []).map((c) => leave(c).catch(() => undefined)), ...w.connections.map(async (c) => {
    try {
      const state = await syncOne(c, zone, o.deadline ?? Date.now() + 40_000, !!o.check, out)
      // Sin este aviso las alarmas dejarían de llegar sin que nadie se entere.
      if (state === 'reconectar' && o.warn) await o.warn(await rpc<Sub[]>('google_calendar_subs', { p_key: key(), p_id: c.id }))
    } catch {
      out.pending = true
    }
  })])
  return out
}

/** Reparación diaria: lo que un teléfono no alcanzó a pedir, y calendarios borrados a mano. */
export async function repairAll(deadline: number, warn?: (subs: Sub[]) => Promise<void>): Promise<number> {
  if (!googleReady()) return 0
  let n = 0
  for (const business of await rpc<string[]>('google_calendar_businesses', { p_key: key() })) {
    if (Date.now() > deadline) break
    await syncBusiness(business, { check: true, deadline, warn }).then((r) => { n += r.connections }, () => undefined)
  }
  return n
}

export const RECONNECT_NOTICE = JSON.stringify({ title: 'Vuelve a conectar tu calendario', body: 'Google dejó de aceptar la conexión: tus citas nuevas no están llegando con alarma. Toca para conectarlo otra vez.', url: BACK, tag: 'calendario-google' })

// --- Las direcciones /api/push?google=… ---

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

function origin(req: GoogleReq): string | undefined {
  const host = (one(req.headers['x-forwarded-host']) || one(req.headers.host)).trim().toLowerCase()
  if (/^localhost(:\d+)?$/.test(host)) return `http://${host}`
  return /^[a-z0-9.-]+(:\d+)?$/.test(host) ? `https://${host}` : undefined
}

const cookie = (value: string, age: number) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`

/** Identificador de la cuenta de Google. Llega directo de Google por conexión segura, por eso basta leerlo. */
function googleSub(idToken: string | undefined): string {
  try {
    const sub = (JSON.parse(Buffer.from((idToken ?? '').split('.')[1], 'base64url').toString('utf8')) as { sub?: unknown }).sub
    return typeof sub === 'string' ? sub : ''
  } catch {
    return ''
  }
}

const revoke = (token: string) =>
  fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString(), signal: AbortSignal.timeout(10_000) }).then((r) => r.ok, () => false)

async function callback(req: GoogleReq): Promise<'listo' | 'cancelado' | 'vencido' | 'permiso' | 'fallo'> {
  const q = req.query ?? {}
  const state = one(q.state)
  const code = one(q.code)
  const mine = one(req.headers.cookie).split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  // Tiene que terminar en el mismo teléfono donde empezó.
  if (!/^[A-Za-z0-9_-]{43}$/.test(state) || mine !== state) return 'vencido'
  const from = await rpc<{ business: string; user: string; verifier: string; label: string } | null>('google_calendar_take', { p_key: key(), p_state_hash: sha(state) })
  if (!from) return 'vencido'
  if (one(q.error)) return one(q.error) === 'access_denied' ? 'cancelado' : 'fallo'
  if (!code) return 'fallo'
  const { ok, data } = await tokenCall({ grant_type: 'authorization_code', code, code_verifier: unseal(from.verifier, sha(state)), redirect_uri: `${origin(req)}/google/callback` })
  if (!ok || !data.access_token) return 'fallo'
  // La persona puede quitar la palomita del calendario en la pantalla de Google.
  if (!(data.scope ?? '').split(' ').includes(SCOPE)) return 'permiso'
  const sub = googleSub(data.id_token)
  if (!data.refresh_token || !sub) return 'fallo'
  const google = sha(`${process.env.GOOGLE_CLIENT_ID}:${sub}`)
  const saved = await rpc<{ id: string; calendar: string | null }>('google_calendar_save', {
    p_key: key(), p_business: from.business, p_user: from.user, p_google: google, p_refresh: seal(data.refresh_token, bindOf(from.business, google)), p_label: from.label,
  })
  // El calendario se crea en la primera puesta al día, que pide el teléfono al regresar (y si no, la revisión diaria).
  return saved.id ? 'listo' : 'fallo'
}

function bearer(req: GoogleReq): string {
  const auth = one(req.headers.authorization)
  return auth.startsWith('Bearer ') ? auth.slice(7) : ''
}

export async function googleHandler(action: string, req: GoogleReq, res: GoogleRes, warn?: (subs: Sub[]) => Promise<void>): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (action === 'callback') {
    if (req.method !== 'GET') return res.status(405).json({ message: 'Método no permitido' })
    const result = googleReady() ? await callback(req).catch(() => 'fallo' as const) : 'fallo'
    res.setHeader('Set-Cookie', cookie('', 0))
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Location', `${BACK}?google=${result}`)
    res.status(302)
    return res.send ? res.send('') : res.json({})
  }
  if (req.method !== 'POST') return res.status(405).json({ message: 'Método no permitido' })
  if (!googleReady()) return action === 'estado' ? res.json({ ready: false, connections: [] }) : res.status(503).json({ message: 'La conexión con Google todavía no está lista.' })
  const token = bearer(req)
  if (!token) return res.status(401).json({ message: 'sin_permiso' })
  let b: Record<string, unknown>
  try {
    b = ((typeof req.body === 'string' ? JSON.parse(req.body) : req.body) ?? {}) as Record<string, unknown>
  } catch {
    return res.status(400).json({ message: 'Petición no válida' })
  }
  const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v) ? v : '')
  const business = uuid(b.businessId)
  if (!business) return res.status(400).json({ message: 'Negocio no válido' })
  try {
    if (action === 'estado') {
      try {
        return res.json({ ready: true, connections: await rpc('google_calendar_status', { p_business: business }, token) })
      } catch (e) {
        // Empleado, o migración sin aplicar: la opción simplemente no sale. Una falla pasajera sí se dice.
        if (e instanceof RpcError && [401, 403, 404].includes(e.status)) return res.json({ ready: false, connections: [] })
        throw e
      }
    }
    if (action === 'start') {
      const base = origin(req)
      if (!base) return res.status(400).json({ message: 'Dirección no válida' })
      if (!(await allowed(token))) return res.status(403).json({ message: 'sin_permiso' })
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(48).toString('base64url')
      await rpc('google_calendar_begin', { p_key: key(), p_business: business, p_state_hash: sha(state), p_verifier: seal(verifier, sha(state)), p_label: typeof b.label === 'string' ? b.label.trim().slice(0, 40) : '' }, token)
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      u.search = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${base}/google/callback`, response_type: 'code', scope: `openid ${SCOPE}`, state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account', hl: 'es-419',
      }).toString()
      res.setHeader('Set-Cookie', cookie(state, 600))
      return res.json({ url: u.toString() })
    }
    if (action === 'sync') return res.json(await syncBusiness(business, { token, warn, check: b.check === true }))
    if (action === 'disconnect') {
      const id = uuid(b.id)
      if (!id) return res.status(400).json({ message: 'Conexión no válida' })
      const args = { p_key: key(), p_business: business, p_id: id }
      const c = await rpc<{ refresh: string; calendar: string | null; google: string; shared: boolean } | null>('google_calendar_drop', { ...args, p_final: false }, token)
      let clean = true
      if (c) {
        // Quita el calendario «Houselite» (con sus alarmas) y luego el permiso. Si Google no deja, igual se desconecta y se avisa.
        try {
          const refresh = unseal(c.refresh, bindOf(business, c.google))
          if (c.calendar) {
            const access = await accessFrom(refresh)
            const { status } = await call(access, 'DELETE', `/${encodeURIComponent(c.calendar)}`)
            clean = status < 300 || gone(status)
          }
          if (!c.shared) await revoke(refresh)
        } catch {
          clean = false
        }
        await rpc('google_calendar_drop', { ...args, p_final: true }, token)
      }
      return res.json({ ok: true, clean })
    }
    return res.status(404).json({ message: 'No existe' })
  } catch (e) {
    if (e instanceof RpcError) {
      if (e.status === 401 || e.status === 403 || e.code === '42501') return res.status(403).json({ message: 'sin_permiso' })
      if (e.code === '55P03') return res.status(409).json({ message: 'Tu calendario se está poniendo al día. Espera un minuto y vuelve a intentar.' })
      if (e.code === '53400') return res.status(429).json({ message: 'Fueron muchos intentos. Espera 10 minutos.' })
    }
    return res.status(502).json({ message: 'No se pudo hablar con el calendario. Vuelve a intentar.' })
  }
}
