// «Mi calendario» en Chromium real, 360x640 y 390x844, claro y oscuro: Android con Google y iPhone con enlace.
// Uso: npm run build && node scripts/e2e-calendario.mjs [carpeta-de-capturas]   (APP_URL=… usa un servidor ya abierto)
// La nube, Google y la sesión se simulan aquí: no usa llaves ni internet. Necesita `playwright` (NODE_PATH=$(npm root -g)).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.argv[2]
const PORT = 4193
const BASE = process.env.APP_URL || `http://localhost:${PORT}`
if (!process.env.APP_URL) {
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
  process.on('exit', () => { try { process.kill(-server.pid) } catch { /* ya cerró */ } })
}
for (let i = 0; i < 100; i++) {
  if (await fetch(BASE).then((r) => r.ok, () => false)) break
  await new Promise((r) => setTimeout(r, 200))
}
const browser = await chromium.launch()
let bad = 0
const rec = (id, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${id}${!ok && note ? ` — ${note}` : ''}`) }
const UA = {
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
}
const USER = '11111111-1111-4111-8111-111111111111', G1 = '22222222-2222-4222-8222-222222222222'

async function abrir(tel, [width, height], tema, nube) {
  const context = await browser.newContext({ viewport: { width, height }, userAgent: UA[tel], serviceWorkers: 'block', acceptDownloads: true, timezoneId: 'America/Mexico_City', permissions: ['clipboard-write', 'clipboard-read'] })
  const p = await context.newPage(), name = `${tel} ${width} ${tema}`
  p.setDefaultTimeout(8000)
  const errs = [], fuera = []
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !/50[34]|40[34]/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript(([t, user]) => {
    if (t === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    const exp = Math.floor(Date.now() / 1000) + 86400
    const b = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '')
    localStorage.setItem('conta-auth', JSON.stringify({ access_token: `${b({ alg: 'none' })}.${b({ sub: user, exp })}.x`, refresh_token: 'x', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: { id: user, email: 'prueba@ejemplo.com', aud: 'authenticated' } }))
  }, [tema, USER])
  const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
  await context.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url())
    if (u.hostname === 'accounts.google.com') return r.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${BASE}/mi-calendario?google=${nube.vuelta ?? 'listo'}`)})</script>` })
    const g = u.pathname === '/api/push' && u.searchParams.get('google')
    if (g) {
      const b = q.postDataJSON()
      nube.pedidos.push(g)
      if (nube.caida) return json(r, { message: 'No se pudo hablar con el calendario. Vuelve a intentar.' }, 502)
      if (g === 'estado') return json(r, { ready: nube.google !== null, connections: nube.google ?? [] })
      if (g === 'start') { nube.google = [{ id: G1, label: b.label, status: 'ok', lastOk: null, mine: true }]; return json(r, { url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' }) }
      if (g === 'sync') { if (nube.corta) { nube.google.forEach((c) => { c.status = 'reconectar' }); return json(r, { connections: 1, reconnect: 1, pending: false }) } if (nube.lento) return json(r, { connections: 1, reconnect: 0, pending: true }); nube.google?.forEach((c) => { if (c.status === 'ok') c.lastOk = new Date().toISOString() }); return json(r, { connections: nube.google?.length ?? 0, reconnect: 0, pending: false }) }
      if (g === 'disconnect') { nube.google = []; return json(r, { ok: true, clean: nube.limpio !== false }) }
    }
    const fn = u.pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (fn) {
      const b = q.postDataJSON() ?? {}
      if (fn === 'calendar_feed_list') return nube.feeds === null ? json(r, { code: 'PGRST202', message: 'no existe' }, 404) : json(r, nube.feeds)
      if (fn === 'calendar_feed_create') { const id = crypto.randomUUID(); nube.manda = b; nube.feeds.push({ id, label: b.p_label, opts: b.p_opts, createdAt: new Date().toISOString(), readAt: null }); return json(r, id) }
      if (fn === 'calendar_feed_revoke') { nube.feeds = nube.feeds.filter((f) => f.id !== b.p_id); return json(r, 1) }
      if (fn === 'sync_push') return json(r, (b.p_changes ?? []).map((c, i) => ({ tbl: c.tbl, id: c.id, seq: (nube.seq = (nube.seq ?? 0) + 1), i })))
      if (fn === 'sync_pull' && nube.baja) { const d = nube.baja; nube.baja = undefined; return json(r, [{ rev: (nube.rev = (nube.rev ?? 100) + 1), tbl: 'appointment', id: d.id, parent_id: null, data: d, deleted_at: null }]) }
      if (fn === 'sync_business_status') return json(r, 'mine')
      return json(r, [])
    }
    if (u.origin === BASE && !u.pathname.startsWith('/api/')) return r.continue()
    if (!/open-meteo|supabase\.co|^\/api\//.test(u.hostname + u.pathname) && !/^(data|blob):/.test(q.url())) fuera.push(q.url())
    return json(r, {})
  })
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(700) }
  const base = (fn, arg) => p.evaluate(async ([f, a]) => {
    const l = await indexedDB.databases()
    const db = await new Promise((r) => { const q = indexedDB.open(l.find((x) => x.name).name); q.onsuccess = () => r(q.result) })
    const done = (q) => new Promise((r, j) => { q.onsuccess = () => r(q.result); q.onerror = () => j(q.error) })
    const out = f === 'all' ? await done(db.transaction(a).objectStore(a).getAll()) : await done(db.transaction(a.t, 'readwrite').objectStore(a.t).put(a.v))
    db.close()
    return out
  }, [fn, arg])
  const shot = async (n) => {
    await p.waitForTimeout(700) // que acabe la entrada de la pantalla
    await p.evaluate(() => scrollTo(0, 0))
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${name} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    const chicos = await p.evaluate(() => [...document.querySelectorAll('main .cal-stack button, main .cal-stack a, main .cal-entry, main .chips button')].filter((b) => b.offsetParent && b.offsetHeight < 44).map((b) => `${b.textContent} ${b.offsetHeight}`))
    rec(`${name} ${n}: botones de 44 px`, !chicos.length, chicos.join(' | '))
    if (shots) await p.screenshot({ path: `${shots}/${name.replaceAll(' ', '-')}-${n}.png`, fullPage: true })
  }
  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  const [biz] = await base('all', 'business')
  await base('put', { t: 'syncState', v: { key: `link:${biz.id}`, value: { businessId: biz.id, userId: USER, email: 'prueba@ejemplo.com' } } })
  const cita = (id, date, time, title) => base('put', { t: 'appointment', v: { id, businessId: biz.id, kind: 'medir', date, time, title, address: '', note: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } })
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
  const mas = (n) => new Date(Date.parse(`${hoy}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
  await cita('33333333-3333-4333-8333-333333333333', hoy, '23:58', 'Cocina de hoy')
  await cita('44444444-4444-4444-8444-444444444444', mas(9), '10:00', 'Clóset de otra semana')
  await p.reload(); await p.getByText('Tu negocio hoy').waitFor(); await p.waitForTimeout(800)
  const fin = async () => { rec(`${name}: sin errores ni salidas a internet`, !errs.length && !fuera.length, [...errs, ...fuera].join(' | ').slice(0, 400)); await context.close() }
  return { p, go, shot, fin, name, mas, biz }
}
const alarma = (p) => p.getByRole('button', { name: /^(Agregar con alarma|Agregar al calendario|Agregar otra vez)$/ })

