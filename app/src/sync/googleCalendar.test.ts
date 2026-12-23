// Calendario de Google (api/_google.ts por /api/push?google=…) contra un Google falso y una base simulada.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import daily from '../../api/daily'
import push from '../../api/push'
import { googleEvent, repairAll, seal, syncBusiness, unseal, type WorkRow } from '../../api/_google'

const BIZ = '11111111-1111-4111-8111-111111111111'
const CON = '22222222-2222-4222-8222-222222222222'
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const cita = (n: number, x: Partial<WorkRow> = {}): WorkRow => ({ id: `aaaaaaaa-0000-4000-8000-00000000000${n}`, sig: null, deleted: false, kind: 'medir', date: '2027-01-15', time: '10:30', title: 'Closet', address: 'Morelos 12', done: false, alarms: null, who: 'Marta', ...x })
const eid = (r: WorkRow) => r.id.replace(/-/g, '')

type Ev = Record<string, unknown> & { status?: string }
/** Google y la base, en memoria. */
class World {
  calendars = new Map<string, Map<string, Ev>>()
  rows: WorkRow[] = []
  sigs = new Map<string, string>()
  calendar: string | null = null
  status = 'ok'
  states = new Map<string, Record<string, string>>()
  saved: Record<string, unknown> | undefined
  dropped = false
  /** El permiso cifrado que está guardado. */
  kept: string | undefined
  revoked: string[] = []
  refreshError = ''
  eventStatus = 0
  scope = `openid ${SCOPE}`
  challenge = ''
  calls: string[] = []
  sessions: string[] = []
  forbidden = false
  leaving = false
  forgotten = false
  /** Lo que contesta la base al terminar la vuelta. */
  noted = true
  fetch = async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status })
    if (url.pathname.includes('/rpc/') || url.pathname.includes('/auth/v1/')) {
      const fn = url.pathname.split('/').pop()!
      const a = JSON.parse(String(init.body ?? '{}')) as Record<string, never>
      this.sessions.push(`${fn}:${(init.headers as Record<string, string>).Authorization}`)
      if (this.forbidden) return json({ code: '42501', message: 'sin permiso' }, 403)
      switch (fn) {
        case 'user': return json({ id: 'u' })
        case 'sync_my_businesses': return json([{ business_id: BIZ }])
        case 'google_calendar_begin': this.states.set(a.p_state_hash, { business: BIZ, user: 'u', verifier: a.p_verifier, label: a.p_label }); return json(null, 204)
        case 'google_calendar_take': { const s = this.states.get(a.p_state_hash); this.states.delete(a.p_state_hash); return json(s ?? null) }
        case 'google_calendar_save': this.saved = a; this.status = 'ok'; return json({ id: CON, calendar: this.calendar })
        case 'google_calendar_businesses': return json(this.status === 'ok' ? [BIZ] : [])
        case 'google_calendar_status': return json([{ id: CON, label: 'Yo', status: this.status, mine: true }])
        case 'google_calendar_subs': return json([{ endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' }])
        case 'google_calendar_work': return json({ zone: 'America/Mexico_City', busy: 0, leaving: this.leaving ? [{ id: CON, business: BIZ, google: 'g', refresh: this.kept ??= seal('renueva-secreto', `${BIZ}:g`), calendar: this.calendar, lease: 'L', shared: false }] : [], connections: this.status !== 'ok' || this.leaving ? [] : [{ id: CON, business: BIZ, google: 'g', refresh: this.kept ??= seal('renueva-secreto', `${BIZ}:g`), calendar: this.calendar, lease: 'L', rows: this.rows.map((r) => ({ ...r, sig: this.sigs.get(r.id) ?? null })) }] })
        case 'google_calendar_done':
          if (a.p_calendar) { this.calendar = a.p_calendar; this.sigs.clear() }
          for (const s of a.p_sent as { id: string; sig: string }[]) this.sigs.set(s.id, s.sig)
          for (const g of a.p_gone as string[]) this.sigs.delete(g)
          if (a.p_status) this.status = a.p_status
          return json(a.p_lease ? this.noted : true)
        case 'google_calendar_forget': this.forgotten = true; return json(true)
        case 'google_calendar_drop':
          if (a.p_final) { this.dropped = true; return json({ ok: true }) }
          return json({ refresh: seal('renueva-secreto', `${BIZ}:g`), calendar: this.calendar, google: 'g', shared: false })
      }
      throw new Error(`función inesperada ${fn}`)
    }
    this.calls.push(`${method} ${url.pathname}`)
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const f = new URLSearchParams(String(init.body))
      if (f.get('grant_type') === 'refresh_token') return this.refreshError ? json({ error: this.refreshError }, 400) : json({ access_token: 'acceso' })
      const { createHash } = await import('node:crypto')
      if (createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') !== this.challenge) return json({ error: 'invalid_grant' }, 400)
      return json({ access_token: 'acceso', refresh_token: 'renueva-secreto', scope: this.scope, id_token: `x.${Buffer.from(JSON.stringify({ sub: '123' })).toString('base64url')}.y` })
    }
    if (url.pathname === '/revoke') { this.revoked.push(String(init.body)); return json({}) }
    const [, cal, , ev] = url.pathname.match(/\/calendars(?:\/([^/]+))?(\/events)?(?:\/([^/]+))?$/) ?? []
    const body = init.body ? (JSON.parse(String(init.body)) as Ev) : {}
    if (!cal) { const id = `cal${this.calendars.size + 1}`; this.calendars.set(id, new Map()); return json({ id }) }
    const c = this.calendars.get(cal)
    if (!c) return json({}, 404)
    if (!url.pathname.includes('/events')) {
      if (method === 'DELETE') { this.calendars.delete(cal); return json(null, 204) }
      return json({ id: cal })
    }
    if (this.eventStatus) return json({}, this.eventStatus)
    if (method === 'POST') { if (c.has(String(body.id))) return json({}, 409); c.set(String(body.id), body); return json(body) }
    if (!c.has(ev)) return json({}, 404)
    if (method === 'DELETE') { c.delete(ev); return json(null, 204) }
    c.set(ev, body)
    return json(body)
  }
  get events() { return this.calendars.get(this.calendar ?? '') ?? new Map<string, Ev>() }
}

type Out = { code: number; headers: Record<string, string>; body: Record<string, unknown> }
async function ask(action: string, o: { method?: string; body?: unknown; query?: Record<string, string>; cookie?: string; token?: string | null } = {}): Promise<Out> {
  const out: Out = { code: 200, headers: {}, body: {} }
  const res = { status: (n: number) => { out.code = n; return res }, json: (b: unknown) => void (out.body = b as never), send: () => undefined, setHeader: (k: string, v: string) => void (out.headers[k] = v) }
  await push({ method: o.method ?? 'POST', headers: { host: 'casa.example', cookie: o.cookie, authorization: o.token === null ? undefined : `Bearer ${o.token ?? 'sesion'}` }, query: { google: action, ...o.query }, body: { businessId: BIZ, ...(o.body as object) } }, res)
  return out
}

let w: World
let logs: string[]
beforeEach(() => {
  w = new World()
  logs = []
  vi.stubGlobal('fetch', w.fetch)
  for (const [k, v] of Object.entries({ GOOGLE_CLIENT_ID: 'cliente', GOOGLE_CLIENT_SECRET: 'secreto-cliente', CAL_TOKEN_KEY: 'k'.repeat(40), DIGEST_KEY: 'llave', ALLOWED_BUSINESS_IDS: BIZ })) vi.stubEnv(k, v)
  for (const m of ['log', 'error', 'warn', 'info'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')))
})
afterEach(() => {
  expect(logs).toEqual([]) // nada de esto escribe en el registro
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function start() {
  const r = await ask('start', { body: { label: 'Teléfono de Juan' } })
  const url = new URL(String(r.body.url))
  w.challenge = url.searchParams.get('code_challenge')!
  return { url, state: url.searchParams.get('state')!, cookie: r.headers['Set-Cookie'].split(';')[0] }
}
const back = async (query: Record<string, string>, cookie: string) => (await ask('callback', { method: 'GET', query, cookie, token: null })).headers.Location

describe('conectar', () => {
  it('pide solo calendarios creados por la app, con PKCE, y guarda el permiso cifrado', async () => {
    const { url, state, cookie } = await start()
    expect(url.searchParams.get('scope')).toBe(`openid ${SCOPE}`)
    expect(url.searchParams.get('redirect_uri')).toBe('https://casa.example/google/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect([...w.states.keys()]).not.toContain(state) // en la base solo su huella
    expect(await back({ state, code: 'c' }, cookie)).toBe('/mi-calendario?google=listo')
    expect(JSON.stringify(w.saved)).not.toContain('renueva-secreto')
    expect(unseal(String(w.saved!.p_refresh), `${BIZ}:${String(w.saved!.p_google)}`)).toBe('renueva-secreto')
  })

  it('el código de regreso sirve una vez y solo en el teléfono donde empezó', async () => {
    const { state, cookie } = await start()
    expect(await back({ state, code: 'c' }, '')).toContain('vencido')
    expect(await back({ state, code: 'c' }, cookie)).toContain('listo')
    expect(await back({ state, code: 'c' }, cookie)).toContain('vencido')
  })

  it('cancelar o quitar la casilla del calendario se dice, sin guardar nada', async () => {
    const a = await start()
    expect(await back({ state: a.state, error: 'access_denied' }, a.cookie)).toContain('cancelado')
    const b = await start()
    w.scope = 'openid'
    expect(await back({ state: b.state, code: 'c' }, b.cookie)).toContain('permiso')
    expect(w.saved).toBeUndefined()
  })

  it('sin las llaves de Google la opción no sale y la app sigue', async () => {
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '')
    expect((await ask('estado')).body).toEqual({ ready: false, connections: [] })
    expect((await ask('start')).code).toBe(503)
    expect(await repairAll(Date.now() + 1000)).toBe(0)
    expect(w.sessions).toEqual([])
  })

  it('un empleado con cuenta propia no ve la opción ni la puede usar', async () => {
    w.forbidden = true
    expect((await ask('estado')).body).toEqual({ ready: false, connections: [] })
    expect((await ask('sync')).code).toBe(403)
    expect((await ask('disconnect', { body: { id: CON } })).code).toBe(403)
    expect((await ask('sync', { token: null })).code).toBe(401)
  })

  it('un permiso cifrado no abre en otra conexión ni alterado', () => {
    const s = seal('hola', 'a')
    expect(() => unseal(s, 'b')).toThrow()
    expect(() => unseal(`${s.slice(0, -2)}xx`, 'a')).toThrow()
  })
})

describe('poner al día', () => {
  it('dos vueltas no duplican ni vuelven a mandar lo que no cambió', async () => {
    w.rows = [cita(1), cita(2)]
    expect((await ask('sync')).body).toMatchObject({ connections: 1, sent: 2, pending: false })
    expect(w.events.size).toBe(2)
    expect(w.events.get(eid(w.rows[0]))).toMatchObject({ summary: 'Ir a medir: Marta · Closet', location: 'Morelos 12', start: { dateTime: '2027-01-15T10:30:00', timeZone: 'America/Mexico_City' }, end: { dateTime: '2027-01-15T12:00:00' }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 60 }] } })
    w.calls = []
    expect((await ask('sync')).body).toMatchObject({ sent: 0, removed: 0 })
    expect(w.calls.filter((c) => c.includes('/events'))).toEqual([])
    expect(w.calendars.size).toBe(1)
  })

  it('si la base perdió la cuenta de lo mandado, repetir reemplaza el mismo evento', async () => {
    w.rows = [cita(1)]
    await ask('sync')
    w.sigs.clear()
    await ask('sync')
    expect(w.events.size).toBe(1)
  })

  it('cambiarla la mueve y borrarla la quita', async () => {
    w.rows = [cita(1), cita(2)]
    await ask('sync')
    w.rows = [cita(1, { time: '16:00' }), cita(2, { deleted: true })]
    expect((await ask('sync')).body).toMatchObject({ sent: 1, removed: 1 })
    expect(w.events.size).toBe(1)
    expect(w.events.get(eid(w.rows[0]))).toMatchObject({ start: { dateTime: '2027-01-15T16:00:00' } })
  })

  it('si borraron el calendario en Google se hace otro con todas las citas, no solo la que cambió', async () => {
    w.rows = [cita(1), cita(2)]
    await ask('sync')
    w.calendars.delete(w.calendar!)
    w.rows[0] = cita(1, { time: '09:00' })
    expect((await ask('sync')).body).toMatchObject({ pending: false })
    expect(w.events.size).toBe(2)
    // Sin cambios, lo descubre la revisión diaria.
    w.calendars.clear()
    await repairAll(Date.now() + 5000)
    expect(w.events.size).toBe(2)
  })

  it('la revisión diaria corre aunque falten las llaves de los avisos', async () => {
    vi.stubEnv('CRON_SECRET', 'cron')
    vi.stubEnv('VAPID_PUBLIC_KEY', '')
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    w.rows = [cita(1)]
    const out: { code: number; body?: unknown } = { code: 200 }
    const res = { status: (n: number) => { out.code = n; return res }, json: (b: unknown) => { out.body = b } }
    await daily({ headers: { authorization: 'Bearer cron' } }, res)
    expect(out).toEqual({ code: 503, body: { message: 'Falta configurar los avisos', calendars: 1 } })
    expect(w.events.size).toBe(1)
  })

  it('permiso quitado: marca «vuelve a conectar», avisa una vez y ya no insiste', async () => {
    w.rows = [cita(1)]
    w.refreshError = 'invalid_grant'
    const warn = vi.fn(async () => undefined)
    expect(await syncBusiness(BIZ, { warn })).toMatchObject({ reconnect: 1, pending: false })
    expect(w.status).toBe('reconectar')
    expect(await syncBusiness(BIZ, { warn })).toMatchObject({ connections: 0 })
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('401 al mandar también pide volver a conectar; 429, 500 o llaves mal puestas solo quedan pendientes', async () => {
    w.rows = [cita(1)]
    for (const code of [429, 500]) {
      w.eventStatus = code
      expect(await syncBusiness(BIZ)).toMatchObject({ pending: true, reconnect: 0 })
      expect(w.status).toBe('ok')
    }
    w.refreshError = 'invalid_client'
    expect(await syncBusiness(BIZ)).toMatchObject({ pending: true, reconnect: 0 })
    w.refreshError = ''
    w.eventStatus = 401
    expect(await syncBusiness(BIZ)).toMatchObject({ reconnect: 1 })
    expect(w.calendars.size).toBe(1)
  })

  it('si cambia la clave del servidor, el permiso ya no abre: pide volver a conectar y avisa', async () => {
    w.rows = [cita(1)]
    await syncBusiness(BIZ)
    w.calls = []
    vi.stubEnv('CAL_TOKEN_KEY', 'b'.repeat(40))
    const warn = vi.fn(async () => undefined)
    expect(await syncBusiness(BIZ, { warn })).toMatchObject({ reconnect: 1, pending: false })
    expect(w.status).toBe('reconectar')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(w.calls).toEqual([])
  })

  it('si mientras tanto se volvió a conectar, lo que dijo el permiso viejo no cuenta ni avisa', async () => {
    w.refreshError = 'invalid_grant'
    w.noted = false
    const warn = vi.fn(async () => undefined)
    expect(await syncBusiness(BIZ, { warn })).toMatchObject({ reconnect: 0, pending: true })
    expect(warn).not.toHaveBeenCalled()
  })

  it('a quien dejó de ser dueño se le quita el calendario y el permiso; si Google falla, se intenta después', async () => {
    w.rows = [cita(1)]
    await syncBusiness(BIZ)
    w.leaving = true
    w.refreshError = 'temporarily_unavailable'
    await syncBusiness(BIZ)
    expect([w.calendars.size, w.forgotten]).toEqual([1, false])
    w.refreshError = ''
    expect(await syncBusiness(BIZ)).toMatchObject({ connections: 0, sent: 0, pending: false })
    expect([w.calendars.size, w.forgotten, w.revoked.length]).toEqual([0, true, 1])
    // Si ya había quitado el permiso, no hay nada que borrar allá, pero aquí no se queda guardado.
    w.forgotten = false
    w.refreshError = 'invalid_grant'
    w.calendar = 'cal9'
    await syncBusiness(BIZ)
    expect(w.forgotten).toBe(true)
  })

  it('más citas de las que caben en una vuelta: queda pendiente y la siguiente termina', async () => {
    w.rows = Array.from({ length: 160 }, (_, i) => cita(1, { id: `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}` }))
    expect(await syncBusiness(BIZ)).toMatchObject({ sent: 150, pending: true })
    expect(await syncBusiness(BIZ)).toMatchObject({ sent: 10, pending: false })
    expect(w.events.size).toBe(160)
  })

  it('desconectar quita el calendario y el permiso, y si Google no contesta igual se desconecta y lo dice', async () => {
    w.rows = [cita(1)]
    await ask('sync')
    expect((await ask('disconnect', { body: { id: CON } })).body).toEqual({ ok: true, clean: true })
    expect(w.calendars.size).toBe(0)
    expect(w.revoked).toHaveLength(1)
    w.dropped = false
    w.refreshError = 'invalid_grant'
    expect((await ask('disconnect', { body: { id: CON } })).body).toEqual({ ok: true, clean: false })
    expect(w.dropped).toBe(true)
  })
})

describe('la cita como evento', () => {
  it('sin hora va a las 8:00, porque Google no avisa después de medianoche en eventos de todo el día', () => {
    const e = googleEvent(cita(1, { kind: 'entregar', time: null }), 'America/Mexico_City')!
    expect(e).toMatchObject({ summary: 'Entregar: Marta · Closet (sin hora)', start: { dateTime: '2027-01-15T08:00:00' }, end: { dateTime: '2027-01-15T08:15:00' } })
    expect((e.reminders as { overrides: { minutes: number }[] }).overrides.map((o) => o.minutes)).toEqual([1440, 0])
  })
  it('avisos: respeta los escogidos y los topes de Google; hecha no suena; un día que no sirve no se manda', () => {
    const min = (x: Partial<WorkRow>) => (googleEvent(cita(1, x), 'America/Mexico_City')!.reminders as { overrides: { minutes: number }[] }).overrides.map((o) => o.minutes)
    expect(min({ alarms: [] })).toEqual([])
    expect(min({ alarms: [40321, -1, 'x', 5, 5, 4, 3, 2, 1, 0] })).toEqual([5, 4, 3, 2, 1])
    expect(min({ done: true })).toEqual([])
    expect(googleEvent(cita(1, { date: 'mañana' }), 'America/Mexico_City')).toBeUndefined()
    expect(googleEvent(cita(1, { time: '23:30' }), 'America/Mexico_City')).toMatchObject({ end: { dateTime: '2027-01-16T01:00:00' } })
  })
})