async function android(size, tema) {
  const nube = { google: [], feeds: [], pedidos: [] }
  const { p, go, shot, fin, name, mas, biz } = await abrir('android', size, tema, nube)
  // Antes de conectar: se agrega una a mano, como siempre.
  await go(`/agenda?dia=${mas(9)}`)
  await Promise.all([p.waitForEvent('download'), alarma(p).first().click()])
  await p.getByRole('link', { name: /lleguen solas al calendario/ }).waitFor()
  await shot('1-agenda')
  await p.getByRole('link', { name: /lleguen solas al calendario/ }).click()
  await p.getByRole('button', { name: 'Conectar Google Calendar' }).waitFor()
  rec(`${name}: ofrece Android primero`, (await p.getByRole('button', { name: 'Android (este)' }).getAttribute('aria-pressed')) === 'true')
  await shot('2-sin-conectar')
  nube.vuelta = 'cancelado'
  await p.getByRole('button', { name: 'Conectar Google Calendar' }).click()
  await p.getByText('No se conectó: cancelaste').waitFor(); nube.google = []
  rec(`${name}: cancelar en Google se dice y limpia la dirección`, !p.url().includes('google='))
  nube.vuelta = 'listo'
  await p.reload(); await p.getByRole('button', { name: 'Conectar Google Calendar' }).click()
  await p.getByText('Este teléfono está conectado').waitFor()
  await p.getByText(/^Listo\. Tus citas/).waitFor()
  rec(`${name}: al regresar manda las citas`, nube.pedidos.includes('sync'))
  rec(`${name}: avisa de la que se agregó a mano`, await p.getByRole('heading', { name: 'Salen dos veces' }).isVisible())
  await shot('3-conectado')
  await p.getByRole('button', { name: 'Ya la borré' }).click()
  rec(`${name}: ya borrada, deja de avisar`, await p.getByRole('heading', { name: 'Salen dos veces' }).waitFor({ state: 'detached' }).then(() => true, () => false))
  await go('/agenda')
  rec(`${name}: la Agenda ya no ofrece agregarla a mano`, !(await alarma(p).count()) && await p.getByText('Llega sola a tu calendario').first().isVisible())
  await shot('4-agenda-conectada')
  await go('/mi-calendario')
  await p.getByRole('button', { name: 'Hacer cita de prueba' }).click()
  await p.getByText('Ya se mandó la prueba').waitFor(); await shot('5-prueba')
  await p.getByRole('button', { name: 'Borrar la prueba' }).click()
  await p.getByText('Prueba borrada').waitFor()
  // La prueba que ya pasó (con el reloj 26 horas adelante) pregunta si sonó.
  await p.getByRole('button', { name: 'Hacer cita de prueba' }).click(); await p.getByText('Ya se mandó la prueba').waitFor()
  await p.clock.install({ time: Date.now() + 26 * 3600_000 }); await p.clock.resume(); await p.reload()
  await p.getByText('La prueba ya pasó. ¿Sonó?').waitFor()
  rec(`${name}: la prueba que ya pasó no pide esperar`, !(await p.getByText('Bloquea tu teléfono').count())); await shot('5b-prueba-pasada')
  await p.clock.setSystemTime(Date.now()); await p.reload()
  await p.getByRole('button', { name: 'Borrar la prueba' }).click(); await p.getByText('Prueba borrada').waitFor()
  // Una cita que baja del otro teléfono también se manda a Google.
  await go(`/agenda?dia=${mas(9)}`); nube.pedidos.length = 0
  const t = new Date().toISOString()
  nube.baja = { id: '55555555-5555-4555-8555-555555555555', businessId: biz.id, kind: 'medir', date: mas(9), time: '12:00', title: 'La guardo la esposa', address: '', note: '', createdAt: t, updatedAt: t }
  await p.evaluate(() => dispatchEvent(new Event('online')))
  await p.getByText('La guardo la esposa').waitFor(); await p.waitForTimeout(1500)
  rec(`${name}: la cita que baja pide ponerla en Google`, nube.pedidos.includes('sync'), nube.pedidos.join())
  // Con el envío a medias se dice y se puede agregar a mano.
  const editar = async () => { await p.getByRole('button', { name: 'Editar' }).last().click(); await p.getByLabel('Dirección').fill(`Morelos ${Math.floor(Math.random() * 90) + 10}`); await p.getByRole('button', { name: 'Guardar cita' }).click() }
  nube.lento = true; await editar(); await p.waitForTimeout(3500)
  rec(`${name}: pendiente se dice y deja agregarla a mano`, await p.getByText('Falta mandarla a tu calendario').first().isVisible() && await alarma(p).first().isVisible()); await shot('5c-pendiente')
  await go('/mi-calendario'); rec(`${name}: «Mi calendario» también dice lo pendiente`, await p.getByText('Faltan citas por mandar').isVisible())
  nube.lento = false; await p.getByRole('button', { name: 'Poner al día' }).click(); await p.getByText('Listo, tu calendario está al día').waitFor()
  rec(`${name}: ya mandado, deja de decirlo`, !(await p.getByText('Faltan citas por mandar').count()))
  // Google corta la conexión con la Agenda abierta: se nota sin salir de ella.
  await go(`/agenda?dia=${mas(9)}`); nube.corta = true; await editar(); await p.waitForTimeout(4000)
  rec(`${name}: cortada con la Agenda abierta, regresa el botón y lo dice`, await alarma(p).first().isVisible() && await p.getByText('no se está poniendo al día').isVisible() && !(await p.getByText('Llega sola a tu').count())); await shot('5d-cortada')
  nube.corta = false
  await go('/mi-calendario'); await p.reload(); await p.getByText('Google dejó de aceptar la conexión').waitFor(); await shot('6-reconectar')
  await go('/agenda')
  rec(`${name}: si Google se corta, regresa «Agregar con alarma»`, await alarma(p).first().isVisible())
  await go('/mi-calendario'); nube.limpio = false
  await p.getByRole('button', { name: 'Desconectar' }).click()
  await p.getByRole('button', { name: 'Sí, desconectar' }).click()
  await p.getByText('Bórralo tú en Google Calendar').waitFor()
  rec(`${name}: desconectado`, await p.getByText('Este teléfono todavía no está conectado').isVisible())
  nube.google = null; nube.feeds = null
  await p.reload(); await p.getByRole('heading', { name: 'Por ahora, cita por cita' }).waitFor()
  rec(`${name}: sin llaves no enseña el botón de Google`, !(await p.getByRole('button', { name: /Conectar Google/ }).count())); await shot('7-sin-llaves')
  rec(`${name}: sin calendario conectado, dice que la prueba se agrega a mano`, await p.getByText('la agregas tú con el botón').isVisible() && !(await p.getByText('Sale en todos los calendarios').count()))
  rec(`${name}: sin llaves no dice que llegan solas`, !(await p.getByText(/llegan? solas|lleguen solas/).count()))
  await go('/agenda'); await p.reload(); await p.getByRole('heading', { name: 'Agenda' }).waitFor(); await p.waitForTimeout(1500)
  rec(`${name}: sin llaves la Agenda no ofrece lo automático y sigue la alarma a mano`, !(await p.locator('.cal-entry').count()) && await alarma(p).first().isVisible()); await shot('8-agenda-sin-llaves')
  await fin()
}

async function iphone(size, tema) {
  const nube = { google: null, feeds: [], pedidos: [] }
  const { p, go, shot, fin, name, mas } = await abrir('iphone', size, tema, nube)
  await go('/mi-calendario')
  await p.getByRole('button', { name: 'Crear enlace' }).waitFor()
  rec(`${name}: ofrece iPhone primero`, (await p.getByRole('button', { name: 'iPhone (este)' }).getAttribute('aria-pressed')) === 'true')
  await p.getByRole('button', { name: 'Crear enlace' }).click()
  const abrirlo = p.getByRole('link', { name: 'Abrir en Calendario' }); await abrirlo.waitFor()
  const href = await abrirlo.getAttribute('href')
  rec(`${name}: enlace webcal con token de 43`, /^webcal:\/\/[^/]+\/cal\/[A-Za-z0-9_-]{43}\.ics$/.test(href), 'forma distinta')
  rec(`${name}: a la nube solo va la huella`, !JSON.stringify(nube.manda).includes(href.split('/cal/')[1].slice(0, 43)))
  await shot('1-enlace')
  await p.getByRole('button', { name: 'Copiar enlace' }).click(); await p.getByText('Enlace copiado.').waitFor()
  await go('/agenda')
  rec(`${name}: sin leerse todavía, la alarma a mano sigue`, await alarma(p).first().isVisible())
  nube.feeds[0].readAt = new Date().toISOString()
  await go('/mi-calendario'); await p.getByText('Este teléfono está conectado').waitFor(); await shot('2-conectado')
  await go('/agenda')
  rec(`${name}: la de hoy sí se puede agregar a mano y dice cuál borrar`, await alarma(p).first().isVisible() && await p.getByText('borra la que no está en «Houselite»').first().isVisible())
  await go(`/balance`); await go(`/agenda?dia=${mas(9)}`)
  rec(`${name}: la de otra semana llega sola`, await p.getByText('Llega sola a tu calendario').first().isVisible() && !(await alarma(p).count())); await shot('3-agenda')
  await go('/mi-calendario')
  await p.getByRole('button', { name: 'Hacer cita de prueba' }).click(); await p.getByText('Bloquea tu teléfono').waitFor()
  rec(`${name}: la prueba también se puede agregar a mano`, await alarma(p).first().isVisible()); await shot('4-prueba')
  await p.getByRole('button', { name: 'Cambiar enlace' }).click(); await p.getByText('El enlace anterior ya no sirve').waitFor()
  rec(`${name}: cambiar deja un solo enlace`, nube.feeds.length === 1)
  await p.getByRole('button', { name: 'Quitar', exact: true }).click(); await p.getByRole('button', { name: 'Sí, quitar' }).click()
  await p.getByText('se quitó el enlace').waitFor()
  rec(`${name}: quitado`, !nube.feeds.length && await p.getByText('Este teléfono todavía no está conectado').isVisible())
  await fin()
}

for (const [size, tema] of [[[360, 640], 'claro'], [[390, 844], 'oscuro']]) for (const f of [android, iphone]) {
  try { await f(size, tema) } catch (e) { rec(`${f.name} ${size[0]} ${tema}`, false, e.message.slice(0, 500)) }
}
await browser.close()
console.log(bad ? `${bad} con falla` : 'Todo bien')
process.exit(bad ? 1 : 0)
