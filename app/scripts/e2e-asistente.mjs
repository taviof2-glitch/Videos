// Recorrido del asistente en Chromium real, 360x780, claro y oscuro: 8 preguntas seguidas, escoger entre varios, voz, y cita al calendario.
// `platicas`: el asistente nuevo (varias vueltas y varias tarjetas) contra un servidor de mentira que revisa el hilo como el de verdad.
// `conSi` (SOLO=si): guardar diciendo «sí», con voz y micrófono de mentira que tardan como los de verdad.
// `conNotas` (SOLO=notas): notas y lista por comprar, con el dedo y con la voz.
// `conRegistros` (SOLO=registros): cambiar, corregir, borrar y recuperar lo ya guardado, horas del equipo y pago de la semana.
// Uso: node scripts/e2e-asistente.mjs [carpeta-de-capturas]   (APP_URL=http://localhost:4178 usa un servidor de desarrollo ya abierto)
// La inteligencia artificial, la sesión, el micrófono y la voz se simulan aquí: no usa llaves ni internet.
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.argv[2]
const PORT = 4192
const BASE = process.env.APP_URL || `http://localhost:${PORT}`
if (!process.env.APP_URL) {
  const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
  process.on('exit', () => { try { process.kill(-server.pid) } catch { /* ya cerró */ } })
}
for (let i = 0; i < 100; i++) {
  if (await fetch(BASE).then((r) => r.ok, () => false)) break
  await new Promise((r) => setTimeout(r, 200))
}
const browser = await chromium.launch()
let bad = 0
const rec = (id, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${id}${note ? ` — ${note}` : ''}`) }
/** Con `node_modules` enlazado desde otra carpeta (una copia de trabajo), el servidor de desarrollo niega la letra de la app: solo eso no cuenta. */
const letra = (m) => /status of 403/.test(m.text()) && /node_modules.*\.woff2?(\?|$)/.test(m.location().url)
// Los dos primeros recorridos van contra el servidor de antes: la app nueva tiene que seguir funcionando con él.
const VIEJO = { status: 503, contentType: 'application/json', body: '{"error":"usa_v1"}' }
const cita = (x) => ({ text: 'Revisa y confirma:', action: { type: 'cita', tipo: 'medir', fecha: '2027-02-05', hora: '10:00', cliente: '', cliente_id: '', titulo: '', direccion: '', nota: '', ...x } })

async function recorrido(tema) {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', acceptDownloads: true, timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const reqs = [], errs = [], muebles = []
  let ans = { text: 'ok' }
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !letra(m) && !/status of 503/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript((t) => {
    if (t === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    class Dictado { start() { window.__dictado = this; setTimeout(() => this.onstart?.(), 0) } stop() { setTimeout(() => this.onend?.(), 0) } abort() {} }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
    window.__voz = []
    speechSynthesis.speak = (u) => { window.__voz.push(u.text) }
    speechSynthesis.cancel = () => { window.__voz.push('|calla|') }
  }, tema)
  await p.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/\/api\/assistant$/, async (r) => { if (r.request().postDataJSON().v === 2) return r.fulfill(VIEJO); reqs.push(r.request().postDataJSON()); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) }) })
  await p.route(/\/api\/furniture$/, (r) => { muebles.push(1); return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) })
  // El clima de la Agenda: sin internet, contesta vacío.
  await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(700) }
  const shot = async (n) => {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${tema} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    if (shots) await p.screenshot({ path: `${shots}/${tema}-${n}.png` })
  }
  const chicos = () => p.evaluate(() => [...document.querySelectorAll('.chat .card button, .chat .card a, .chat-form button, .chat-log > .btn, .chat-log > div .btn')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map((b) => `${b.textContent || b.ariaLabel} ${b.offsetWidth}x${b.offsetHeight}`))
  const ask = async (q, a) => { ans = a; await p.getByLabel('Tu pregunta').fill(q); await p.getByRole('button', { name: 'Enviar' }).click(); await p.waitForTimeout(700) }
  const dicta = async (partes) => {
    await p.getByRole('button', { name: 'Dictar con la voz' }).click()
    await p.waitForTimeout(150)
    await p.evaluate((ts) => window.__dictado.onresult?.({ resultIndex: 0, results: ts.map((t) => Object.assign([{ transcript: t, confidence: 0.9 }], { isFinal: false })) }), partes)
  }
  const dicta2 = async (t) => {
    await p.getByRole('button', { name: 'Dictar', exact: true }).filter({ visible: true }).first().click(); await p.waitForTimeout(200)
    await p.evaluate((x) => window.__dictado.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: x, confidence: 0.9 }], { isFinal: false })] }), t)
  }
  const voz = () => p.evaluate(() => window.__voz.splice(0).join(' '))
  const filas = (t) => p.evaluate(async (tabla) => { const l = await indexedDB.databases(); const db = await new Promise((r) => { const q = indexedDB.open(l[0].name); q.onsuccess = () => r(q.result) }); return new Promise((r) => { const q = db.transaction(tabla).objectStore(tabla).getAll(); q.onsuccess = () => r(q.result) }) }, t)

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  rec(`${tema}: el tema es el que toca`, (await p.evaluate(() => document.documentElement.dataset.theme ?? 'light')) === (tema === 'oscuro' ? 'dark' : 'light'))
  await go('/asistente')

  // 1. Ocho preguntas seguidas.
  for (let i = 1; i <= 8; i++) await ask(`pregunta ${i}`, { text: `Respuesta ${i}: te deben $1,200.50.` })
  rec(`${tema} 8 preguntas: las ocho contestadas`, (await p.locator('.bubble.assistant').count()) === 8 && reqs.length === 8, `${reqs.at(-1).messages.length} mensajes en la última`)
  rec(`${tema} manda la zona del negocio y que ya sabe de avisos`, reqs.every((r) => r.zona && r.avisos === 1), reqs[0].zona)
  rec(`${tema} sin voz no habla`, !(await voz()).replaceAll('|calla|', '').trim())
  await shot('1-ocho')

  // 2. Dos Lupitas: se escoge con un botón. Con la voz prendida se lee la tarjeta.
  await p.evaluate(async () => {
    const { createContact } = await import('/src/data/contacts.ts')
    const id = await new Promise((r) => { const q = indexedDB.databases().then((l) => { const o = indexedDB.open(l[0].name); o.onsuccess = () => { const g = o.result.transaction('business').objectStore('business').getAll(); g.onsuccess = () => r(g.result[0].id) } }); void q })
    await createContact(id, 'customer', { name: 'Lupita Gómez', phone: '3781112233' })
    await createContact(id, 'customer', { name: 'Lupita Ruiz de la Torre y Hernández', address: 'Avenida de los Insurgentes 1200, colonia El Pedregal' })
  })
  await p.getByRole('button', { name: 'Sin voz' }).click(); await voz()
  await ask('agenda medir con Lupita el 5 de febrero a las 10', cita({ cliente: 'Lupita' }))
  rec(`${tema} dos Lupitas: pregunta cuál y no deja confirmar`, (await p.getByRole('group', { name: /Cuál es/ }).getByRole('button').count()) === 3 && !(await p.getByRole('button', { name: 'Confirmar' }).count()))
  const v1 = await voz()
  rec(`${tema} dos Lupitas: lo dice en voz alta`, /Cuál es.*Lupita Gómez.*Escoge en la pantalla/.test(v1), v1)
  rec(`${tema} botones de 44 px`, !(await chicos()).length, (await chicos()).join(' | '))
  await shot('2-escoger')
  await p.getByRole('button', { name: /Lupita Ruiz/ }).click(); await p.waitForTimeout(600)
  const v2 = await voz()
  rec(`${tema} al escoger lee la tarjeta completa`, /Cita por confirmar.*Lupita Ruiz.*Falta que lo confirmes/.test(v2), v2)
  rec(`${tema} todavía no guarda nada`, !(await filas('appointment')).length)
  await shot('3-tarjeta')
  await p.getByRole('button', { name: 'Confirmar' }).click(); await p.waitForTimeout(700)
  const [c] = await filas('appointment'), quien = (await filas('contact')).find((x) => x.id === c?.contactId)
  rec(`${tema} guarda la cita con la que se escogió`, /Ruiz/.test(quien?.name ?? ''), quien?.name)
  const boton = p.getByRole('button', { name: 'Agregar con alarma' })
  rec(`${tema} ofrece «Agregar con alarma» a la vista`, await boton.isVisible() && await boton.evaluate((b) => { const r = b.getBoundingClientRect(), f = document.querySelector('.chat-form').getBoundingClientRect(); return r.top >= 0 && r.bottom <= f.top }))
  await shot('4-alarma')
  const [bajada] = await Promise.all([p.waitForEvent('download'), boton.click()])
  const ics = await readFile(await bajada.path(), 'utf8')
  rec(`${tema} el archivo trae hora y dos avisos`, /DTSTART:20270205T160000Z/.test(ics) && ics.split('BEGIN:VALARM').length === 3 && ics.includes(c.id))
  await p.waitForTimeout(300); await shot('5-agregada')

  // 3. Recordatorio dictado, y cancelar un dictado.
  await voz()
  await dicta(['recuérdame llevar taquetes'])
  await p.waitForTimeout(150)
  rec(`${tema} al abrir el micrófono se calla`, (await voz()).includes('|calla|'))
  await shot('6-dictando')
  const antes = reqs.length
  await p.getByRole('button', { name: 'Cancelar el dictado' }).click(); await p.waitForTimeout(400)
  rec(`${tema} cancelar no manda nada y limpia la caja`, reqs.length === antes && (await p.getByLabel('Tu pregunta').inputValue()) === '')
  ans = cita({ tipo: 'recordatorio', titulo: 'Llevar taquetes', avisos_minutos: [60, 0] })
  await dicta(['recuérdame llevar', '33', '33 taquetes'])
  await p.waitForTimeout(3600)
  rec(`${tema} al callarse se manda solo, con los números repetidos`, reqs.length === antes + 1 && /33 33 taquetes/.test(reqs.at(-1).messages.at(-1).content), reqs.at(-1).messages.at(-1).content)
  const v3 = await voz()
  rec(`${tema} lee el recordatorio con sus avisos`, /Recordatorio por confirmar.*1 hora antes; a la hora.*Falta que lo confirmes/.test(v3), v3)
  await shot('7-recordatorio')
  await p.getByRole('button', { name: 'Confirmar' }).click(); await p.waitForTimeout(600)
  rec(`${tema} guarda el recordatorio con sus avisos`, (await filas('appointment')).some((a) => a.kind === 'recordatorio' && a.alarms?.join() === '60,0'))
  await go('/agenda?dia=2027-02-05')
  rec(`${tema} la Agenda enseña el recordatorio`, await p.getByText('Llevar taquetes').filter({ visible: true }).first().isVisible())
  await shot('8-agenda'); await go('/asistente')
  rec(`${tema} otra pregunta quita el botón del calendario`, await (async () => { await ask('gracias', { text: 'De nada.' }); return !(await p.getByRole('button', { name: 'Agregar con alarma' }).count()) })())

  // Con algo ya escrito, cancelar regresa ese texto y no lo manda.
  const caja = p.getByLabel('Tu pregunta')
  await caja.fill('borrador a medias')
  let van = reqs.length
  await dicta(['otra cosa']); await p.waitForTimeout(150)
  await p.getByRole('button', { name: 'Cancelar el dictado' }).click(); await p.waitForTimeout(500)
  rec(`${tema} cancelar con texto en la caja no lo manda`, reqs.length === van && (await caja.inputValue()) === 'borrador a medias', await caja.inputValue())
  await caja.fill('')
  // Un dictado largo enseña lo último, y al cambiar de pantalla se corta sin mandar.
  await dicta(['quiero un clóset de dos metros cuarenta por dos sesenta con cajones y puertas '.repeat(8)]); await p.waitForTimeout(200)
  rec(`${tema} dictado largo: se ve lo último`, await caja.evaluate((e) => e.scrollHeight > e.clientHeight && e.scrollTop + e.clientHeight >= e.scrollHeight - 4))
  await go('/deudas'); await p.waitForTimeout(3000)
  rec(`${tema} al cambiar de pantalla el micrófono se cierra y no manda`, reqs.length === van && !(await p.evaluate(() => !!window.__dictado.onresult)))
  await go('/asistente')
  rec(`${tema} lo dictado quedó en la caja, con su aviso`, /cuarenta/.test(await caja.inputValue()) && await p.getByText('Se cortó el dictado').isVisible())
  await ask('hola', { text: 'Respuesta larga para leer.' })
  rec(`${tema} al mandar se quita el aviso del dictado`, !(await p.getByText('Se cortó el dictado').count()))
  await voz(); await go('/deudas')
  rec(`${tema} al salir se calla`, (await voz()).includes('|calla|'))
  await go('/asistente'); van = reqs.length
  await dicta(['algo que ya no']); await p.waitForTimeout(150)
  await p.getByRole('button', { name: 'Nueva conversación' }).click(); await p.waitForTimeout(3000)
  rec(`${tema} «Nueva conversación» corta el dictado`, reqs.length === van && !(await p.locator('.bubble').count()) && (await caja.inputValue()) === '')

  // Venta fiada a «Lupita»: también se escoge.
  await ask('vendí una repisa a Lupita', { text: 'Revisa:', action: { type: 'venta', cliente: 'Lupita', cliente_id: '', telefono: '', productos: [{ nombre: 'Repisa', producto_id: '', cantidad: 1, precio: 500, medidas: '' }], pago: 'fiado', metodo: 'efectivo', anticipo: 0, encargo: false } })
  rec(`${tema} venta con dos Lupitas: pregunta y no deja confirmar`, (await p.getByRole('group', { name: /Cuál es/ }).getByRole('button').count()) === 3 && !(await p.getByRole('button', { name: 'Confirmar venta' }).count()) && !(await chicos()).length)
  await shot('8b-venta-escoger')
  await p.getByRole('button', { name: /Lupita Gómez/ }).click(); await p.waitForTimeout(500)
  rec(`${tema} venta: queda la escogida`, await p.getByText(/Cliente: Lupita Gómez/).isVisible() && await p.getByRole('button', { name: 'Confirmar venta' }).isVisible())
  await p.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await go('/cotizador')
  // El Cotizador tampoco sigue oyendo desde otra pantalla.
  await dicta2('closet'); await go('/deudas'); await p.waitForTimeout(3000)
  rec(`${tema} Cotizador: al salir no manda el dictado`, !muebles.length)
  await go('/cotizador'); await p.getByLabel('Escribe, dicta o manda foto').fill('')

  // Bitácora de una obra: Enter mientras se dicta anota una sola vez.
  await p.evaluate(async () => {
    const { db } = await import('/src/data/db.ts'), { createQuote } = await import('/src/data/quotes.ts'), { passToJob } = await import('/src/data/accept.ts')
    const b = (await db.business.toArray())[0], c = (await db.contact.toArray())[0]
    const q = await createQuote(b.id, { contactId: c.id, validUntil: '2035-01-01', title: 'Closet', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 100000 }] })
    await passToJob(q.id)
  })
  await go('/obras')
  await p.locator('.job-row-head').first().click(); await p.getByRole('button', { name: 'Abrir obra' }).click(); await p.waitForTimeout(400)
  await p.locator('.job-gain').first().click(); await p.waitForTimeout(400)
  if (!(await p.getByLabel('Nota de la bitácora').filter({ visible: true }).count())) await p.getByText('Cambios del cliente y bitácora').click()
  const nota = p.getByLabel('Nota de la bitácora')
  await nota.locator('..').getByRole('button', { name: 'Dictar' }).click(); await p.waitForTimeout(200)
  await p.evaluate(() => window.__dictado.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'se cortaron las puertas', confidence: 0.9 }], { isFinal: false })] }))
  await nota.press('Enter'); await p.waitForTimeout(3200)
  rec(`${tema} bitácora: Enter dictando anota una vez`, (await filas('quote')).flatMap((q) => q.job?.log ?? []).length === 1, String((await filas('quote')).flatMap((q) => q.job?.log ?? []).length))

  // 4. Cancelar a la vista en las otras pantallas que dictan.
  for (const [ruta, abre, cancela] of [['/cotizador', 'Dictar', 'Cancelar el dictado'], ['/cortes', 'Dictar las piezas', 'Cancelar el dictado']]) {
    await go(ruta)
    await p.getByRole('button', { name: abre, exact: true }).filter({ visible: true }).first().click(); await p.waitForTimeout(300)
    const b = p.getByRole('button', { name: cancela }).filter({ visible: true }).first()
    rec(`${tema} ${ruta}: se puede cancelar el dictado`, await b.isVisible() && (await b.boundingBox()).height >= 44)
    await shot(`9${ruta.replace('/', '-')}`)
    await b.click()
  }
  rec(`${tema}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}

/** Avisos a la vista en teléfonos chicos, avisos de citas que ya no alcanzan a sonar, y la caja mientras se dicta. */
async function avisos(width, height) {
  const t = `${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  // 1:45 p. m. en México.
  await p.clock.install({ time: new Date('2026-12-23T19:45:00Z') })
  let falla = false, ans = { text: 'ok' }
  const reqs = []
  await p.addInitScript(() => {
    class Dictado { start() { window.__dictado = this; setTimeout(() => this.onstart?.(), 0) } stop() { setTimeout(() => this.onend?.(), 0) } abort() {} }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
  })
  await p.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/\/api\/assistant$/, async (r) => { if (r.request().postDataJSON().v === 2) return r.fulfill(VIEJO); reqs.push(r.request().postDataJSON()); await r.fulfill({ status: falla ? 500 : 200, contentType: 'application/json', body: JSON.stringify(falla ? { message: 'El asistente no pudo contestar.' } : ans) }) })
  await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(700) }
  const oye = (x) => p.evaluate((y) => window.__dictado.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: y, confidence: 0.9 }], { isFinal: false })] }), x)
  const falta = (error) => p.evaluate((e) => window.__dictado.onerror?.({ error: e }), error)
  /** A la vista de verdad: nada lo tapa arriba, en medio ni abajo. */
  const seVe = async (texto) => {
    await p.waitForTimeout(400)
    if (shots) await p.screenshot({ path: `${shots}/${t}-aviso-${texto.slice(0, 12).replace(/\W/g, '_')}-${reqs.length}.png` })
    return p.getByText(texto).filter({ visible: true }).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top + 3, (r.top + r.bottom) / 2, r.bottom - 3].every((y) => e.contains(document.elementFromPoint(r.left + 12, y))) }).catch(() => false)
  }
  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  await go('/asistente')
  const caja = p.getByLabel('Tu pregunta')
  const ask = async (q) => { await caja.fill(q); await p.getByRole('button', { name: 'Enviar' }).click(); await p.waitForTimeout(700) }
  ans = { text: 'Te deben tres clientes.\nEl que más debe es Juan Pérez, desde noviembre.\n¿Le mando un mensaje para cobrarle?' }
  for (let i = 1; i <= 5; i++) await ask(`pregunta ${i}`)
  const mic = p.getByRole('button', { name: 'Dictar con la voz' })
  await mic.click(); await p.waitForTimeout(150); await falta('not-allowed')
  rec(`${t} plática larga: se ve que falta el permiso del micrófono`, await seVe('Da permiso de usar el micrófono'))
  await mic.click(); await p.waitForTimeout(150); await oye('agenda medir con Lupita'); await falta('network')
  rec(`${t} plática larga: se ve que se cortó por internet`, await seVe('Para dictar se necesita internet'))
  await caja.fill('')
  rec(`${t} al vaciar la caja se quita ese aviso`, !(await p.locator('.chat .error').count()))
  falla = true; await ask('¿cuánto me deben?'); falla = false
  rec(`${t} plática larga: se ve que falló el servidor`, await seVe('El asistente no pudo contestar'))
  rec(`${t} con el aviso, el último mensaje también se ve`, await p.locator('.bubble').last().evaluate((b) => b.getBoundingClientRect().bottom <= document.querySelector('.chat-pie').getBoundingClientRect().top + 1))

  rec(`${t} la caja y sus botones quedan dentro del margen`, await p.evaluate(() => Math.round(document.querySelector('.chat-form').lastElementChild.getBoundingClientRect().right) <= Math.round(document.querySelector('.chat').getBoundingClientRect().right)))

  // Un recordatorio para hoy, sin hora, cuando ya pasaron las 8.
  ans = cita({ tipo: 'recordatorio', fecha: '2026-12-23', hora: '', titulo: 'Llevar taquetes' })
  await ask('recuérdame hoy llevar taquetes')
  rec(`${t} hoy sin hora: la tarjeta dice que no va a sonar`, await p.getByRole('region', { name: 'Recordatorio por confirmar' }).getByText(/no va a sonar ningún aviso/).isVisible())
  await p.getByRole('button', { name: 'Confirmar' }).click(); await p.waitForTimeout(700)
  rec(`${t} hoy sin hora: no promete alarma`, !(await p.getByRole('button', { name: 'Agregar con alarma' }).count()) && await p.getByRole('button', { name: 'Agregar al calendario' }).isVisible() && await seVe('Edítala en la Agenda y ponle una hora'))
  await go('/agenda')
  rec(`${t} la Agenda tampoco la promete`, !(await p.getByRole('button', { name: 'Agregar con alarma' }).count()))
  await p.getByRole('button', { name: 'Nueva cita' }).click()
  await p.getByRole('group', { name: 'Tipo de cita' }).getByRole('button', { name: 'Recordatorio' }).click()
  rec(`${t} el formulario pide la hora`, await p.getByText(/ya pasó su hora\. Ponle una hora/).isVisible())
  await p.getByLabel('Hora').fill('18:00')
  rec(`${t} con hora ya no lo dice`, !(await p.getByRole('form', { name: 'Nueva cita' }).getByText(/ya pasó su hora/).count()))

  // Dictar la venta.
  await go('/venta/nueva')
  await p.getByRole('tab', { name: /Dictar/ }).click()
  const venta = p.getByRole('region', { name: 'Dictar la venta' })
  await venta.getByRole('button', { name: 'Dictar' }).click(); await p.waitForTimeout(150); await falta('not-allowed')
  rec(`${t} venta: se ve que falta el permiso`, await seVe('Da permiso de usar el micrófono'))
  await p.evaluate(() => scrollTo(0, 0))
  falla = true; await p.getByLabel('Venta dictada').fill('¿cuánto ganamos este mes?'); await p.getByRole('button', { name: 'Preparar venta' }).click(); await p.waitForTimeout(500); falla = false
  rec(`${t} venta: se ve que falló el servidor`, await seVe('El asistente no pudo contestar'))
  rec(`${t} venta: no manda el dinero del negocio`, !/balance|cobrado|gastos/i.test(reqs.at(-1).context), reqs.at(-1).context.slice(0, 60))

  // Lista de cortes: la caja no se edita mientras se dicta, y «Borrar» quita el aviso.
  await go('/cortes')
  await p.getByRole('button', { name: 'Dictar las piezas' }).filter({ visible: true }).click(); await p.waitForTimeout(150)
  await oye('una puerta de 700 por 400')
  const piezas = p.getByLabel('Pega, dicta o escribe tus piezas')
  rec(`${t} cortes: no se escribe encima del dictado`, await piezas.evaluate((e) => e.readOnly))
  await falta('network'); await p.waitForTimeout(200)
  rec(`${t} cortes: al parar ya se puede corregir`, !(await piezas.evaluate((e) => e.readOnly)) && (await p.getByText('Para dictar se necesita internet').filter({ visible: true }).count()) === 1)
  await p.getByRole('button', { name: 'Borrar', exact: true }).filter({ visible: true }).click()
  rec(`${t} cortes: «Borrar» quita el aviso`, !(await p.getByText('Para dictar se necesita internet').filter({ visible: true }).count()))
  await context.close()
}

/** El asistente nuevo: consulta, varias tarjetas, corregir, quitar, confirmar todo, deshacer, detener, sin internet y recargar. */
async function platicas(tema) {
  const t = `v2 ${tema}`
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const reqs = [], v1 = [], errs = [], fallas = []
  let guion = [], tarda = 0
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !letra(m) && !/ERR_INTERNET_DISCONNECTED|ERR_ABORTED/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript((x) => {
    if (x === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    // Aquí se confirma con el dedo; lo de decir «sí» va en `conSi`.
    localStorage.setItem('assistant:si', '0')
    window.__voz = []
    speechSynthesis.speak = (u) => { window.__voz.push(u.text) }
    speechSynthesis.cancel = () => undefined
  }, tema)
  await p.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  // Lo mismo que revisa el servidor de verdad: alterna, y a cada herramienta le toca su respuesta.
  const revisa = (h) => {
    if (h[0]?.role !== 'user' || h.at(-1).role !== 'user') return 'empieza o termina mal'
    for (const [i, m] of h.entries()) {
      if (!m.content.length || (i && h[i - 1].role === m.role)) return 'no alterna'
      const pide = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id).join(), da = (h[i + 1]?.content ?? []).filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id).join()
      if (pide !== da) return 'herramienta sin respuesta'
    }
  }
  let ids = 0
  const usa = (name, input = {}) => ({ type: 'tool_use', id: `tu_${++ids}`, name, input })
  await p.route(/\/api\/assistant$/, async (r) => {
    const b = r.request().postDataJSON()
    if (b.v !== 2) { v1.push(b); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"text":"viejo"}' }) }
    reqs.push(b)
    const mal = revisa(b.hilo); if (mal) fallas.push(mal)
    const paso = guion.shift() ?? 'Se acabó el guion.', content = typeof paso === 'string' ? [{ type: 'text', text: paso }] : [{ type: 'thinking', thinking: '', signature: 'f' }, ...paso]
    if (tarda) await new Promise((s) => setTimeout(s, tarda))
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 2, pv: 'a91c', estado: typeof paso === 'string' ? 'listo' : 'sigue', text: typeof paso === 'string' ? paso : '', turno: { role: 'assistant', content }, uso: { modelo: 'prueba', entrada: 1, cache_leida: 1, cache_escrita: 1, salida: 1 } }) }).catch(() => undefined)
  })
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(700) }
  const shot = async (n) => {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${t} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    const chicos = await p.evaluate(() => [...document.querySelectorAll('.chat .card button, .chat .card a, .chat-form button, .chat-log > .btn')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map((b) => `${b.textContent || b.ariaLabel} ${b.offsetWidth}x${b.offsetHeight}`))
    rec(`${t} ${n}: botones de 44 px`, !chicos.length, chicos.join(' | '))
    if (shots) await p.screenshot({ path: `${shots}/v2-${tema}-${n}.png` })
  }
  const caja = p.getByLabel('Tu pregunta')
  const manda = async (q, ...pasos) => { guion = pasos; await caja.fill(q); await p.getByRole('button', { name: 'Enviar' }).click() }
  const ask = async (q, ...pasos) => { await manda(q, ...pasos); await p.waitForTimeout(400); await p.locator('.bubble.typing').waitFor({ state: 'detached' }); await p.waitForTimeout(250) }
  const boton = (name) => p.getByRole('button', { name, exact: true })
  const voz = () => p.evaluate(() => window.__voz.splice(0).join(' '))
  const filas = (tabla) => p.evaluate(async (x) => { const l = await indexedDB.databases(); const db = await new Promise((r) => { const q = indexedDB.open(l[0].name); q.onsuccess = () => r(q.result) }); return new Promise((r) => { const q = db.transaction(x).objectStore(x).getAll(); q.onsuccess = () => r(q.result.filter((y) => !y.deletedAt)) }) }, tabla)
  const ultimo = () => JSON.stringify(reqs.at(-1).hilo.at(-1).content)
  const gasto = (x) => usa('proponer_gasto', { concepto: 'Gasolina', monto: 500, ...x })
  const medir = (x) => usa('proponer_cita', { tipo: 'medir', fecha: '2027-02-05', hora: '10:00', cliente: 'Ana Ruiz', ...x })

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  // Una plática guardada por la versión anterior.
  await p.evaluate(async () => {
    const { db } = await import('/src/data/db.ts'), { createContact } = await import('/src/data/contacts.ts')
    const b = (await db.business.toArray())[0]
    await createContact(b.id, 'customer', { name: 'Lupita Gómez' }); await createContact(b.id, 'customer', { name: 'Lupita Ruiz' })
    localStorage.setItem(`houselite-asistente-${b.id}`, JSON.stringify({ at: Date.now(), m: [{ role: 'user', content: 'plática de antes' }, { role: 'assistant', content: 'Contesté antes de actualizar.' }] }))
  })
  await go('/asistente')
  rec(`${t} la plática de antes se sigue viendo`, await p.getByText('Contesté antes de actualizar.').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await boton('Sin voz').click()

  // 1. Tres encargos en una pregunta, con una consulta en medio.
  tarda = 700
  await manda('apunta 500 de gasolina, agenda medir con Ana Ruiz el 5 de febrero a las 10 y dime cuánto vendí', [usa('listar', { que: 'ventas' }), gasto(), medir()], 'Te dejé el gasto y la cita listos para confirmar. No hay ventas.')
  await p.getByText(/Preparando lo que pediste…|Buscando en tus ventas…/).waitFor()
  rec(`${t} mientras busca dice qué hace y se puede detener`, await boton('Detener la respuesta').isVisible())
  await shot('1-buscando')
  await p.getByText('Te dejé el gasto').waitFor(); tarda = 0; await p.waitForTimeout(300)
  rec(`${t} el hilo empieza con la plática de antes`, reqs[0].hilo[0].content[0].text === 'plática de antes' && reqs[0].v === 2 && reqs[0].puede.includes('owner'))
  rec(`${t} la segunda vuelta lleva las tres respuestas`, reqs[1].hilo.at(-1).content.length === 3 && /Lista como a1/.test(ultimo()) && /Lista como a2/.test(ultimo()))
  rec(`${t} salen dos tarjetas y nada guardado`, await p.getByRole('heading', { name: 'Faltan 2 cosas por confirmar' }).isVisible() && !(await filas('txn')).length && !(await filas('appointment')).length)
  const leido = await voz()
  rec(`${t} lee la respuesta y el resumen del lote`, /Te dejé el gasto.*Son 2 cosas por confirmar.*Gasto.*Cita.*confirma en la pantalla/.test(leido), leido)
  await shot('2-dos-tarjetas')

  // 2. Se corrige hablando, y no se propone otra.
  await ask('el gasto eran 600', [usa('cambiar_pendiente', { accion: 'a1', cambios: [{ campo: 'monto', valor: '600' }] })], 'Corregido: 600.')
  rec(`${t} corregir cambia la tarjeta`, await p.locator('.lote').getByText(/\$600/).isVisible() && !(await p.locator('.lote').getByText(/\$500/).count()) && (await p.locator('.lote-paso').count()) === 2)
  rec(`${t} supo qué había por confirmar`, /por_confirmar>\\na1: Gasto por confirmar/.test(JSON.stringify(reqs.at(-2).hilo.at(-1).content)))
  rec(`${t} lo de antes del hilo no cambia`, JSON.stringify(reqs.at(-1).hilo.slice(0, reqs[1].hilo.length)) === JSON.stringify(reqs[1].hilo) && reqs.at(-1).resumen === reqs[0].resumen)

  // 3. Recargar conserva las tarjetas; se agrega otra y se quita con el dedo.
  await p.reload(); await p.locator('.lote').waitFor()
  rec(`${t} al recargar siguen las tarjetas`, (await p.locator('.lote-paso').count()) === 2 && await p.locator('.lote').getByText(/\$600/).isVisible())
  await ask('y apunta 80 de lija', [gasto({ concepto: 'Lija', monto: 80 })], 'Listo para confirmar.')
  rec(`${t} la tercera se suma al mismo lote y el hilo sigue`, (await p.locator('.lote-paso').count()) === 3 && reqs.at(-1).hilo.length > 8, String(reqs.at(-1).hilo.length))
  await p.locator('.lote-paso').filter({ hasText: 'Lija' }).getByRole('button', { name: 'Quitar' }).click(); await p.waitForTimeout(300)
  rec(`${t} se quita una`, (await p.locator('.lote-paso').count()) === 2)

  // 4. Confirmar todo.
  await boton('Confirmar todo').click(); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  const g = await filas('txn'), a = await filas('appointment')
  rec(`${t} confirmar todo guarda las dos y solo esas`, g.length === 1 && g[0].amountCents === 60000 && a.length === 1, `${g.length} gastos, ${a.length} citas`)
  rec(`${t} ofrece «Agregar con alarma»`, await boton('Agregar con alarma').isVisible())
  await shot('3-guardado')
  await ask('gracias', 'De nada.')
  rec(`${t} lo guardado queda dicho en el chat y su tarjeta se quita`, !(await p.locator('.lote').count()) && await p.locator('.bubble', { hasText: /Cita agendada: .*5 de febrero.*Ana Ruiz\./ }).isVisible())
  rec(`${t} se entera de lo guardado y lo quitado`, /<hecho>a1 guardado.*gasto [0-9a-f]{8}/.test(ultimo()) && /<quitado>a3/.test(ultimo()))
  await ask('otra cosa', 'Dime.')
  rec(`${t} no se lo repite`, !/<hecho>/.test(ultimo()))

  // 5. Deshacer pregunta primero.
  await ask('me equivoqué, deshaz eso', [usa('deshacer_ultimo')], 'Toca «Sí, deshacer» en la pantalla.')
  rec(`${t} deshacer pregunta antes`, await p.getByText('¿Deshacer esto?').isVisible() && (await filas('txn')).length === 1)
  await shot('4-deshacer')
  await boton('Sí, deshacer').click(); await p.getByText('Se deshizo:').waitFor()
  rec(`${t} deshacer quita lo guardado`, !(await filas('txn')).length && !(await filas('appointment')).length)

  // 6. Dos Lupitas dentro de un lote.
  await ask('medir con Lupita el 5 y 90 de clavos', [medir({ cliente: 'Lupita' }), gasto({ concepto: 'Clavos', monto: 90 })], 'Escoge cuál Lupita.')
  rec(`${t} lote con duda: la otra sí se puede confirmar`, (await p.getByRole('group', { name: /Cuál es/ }).getByRole('button').count()) === 3 && await p.getByRole('button', { name: /^Confirmar este \d+: Gasto/ }).isVisible())
  await shot('5-escoger')
  await p.getByRole('button', { name: /Lupita Ruiz/ }).click(); await p.waitForTimeout(400)
  rec(`${t} al escoger ya se puede confirmar todo`, await boton('Confirmar todo').isVisible() && !(await filas('appointment')).length)
  await boton('Quitar todo').click(); await p.waitForTimeout(300)
  rec(`${t} quitar todo no guarda nada`, !(await p.locator('.lote').count()) && !(await filas('txn')).length)

  // 7. Detener, y sin internet: la pregunta regresa al cuadro.
  tarda = 3000
  await manda('¿cómo va el mes?', 'Tarde.'); await p.waitForTimeout(400)
  await boton('Detener la respuesta').click(); await p.waitForTimeout(300)
  rec(`${t} detener regresa la pregunta`, (await caja.inputValue()) === '¿cómo va el mes?' && !(await p.locator('.bubble.typing').count()) && !(await p.getByText('Tarde.').count()))
  tarda = 0
  await context.setOffline(true)
  const van = reqs.length
  await boton('Enviar').click(); await p.waitForTimeout(400)
  rec(`${t} sin internet lo dice y no pierde la pregunta`, await p.getByText(/Sin internet no puedo contestar/).isVisible() && (await caja.inputValue()) === '¿cómo va el mes?' && reqs.length === van)
  await shot('6-sin-internet')
  await context.setOffline(false)

  // 8. Una venta de ayer, sola: su tarjeta de siempre y su comprobante.
  await ask('ayer vendí una repisa en 500', [usa('proponer_venta', { productos: [{ nombre: 'Repisa', cantidad: 1, precio: 500 }], pago: 'contado', fecha: await p.evaluate(() => new Date(Date.now() - 30 * 3600_000).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })) })], 'Lista para confirmar.')
  rec(`${t} la venta dice su fecha`, await p.getByRole('region', { name: 'Venta por confirmar' }).getByText(/^Fecha: /).isVisible())
  await shot('7-venta')
  await boton('Confirmar venta').click(); await p.waitForURL(/\/venta\/.*\/comprobante/)
  rec(`${t} la venta se guarda con su día`, (await filas('txn')).some((x) => x.type === 'sale' && Date.now() - Date.parse(x.date) > 10 * 3600_000))
  await go('/asistente')

  // 9. Un mueble va directo al Cotizador; con algo por confirmar se queda con su botón.
  const closet = () => usa('cotizar_mueble', { accion: 'nuevo', muebles: [{ clave: 'cot_closet', ancho: '2.40', alto: '2.60' }] })
  await ask('cotiza un clóset de 2.40 por 2.60 y apunta 70 de pijas', [closet(), gasto({ concepto: 'Pijas', monto: 70 })], 'Armé el clóset y te dejé el gasto listo.')
  rec(`${t} mueble con otra tarjeta: no la deja atrás`, new URL(p.url()).pathname === '/asistente' && await p.getByRole('link', { name: 'Abrir en el Cotizador' }).isVisible() && await p.locator('.lote').isVisible())
  await shot('8-mueble-y-gasto')
  await boton('Quitar').click(); await p.waitForTimeout(300)
  await ask('cotiza un clóset de 2.40 por 2.60', [closet()], 'Armado.')
  rec(`${t} mueble solo: abre el Cotizador`, new URL(p.url()).pathname === '/cotizador', p.url())
  await go('/asistente')

  // 10. Mueble y pregunta en el mismo mensaje: la respuesta no se pierde.
  await ask('cotiza un clóset de 2.40 por 2.60 y dime cuánto vendí', [closet()], 'Armé el clóset. Este mes vendiste $12,345.')
  await go('/asistente')
  rec(`${t} mueble y pregunta: se ve la respuesta`, await p.locator('.bubble').last().getByText(/\$12,345[\s\S]*Ya está en el Cotizador/).isVisible())

  // 11. El mueble armado no se va con otro mensaje, y el asistente sabe que está.
  await ask('cotiza un clóset de 2.40 por 2.60 y apunta 70 de pijas', [closet(), gasto({ concepto: 'Pijas', monto: 70 })], 'Listo.')
  await ask('gracias', 'De nada.')
  rec(`${t} el mueble sin abrir se queda y se le cuenta`, await p.getByRole('link', { name: 'Abrir en el Cotizador' }).isVisible() && /Cotización armada/.test(ultimo()))
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await boton('Quitar').click(); await p.waitForTimeout(300)

  // 12. Una venta que dejó la versión anterior pasa al lote: una sola tarjeta.
  await p.evaluate(async () => {
    const { db } = await import('/src/data/db.ts'), b = (await db.business.toArray())[0]
    localStorage.setItem(`houselite-asistente-tarjeta-${b.id}`, JSON.stringify({ at: Date.now(), a: { type: 'venta', cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Banco', producto_id: '', cantidad: 1, precio: 300, medidas: '' }], pago: 'contado', metodo: 'tarjeta', anticipo: 0, encargo: false } }))
  })
  const ventas = (await filas('txn')).length
  await p.reload(); await boton('Confirmar venta').waitFor()
  rec(`${t} la venta dice con qué pagaron`, await p.getByText('De contado (tarjeta)').isVisible())
  await ask('¿sigue ahí la venta?', 'Sí, falta confirmarla.')
  rec(`${t} venta de la versión anterior: una sola tarjeta y el asistente la conoce`, (await boton('Confirmar venta').count()) === 1 && /Venta por confirmar: .*Banco/.test(ultimo()))
  await p.reload(); await boton('Confirmar venta').waitFor()
  rec(`${t} y al recargar sigue siendo una`, (await boton('Confirmar venta').count()) === 1 && (await filas('txn')).length === ventas)
  await boton('Cancelar').click(); await p.waitForTimeout(300)

  // 13. Lote largo en pantalla chica: algo cambió, se detiene, se ve dónde y el segundo toque no lo guarda.
  await p.setViewportSize({ width: 360, height: 640 })
  const roberto = await p.evaluate(async () => {
    const { db } = await import('/src/data/db.ts'), { createContact } = await import('/src/data/contacts.ts')
    return (await createContact((await db.business.toArray())[0].id, 'customer', { name: 'Roberto Hernández' })).id
  })
  const seVe = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && !!a && (e === a || e.contains(a) || a.contains(e)) })
  await ask('varias', [medir({ cliente: 'Roberto Hernández', cliente_id: roberto }), ...[1, 2, 3, 4].map((n) => gasto({ concepto: `Cosa ${n}`, monto: n * 10 }))], 'Van cinco.')
  const nombres = await p.locator('.lote button').evaluateAll((l) => l.map((e) => e.ariaLabel || e.textContent))
  rec(`${t} ningún botón del lote se llama igual que otro`, new Set(nombres).size === nombres.length, nombres.join(' | '))
  await p.evaluate(async (id) => { const { db } = await import('/src/data/db.ts'), { updateContact } = await import('/src/data/contacts.ts'); const c = await db.contact.get(id); await updateContact(id, { ...c, name: 'Rogelio Díaz' }) }, roberto)
  const citasAntes = (await filas('appointment')).length
  await boton('Confirmar todo').click(); await p.waitForTimeout(500)
  rec(`${t} se detiene y lleva la vista al paso que cambió`, await seVe(p.locator('.lote-paso').first().getByText(/Cambió desde que lo viste/)))
  if (shots) await p.screenshot({ path: `${shots}/v2-${tema}-9-detenido.png` })
  await p.getByRole('button', { name: 'Confirmar los 4 listos' }).click(); await p.waitForTimeout(700)
  rec(`${t} el segundo toque no guarda lo que cambió`, (await filas('appointment')).length === citasAntes && (await p.locator('.lote-paso.hecho').count()) === 4)

  // 14. Confirmar mientras contesta y llega otra tarjeta: lo guardado sigue a la vista y se puede deshacer.
  tarda = 900
  await manda('y 55 de lijas', [gasto({ concepto: 'Lijas', monto: 55 })], 'Listo.'); await p.waitForTimeout(200)
  await p.getByRole('button', { name: /^Confirmar este/ }).click()
  await caja.fill('algo que escribí')
  await p.getByText('Listo.', { exact: true }).last().waitFor(); await p.locator('.bubble.typing').waitFor({ state: 'detached' }); tarda = 0; await p.waitForTimeout(300)
  rec(`${t} lo guardado a media respuesta no desaparece`, (await p.locator('.lote-paso.hecho').count()) === 5 && (await p.locator('.lote-paso.pendiente').count()) === 1)
  for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
    await p.setViewportSize({ width: w, height: h })
    await p.getByRole('button', { name: 'Deshacer lo guardado' }).click(); await p.waitForTimeout(400)
    rec(`${t} ${w}x${h}: se ve «Sí, deshacer»`, await seVe(boton('Sí, deshacer')))
    if (shots) await p.screenshot({ path: `${shots}/v2-${tema}-10-deshacer-${w}.png` })
    await boton('No').click()
  }
  await p.setViewportSize({ width: 360, height: 780 })
  await p.getByRole('button', { name: /^Quitar \d+: .*Lijas/ }).click(); await p.waitForTimeout(300)

  // 15. Dos citas: cada botón dice de cuál es.
  await ask('dos citas', [medir({ fecha: '2027-03-01' }), medir({ fecha: '2027-03-02', cliente: 'Lupita Ruiz' })], 'Van dos.')
  await boton('Confirmar todo').click(); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor(); await p.waitForTimeout(400)
  const alarmas = await p.getByRole('button', { name: /^Agregar con alarma/ }).allTextContents(), dichas = await p.locator('.lote-hecho .lote-texto').allTextContents()
  rec(`${t} dos citas se distinguen`, alarmas.length === 2 && new Set(alarmas).size === 2 && dichas.length === 2 && new Set(dichas).size === 2, [...alarmas, ...dichas].join(' | '))
  await shot('11-dos-citas')

  // 16. Lo escrito mientras contestaba no se pierde al detener.
  tarda = 3000
  await manda('¿y la meta?', 'Tarde.'); await p.waitForTimeout(300); await caja.fill('mejor otra cosa')
  await boton('Detener la respuesta').click(); await p.waitForTimeout(300); tarda = 0
  rec(`${t} detener no borra lo que se escribió`, (await caja.inputValue()) === '¿y la meta?\nmejor otra cosa')
  const alto = await boton('Nueva conversación').evaluate((e) => e.offsetHeight)
  rec(`${t} «Nueva conversación» mide 44`, alto >= 44, String(alto))

  await boton('Nueva conversación').click(); await p.waitForTimeout(300)
  await ask('hola', 'Hola.')
  rec(`${t} «Nueva conversación» empieza otro hilo`, reqs.at(-1).hilo.length === 1)
  rec(`${t} nunca usó el ciclo viejo y el hilo siempre fue válido`, !v1.length && !fallas.length, fallas.join(', '))
  rec(`${t}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}
/** El servidor nuevo se apaga a media plática (contesta el de antes): ninguna tarjeta se pierde, revive ni se guarda dos veces. */
async function cambioDeServidor(tema, width, height) {
  const t = `cambio ${tema} ${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const errs = [], v1 = []
  let viejo = false, tarda = 0, guion = [], ans = { text: 'Va.' }, ids = 0
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !letra(m) && !/status of 503/.test(m.text()) && errs.push(m.text()))
  await context.addInitScript((x) => { if (x === 'oscuro') localStorage.setItem('houselite-theme', 'dark') }, tema)
  await context.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await context.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  const usa = (name, input = {}) => ({ type: 'tool_use', id: `tc_${++ids}`, name, input })
  await context.route(/\/api\/assistant$/, async (r) => {
    const b = r.request().postDataJSON()
    if (b.v !== 2) { v1.push(b); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) }) }
    if (tarda) await new Promise((s) => setTimeout(s, tarda))
    if (viejo) return r.fulfill(VIEJO)
    const paso = guion.shift() ?? 'Listo.', content = typeof paso === 'string' ? [{ type: 'text', text: paso }] : paso
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 2, pv: 'a', estado: typeof paso === 'string' ? 'listo' : 'sigue', text: typeof paso === 'string' ? paso : '', turno: { role: 'assistant', content }, uso: { modelo: 'prueba', entrada: 1, cache_leida: 1, cache_escrita: 1, salida: 1 } }) }).catch(() => undefined)
  })
  const go = async (u, q = p) => { await q.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await q.waitForTimeout(700) }
  const boton = (name, q = p) => q.getByRole('button', { name, exact: true })
  const manda = async (q, pag = p) => { await pag.getByLabel('Tu pregunta').fill(q); await boton('Enviar', pag).click() }
  const ask = async (q, pasos = [], pag = p) => { guion = pasos; await manda(q, pag); await pag.waitForTimeout(400); await pag.locator('.bubble.typing').waitFor({ state: 'detached' }); await pag.waitForTimeout(250) }
  const filas = () => p.evaluate(async () => (await (await import('/src/data/db.ts')).db.txn.toArray()).filter((x) => !x.deletedAt).map((x) => x.amountCents / 100).sort((a, b) => a - b).join())
  const vacia = async () => { await boton('Nueva conversación').click(); await p.evaluate(async () => { const { db } = await import('/src/data/db.ts'); await db.txn.clear() }); viejo = false; await p.reload(); await p.getByLabel('Tu pregunta').waitFor(); await p.waitForTimeout(400) }
  const vieja = async (a) => { await p.evaluate(async (x) => { const { db } = await import('/src/data/db.ts'), b = (await db.business.toArray())[0]; localStorage.setItem(`houselite-asistente-tarjeta-${b.id}`, JSON.stringify({ at: Date.now(), a: x })) }, a); await p.reload(); await p.getByLabel('Tu pregunta').waitFor(); await p.waitForTimeout(500) }
  const VENTA = { type: 'venta', cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Banco', producto_id: '', cantidad: 1, precio: 500, medidas: '' }], pago: 'contado', metodo: 'efectivo', anticipo: 0, encargo: false }
  const GASTO = { type: 'gasto', concepto: 'Gasolina', monto: 500, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo' }
  const gasto = (x) => usa('proponer_gasto', { concepto: 'Gasolina', monto: 500, ...x })
  const closet = () => usa('cotizar_mueble', { accion: 'nuevo', muebles: [{ clave: 'cot_closet', ancho: '2.40', alto: '2.60' }] })
  const abrir = () => p.getByRole('link', { name: 'Abrir en el Cotizador' })
  const shot = async (n) => {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${t} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    if (shots) await p.screenshot({ path: `${shots}/cambio-${tema}-${width}-${n}.png` })
  }

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  await go('/asistente')

  // 1. La venta de la versión anterior se confirma, o se cancela, mientras contesta: no revive.
  for (const que of ['Confirmar venta', 'Cancelar']) {
    await vieja(VENTA); viejo = true; tarda = 1500
    await manda('¿qué tengo hoy?'); await p.waitForTimeout(500)
    await boton(que).click(); await p.waitForTimeout(2200); tarda = 0
    await go('/asistente')
    rec(`${t} «${que}» mientras contesta: no vuelve a salir`, !(await boton('Confirmar venta').count()) && (await filas()) === (que === 'Cancelar' ? '' : '500'), await filas())
    await p.reload(); await p.waitForTimeout(700)
    rec(`${t} «${que}»: al recargar tampoco`, !(await boton('Confirmar venta').count()))
    await vacia()
  }

  // 2. Un gasto de la versión anterior no se pierde.
  await vieja(GASTO); viejo = true
  await ask('¿qué tengo hoy?')
  rec(`${t} el gasto de antes sigue por confirmar`, await p.locator('.lote').getByText(/\$500/).isVisible() && (await boton('Confirmar').count()) === 1)
  await p.reload(); await p.waitForTimeout(700)
  rec(`${t} y también al recargar`, await p.locator('.lote').getByText(/\$500/).isVisible())
  await vacia()

  // 3. Por confirmar en el lote y el ciclo viejo lo corrige: queda una sola.
  for (const [pide, act, corrige, b, total] of [[gasto(), GASTO, { monto: 600 }, 'Confirmar', '600'], [usa('proponer_venta', { productos: [{ nombre: 'Banco', cantidad: 1, precio: 500 }], pago: 'contado' }), VENTA, { productos: [{ ...VENTA.productos[0], precio: 700 }] }, 'Confirmar venta', '700']]) {
    await ask('apunta 500', [[pide], 'Listo.']); viejo = true; ans = { text: 'Revisa y confirma:', action: { ...act, ...corrige } }
    await ask('mejor fue otro precio')
    rec(`${t} ${act.type}: el ciclo viejo sabe qué hay por confirmar`, /por confirmar[\s\S]*\$500/.test(v1.at(-1).messages.at(-1).content) && !(await p.getByText(/Aviso de la app/).count()))
    rec(`${t} ${act.type}: la corrección cambia la tarjeta`, (await boton(b).count()) === 1 && await p.getByText(/Cambié la tarjeta/).isVisible())
    await shot(`1-corrige-${act.type}`)
    await boton(b).click(); await p.waitForTimeout(700); await go('/asistente')
    rec(`${t} ${act.type}: se guarda una vez`, (await filas()) === total, await filas())
    await vacia()
  }

  // 4. El mueble sin abrir se queda aunque el ciclo viejo proponga otra cosa, y al recargar.
  for (const [n, act] of [['gasto', { ...GASTO, concepto: 'Clavos', monto: 20 }], ['venta', VENTA]]) {
    await ask('cotiza un clóset y 70 de pijas', [[closet(), gasto({ concepto: 'Pijas', monto: 70 })], 'Listo.'])
    await boton('Quitar').click(); await p.waitForTimeout(300)
    viejo = true; ans = { text: 'Revisa y confirma:', action: act }
    await ask('apunta otra cosa')
    const las2 = async () => await abrir().isVisible() && (await p.getByRole('button', { name: /^Confirmar/ }).count()) === 1
    rec(`${t} mueble y ${n}: se ven los dos`, await las2())
    await shot(`2-mueble-${n}`)
    await p.reload(); await p.waitForTimeout(900)
    rec(`${t} mueble y ${n}: al recargar siguen los dos`, await las2())
    await abrir().click(); await p.waitForTimeout(700); await go('/asistente')
    rec(`${t} mueble y ${n}: al abrirlo se quita solo el mueble`, !(await abrir().count()) && (await p.getByRole('button', { name: /^Confirmar/ }).count()) === 1)
    await p.reload(); await p.waitForTimeout(700)
    rec(`${t} mueble y ${n}: ya abierto no vuelve`, !(await abrir().count()))
    await vacia()
  }

  // 5. Deshacer, confirmar otra y volver a deshacer.
  await ask('tres', [['A', 'B', 'C'].map((x, i) => gasto({ concepto: x, monto: i + 1 })), 'Van.'])
  const deshaz = async (x) => { await p.getByRole('button', { name: /Deshacer lo guardado/ }).click(); await boton('Sí, deshacer').click(); await p.getByText('Se deshizo:').waitFor(); return p.locator('.lote-fin').getByText(new RegExp(`${x}: `)).isVisible() }
  await p.getByRole('button', { name: /^Confirmar este 1/ }).click(); await p.waitForTimeout(400)
  rec(`${t} deshacer la primera`, await deshaz('A'))
  await p.getByRole('button', { name: /^Confirmar este 2/ }).click(); await p.waitForTimeout(400)
  rec(`${t} lo que se confirma después también se puede deshacer`, await deshaz('B') && (await filas()) === '')
  await boton('Confirmar').click(); await p.waitForTimeout(400)
  await ask('deshaz C', [[usa('deshacer_ultimo')], 'Toca «Sí, deshacer».'])
  rec(`${t} y pedido por la plática sale la pregunta`, await boton('Sí, deshacer').isVisible())
  await shot('3-deshacer')
  await vacia()

  // 6. Dos pestañas de verdad con el mismo lote: cada una propone lo suyo.
  await ask('200 de clavos', [[gasto({ concepto: 'Clavos', monto: 200 })], 'Listo.'])
  const q = await context.newPage(); q.setDefaultTimeout(8000)
  await q.goto(`${BASE}/asistente`); await q.locator('.lote').waitFor()
  await ask('50 de lija', [[gasto({ concepto: 'Lija', monto: 50 })], 'Listo.'])
  await ask('sueldo de Beto 3000', [[gasto({ concepto: 'Sueldo Beto', monto: 3000 })], 'Listo.'], q)
  await boton('Confirmar todo').click(); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  rec(`${t} dos pestañas: la otra sigue enseñando lo suyo`, await q.locator('.lote').getByText(/Sueldo Beto/).isVisible())
  await boton('Confirmar todo', q).click(); await q.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  rec(`${t} dos pestañas: se guardan las tres, una vez`, (await filas()) === '50,200,3000', await filas())
  await q.close()
  rec(`${t}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}
/** Guardar diciendo «sí»: solo después de leer todo, solo lo sencillo, solo con un «sí» claro y una sola vez. */
async function conSi(tema, width, height) {
  const t = `sí ${tema} ${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const reqs = [], errs = []
  let guion = [], ids = 0
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !letra(m) && errs.push(m.text()))
  await p.addInitScript((x) => {
    if (x === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    window.__mic = []; window.__voz = []; window.__abre = true
    class Dictado {
      start() { window.__mic.push(this); setTimeout(() => (window.__abre ? this.onstart?.() : this.onerror?.({ error: 'not-allowed' })), 20) }
      stop() { setTimeout(() => this.onend?.(), 20) }
      abort() {}
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
    // Una voz que tarda lo suyo; callarla también «termina» la frase, como en Safari.
    let cola = [], reloj
    const sigue = () => { const u = cola[0]; if (!u) return; u.onstart?.(); reloj = setTimeout(() => { cola.shift(); u.onend?.(); sigue() }, u.text.length * 26) }
    speechSynthesis.speak = (u) => { window.__voz.push(u.text); cola.push(u); if (cola.length === 1) sigue() }
    speechSynthesis.cancel = () => { clearTimeout(reloj); const c = cola; cola = []; c.forEach((u) => u.onend?.()) }
  }, tema)
  await p.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  const usa = (name, input = {}) => ({ type: 'tool_use', id: `ts_${++ids}`, name, input })
  await p.route(/\/api\/assistant$/, async (r) => {
    const b = r.request().postDataJSON(); reqs.push(b)
    const paso = guion.shift() ?? 'Bien.', content = typeof paso === 'string' ? [{ type: 'text', text: paso }] : paso
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 2, pv: 'a', estado: typeof paso === 'string' ? 'listo' : 'sigue', text: typeof paso === 'string' ? paso : '', turno: { role: 'assistant', content }, uso: { modelo: 'prueba', entrada: 1, cache_leida: 1, cache_escrita: 1, salida: 1 } }) })
  })
  const boton = (name) => p.getByRole('button', { name, exact: true })
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(500) }
  const caja = p.getByLabel('Tu pregunta')
  const gasto = (x) => usa('proponer_gasto', { concepto: 'Gasolina', monto: 500, ...x })
  const ask = async (q, ...pasos) => { guion = pasos; await caja.fill(q); await boton('Enviar').click(); await p.waitForTimeout(300); await p.locator('.bubble.typing').waitFor({ state: 'detached' }) }
  const filas = () => p.evaluate(async () => (await (await import('/src/data/db.ts')).db.txn.toArray()).filter((x) => !x.deletedAt).map((x) => x.amountCents / 100).sort((a, b) => a - b).join())
  const mics = () => p.evaluate(() => window.__mic.length)
  const voz = () => p.evaluate(() => window.__voz.splice(0).join(' '))
  const pide = p.getByText('Di sí para guardar')
  const oyendo = () => pide.waitFor({ timeout: 25_000 })
  const dice = (...ts) => p.evaluate((l) => window.__mic.at(-1).onresult?.({ resultIndex: 0, results: l.map((x) => Object.assign([{ transcript: x, confidence: 0.9 }], { isFinal: true })) }), ts)
  const fin = async (x) => { await p.getByText(x).waitFor(); await p.waitForTimeout(200) }
  const limpia = async () => { await boton('Nueva conversación').click(); await p.evaluate(async () => { await (await import('/src/data/db.ts')).db.txn.clear() }); await voz() }
  const shot = async (n) => {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${t} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    if (shots) await p.screenshot({ path: `${shots}/si-${tema}-${width}-${n}.png` })
  }

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  await go('/asistente')
  const interruptor = p.getByRole('checkbox', { name: /Guardar diciendo/ })
  rec(`${t} sin voz no hay interruptor`, !(await interruptor.count()))
  await ask('500 de gasolina', [gasto()], 'Listo.'); await p.waitForTimeout(600)
  rec(`${t} sin voz ni lee ni abre el micrófono`, !(await voz()) && !(await mics()))
  await limpia()
  await boton('Sin voz').click()
  rec(`${t} con voz sale prendido`, await interruptor.isChecked())

  // 1. Dos cosas: lee todo, escucha, «sí», guarda.
  await ask('500 de gasolina y 80 de lija', [gasto(), gasto({ concepto: 'Lija', monto: 80 })], 'Te dejé dos gastos.')
  rec(`${t} mientras lee no escucha`, await p.getByText('Te leo lo que se va a guardar…').isVisible() && !(await mics()))
  await shot('1-leyendo')
  await oyendo()
  const leido = await voz()
  rec(`${t} leyó las dos completas`, /Te dejé dos gastos\..*Gasolina: 500 pesos.*De contado.*Lija: 80 pesos.*De contado.*¿Lo guardo\?$/.test(leido), leido)
  rec(`${t} oyendo: se ve y se puede parar`, (await boton('Dejar de escuchar').boundingBox()).height >= 44 && await pide.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + 5, (r.top + r.bottom) / 2)) }))
  await shot('2-oyendo')
  rec(`${t} nada guardado antes del «sí»`, (await filas()) === '')
  await dice('sí'); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor(); await p.waitForTimeout(700)
  rec(`${t} «sí» guarda las dos, una vez`, (await filas()) === '80,500' && (await mics()) === 1, await filas())
  rec(`${t} y lo dice`, /quedó guardado/.test(await voz()))
  await limpia()

  // 2. No, su propia voz, silencio y «sí… bueno no».
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo()
  await dice('lo guardo'); await p.waitForTimeout(1800)
  rec(`${t} su propia voz no contesta`, await pide.isVisible())
  await dice('lo guardo', 'no'); await fin(/No guardé nada/)
  rec(`${t} «no» no guarda y deja la tarjeta`, (await filas()) === '' && await boton('Confirmar').isVisible())
  await shot('3-no')
  await limpia()
  let van = await mics()
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo(); await p.getByText(/No te escuché/).waitFor({ timeout: 12_000 }); await p.waitForTimeout(1500)
  rec(`${t} silencio: deja de oír, no insiste y no guarda`, (await mics()) === van + 1 && (await filas()) === '' && await boton('Confirmar').isVisible())
  await limpia()

  // 3. Lo demás es una corrección: cambia la tarjeta, se vuelve a leer y ahora sí.
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo(); await voz()
  guion = [[usa('cambiar_pendiente', { accion: 'a1', cambios: [{ campo: 'monto', valor: '600' }] })], 'Corregido.']
  await dice('sí', 'bueno no, eran 600')
  await p.locator('.bubble.user', { hasText: 'eran 600' }).waitFor(); await p.locator('.lote').getByText(/\$600/).waitFor()
  rec(`${t} «sí, bueno no…» no guarda: corrige`, (await filas()) === '')
  await oyendo()
  rec(`${t} lee la corregida`, /600 pesos/.test(await voz()))
  await dice('sí'); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  rec(`${t} y guarda lo corregido`, (await filas()) === '600', await filas())
  // Una respuesta que no cambia tarjetas no vuelve a preguntar.
  await limpia(); van = await mics()
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo(); await boton('Dejar de escuchar').click()
  await ask('gracias', 'De nada.'); await p.waitForTimeout(1800)
  rec(`${t} sin tarjetas nuevas no vuelve a escuchar`, (await mics()) === van + 1 && !(await pide.count()))
  await limpia()

  // 4. Cambió por debajo entre leerla y el «sí»: se vuelve a leer.
  const id = await p.evaluate(async () => { const { db } = await import('/src/data/db.ts'), { createContact } = await import('/src/data/contacts.ts'); return (await createContact((await db.business.toArray())[0].id, 'supplier', { name: 'Maderas Ruiz' })).id })
  await ask('500 a Maderas Ruiz', [gasto({ concepto: 'Tablas', proveedor: 'Maderas Ruiz', proveedor_id: id })], 'Va.'); await oyendo(); await voz()
  await p.evaluate(async (x) => { const { db } = await import('/src/data/db.ts'), { updateContact } = await import('/src/data/contacts.ts'); await updateContact(x, { ...(await db.contact.get(x)), name: 'Triplay Díaz' }) }, id)
  await dice('sí'); await p.getByText('Te leo lo que se va a guardar…').waitFor()
  rec(`${t} cambió: no guarda lo que no se leyó`, (await filas()) === '')
  await oyendo()
  rec(`${t} cambió: lo lee otra vez`, /Algo cambió.*Triplay Díaz/.test(await voz()))
  await dice('sí'); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  rec(`${t} cambió: el segundo «sí» guarda`, (await filas()) === '500', await filas())
  await limpia()

  // 5. Con el dedo: más de $5,000 entre todas, y nómina.
  van = await mics()
  await ask('3000 de tablas y 2500 de pintura', [gasto({ concepto: 'Tablas', monto: 3000 }), gasto({ concepto: 'Pintura', monto: 2500 })], 'Van.'); await p.waitForTimeout(6000)
  rec(`${t} más de $5,000 entre todas: solo con el dedo`, (await mics()) === van && !(await p.locator('.si-voz').count()) && /confirma en la pantalla/.test(await voz()))
  await limpia()
  await ask('sueldo de Beto', [gasto({ concepto: 'Sueldo Beto', monto: 1000 })], 'Va.'); await p.waitForTimeout(5000)
  rec(`${t} nómina: solo con el dedo`, (await mics()) === van && await boton('Confirmar').isVisible())
  await limpia()

  await p.evaluate(async () => { const { db } = await import('/src/data/db.ts'), { saveWorker } = await import('/src/data/attendance.ts'); await saveWorker((await db.business.toArray())[0].id, { name: 'Chuy Pérez' }) })
  await ask('págale 800 a Chuy', [gasto({ concepto: 'Pago a Chuy', monto: 800 })], 'Va.'); await p.waitForTimeout(5000)
  rec(`${t} pago a alguien de Horas del equipo: solo con el dedo`, (await mics()) === van && await boton('Confirmar').isVisible())
  await limpia()

  // 5b. «sí… bueno no» y el navegador se come el «bueno no».
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo()
  const manda = (...l) => p.evaluate((x) => window.__mic.at(-1).onresult?.({ resultIndex: 0, results: x.map(([t, f]) => Object.assign([{ transcript: t, confidence: 0.9 }], { isFinal: f })) }), l)
  await manda(['sí', true]); await p.waitForTimeout(400); await manda(['sí', true], ['bueno no', false]); await p.waitForTimeout(400); await manda(['sí', true], ['', true])
  await fin(/No te oí bien/)
  rec(`${t} «sí… bueno no» retirado: no guarda`, (await filas()) === '' && await boton('Confirmar').isVisible())
  await limpia()

  // 5c. La cámara deja de escuchar, aunque no se escoja foto.
  await ask('500 de gasolina', [gasto()], 'Va.'); await oyendo()
  const abreFotos = p.waitForEvent('filechooser')
  await p.getByRole('button', { name: /^Mandar una foto/ }).click(); await abreFotos
  await dice('sí'); await p.waitForTimeout(2200)
  rec(`${t} abrir la cámara deja de escuchar`, (await filas()) === '' && !(await pide.count()))
  await limpia()

  // 5d. Con varias, al subir a revisarlas el aviso y «Parar» siguen a la vista.
  await ask('cinco gastos', [1, 2, 3, 4, 5].map((n) => gasto({ concepto: `Lija ${n}`, monto: n * 10 })), 'Van.'); await oyendo()
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300)
  const parar = await boton('Dejar de escuchar').boundingBox()
  rec(`${t} arriba de la lista se ve que escucha`, await p.evaluate(() => scrollY) === 0 && parar.y >= 0 && parar.y + parar.height <= height && await pide.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + 5, (r.top + r.bottom) / 2)) }), JSON.stringify(parar))
  await shot('5-arriba')
  await boton('Dejar de escuchar').click(); await dice('sí'); await p.waitForTimeout(2000)
  rec(`${t} y se puede parar desde ahí`, (await filas()) === '' && !(await pide.count()))
  await limpia()

  // 6. Interrumpir la lectura, tocar la tarjeta, escribir, salir de la pantalla o apagar la voz: ese «sí» ya no se espera.
  for (const [que, hace] of [
    ['parar la lectura', () => boton('Dejar de leer').click()],
    ['escribir', () => caja.fill('mejor')],
    ['apagar la voz', async () => { await boton('Voz').click(); await boton('Sin voz').click() }],
    ['cambiar de pantalla', async () => { await go('/deudas'); await go('/asistente') }],
  ]) {
    van = await mics()
    await ask('500 de gasolina', [gasto()], 'Va.'); await p.getByText('Te leo lo que se va a guardar…').waitFor(); await hace(); await p.waitForTimeout(5000)
    rec(`${t} ${que}: no abre el micrófono ni guarda`, (await mics()) === van && (await filas()) === '' && !(await pide.count()) && await boton('Confirmar').isVisible())
    await caja.fill(''); await limpia()
  }
  await ask('500 de gasolina y 80 de lija', [gasto(), gasto({ concepto: 'Lija', monto: 80 })], 'Van.'); await oyendo()
  await p.getByRole('button', { name: /^Quitar 2/ }).click(); await dice('sí'); await p.waitForTimeout(2200)
  rec(`${t} quitar una con el dedo mientras oye: el «sí» no cuenta`, (await filas()) === '' && !(await pide.count()) && await boton('Confirmar').isVisible())
  await limpia()

  // 7. iPhone: no deja abrir el micrófono sin un toque.
  await p.evaluate(() => { window.__abre = false })
  await ask('500 de gasolina', [gasto()], 'Va.'); await p.getByText(/no dejó abrir el micrófono/).waitFor({ timeout: 15_000 })
  rec(`${t} sin micrófono: lo dice y queda el botón`, (await filas()) === '')
  await shot('4-sin-microfono')
  await boton('Confirmar').click(); await p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  rec(`${t} con el dedo se guarda igual`, (await filas()) === '500')
  await p.evaluate(() => { window.__abre = true })
  await limpia()

  // 8. Una venta sola abre su comprobante.
  await ask('vendí una repisa en 500', [usa('proponer_venta', { productos: [{ nombre: 'Repisa', cantidad: 1, precio: 500 }], pago: 'contado' })], 'Va.'); await oyendo()
  await dice('sí'); await p.waitForURL(/\/venta\/.*\/comprobante/); await p.waitForTimeout(700)
  rec(`${t} la venta se guarda una vez y abre su comprobante`, (await filas()) === '500' && /quedó guardado/.test(await voz()), await filas())
  await go('/asistente'); await limpia()

  // 9. Apagado: se queda apagado al recargar y lee como antes.
  await interruptor.uncheck(); await p.reload(); await caja.waitFor(); van = await mics()
  rec(`${t} el interruptor se acuerda`, !(await interruptor.isChecked()))
  await ask('500 de gasolina', [gasto()], 'Va.'); await p.waitForTimeout(5500)
  rec(`${t} apagado: lee y no escucha`, (await mics()) === van && /Falta que lo confirmes/.test(await voz()) && !(await p.locator('.si-voz').count()))
  rec(`${t}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}
/** Notas y «Por comprar»: medidas que se entienden, dudas que piden el dedo, agregar a una nota, apuntar, marcar y quitar. */
/** El chat nuevo con servidor, voz y micrófono de mentira, y un negocio con Lupita de cliente. */
async function chatSimulado(que, tema, width, height) {
  const t = `${que} ${tema} ${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const reqs = [], errs = []
  let guion = [], ids = 0
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !letra(m) && errs.push(m.text()))
  await p.addInitScript((x) => {
    if (x === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    window.__mic = []; window.__voz = []; window.__abre = true
    class Dictado {
      start() { window.__mic.push(this); setTimeout(() => (window.__abre ? this.onstart?.() : this.onerror?.({ error: 'not-allowed' })), 20) }
      stop() { setTimeout(() => this.onend?.(), 20) }
      abort() {}
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
    // Una voz que tarda lo suyo; callarla también «termina» la frase, como en Safari.
    let cola = [], reloj
    const sigue = () => { const u = cola[0]; if (!u) return; u.onstart?.(); reloj = setTimeout(() => { cola.shift(); u.onend?.(); sigue() }, u.text.length * 26) }
    speechSynthesis.speak = (u) => { window.__voz.push(u.text); cola.push(u); if (cola.length === 1) sigue() }
    speechSynthesis.cancel = () => { clearTimeout(reloj); const c = cola; cola = []; c.forEach((u) => u.onend?.()) }
  }, tema)
  await p.route(/\/src\/sync\/assistant(V2)?\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  const usa = (name, input = {}) => ({ type: 'tool_use', id: `ts_${++ids}`, name, input })
  await p.route(/\/api\/assistant$/, async (r) => {
    const b = r.request().postDataJSON(); reqs.push(b)
    const paso = guion.shift() ?? 'Bien.', content = typeof paso === 'string' ? [{ type: 'text', text: paso }] : paso
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 2, pv: 'a', estado: typeof paso === 'string' ? 'listo' : 'sigue', text: typeof paso === 'string' ? paso : '', turno: { role: 'assistant', content }, uso: { modelo: 'prueba', entrada: 1, cache_leida: 1, cache_escrita: 1, salida: 1 } }) })
  })
  const boton = (name) => p.getByRole('button', { name, exact: true })
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(600) }
  const caja = p.getByLabel('Tu pregunta')
  const ask = async (q, ...pasos) => { guion = pasos; await caja.fill(q); await boton('Enviar').click(); await p.waitForTimeout(300); await p.locator('.bubble.typing').waitFor({ state: 'detached' }); await p.waitForTimeout(200) }
  const docs = (kind) => p.evaluate(async (k) => (await (await import('/src/data/db.ts')).db.doc.toArray()).filter((x) => x.kind === k && !x.deletedAt).map((x) => ({ ...x.data, id: x.id })), kind)
  const listo = () => p.getByRole('heading', { name: 'Listo, quedó guardado' }).waitFor()
  const mics = () => p.evaluate(() => window.__mic.length)
  const tarjeta = p.locator('.lote')
  const ultimo = () => JSON.stringify(reqs.at(-1).hilo.at(-1).content)
  const shot = async (n) => {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    rec(`${t} ${n}: nada se sale de lado`, w[0] <= w[1], w.join('/'))
    const chicos = await p.evaluate(() => [...document.querySelectorAll('.lote button, .lote a')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map((b) => `${b.textContent} ${b.offsetWidth}x${b.offsetHeight}`))
    rec(`${t} ${n}: botones de 44 px`, !chicos.length, chicos.join(' | '))
    if (shots) await p.screenshot({ path: `${shots}/${que}-${tema}-${width}-${n}.png` })
  }

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  await p.evaluate(async () => {
    const { db } = await import('/src/data/db.ts'), { createContact } = await import('/src/data/contacts.ts')
    await createContact((await db.business.toArray())[0].id, 'customer', { name: 'Lupita Gómez', address: 'Hidalgo 12' })
  })
  await go('/asistente')
  return { t, context, p, errs, usa, boton, go, ask, docs, listo, mics, tarjeta, ultimo, shot }
}

async function conNotas(tema, width, height) {
  const { t, context, p, errs, usa, boton, go, ask, docs, listo, mics, tarjeta, ultimo, shot } = await chatSimulado('notas', tema, width, height)

  // 1. Nota con medidas y tres cosas por comprar, en un dictado.
  await ask('anota para Lupita puerta 80 por 2.10 muro 15 y hay que comprar diez pijas, resistol y lija', [usa('proponer_nota', { texto: 'puerta 80 por 2.10, muro 15', cliente: 'Lupita' }), usa('proponer_compras', { renglones: ['10 pijas de 2 pulgadas', 'Resistol', 'Lija'] })], 'Te dejé la nota y la lista listas para confirmar.')
  rec(`${t} la tarjeta dice las medidas que entendió`, await tarjeta.getByText(/Puerta: ancho.*80 cm.*210 cm.*15 cm/).isVisible() && await tarjeta.getByText(/Lupita Gómez/).isVisible())
  rec(`${t} nada guardado antes de confirmar`, !(await docs('note')).length && !(await docs('compra')).length)
  await shot('1-nota-y-lista')
  await boton('Confirmar todo').click(); await listo()
  const [n] = await docs('note')
  rec(`${t} guarda la nota con sus medidas`, n.customer === 'Lupita Gómez' && n.pieces[0].mm.ancho === 800 && n.pieces[0].mm.alto === 2100 && n.pieces[0].mm.grueso === 150)
  rec(`${t} guarda los tres renglones`, (await docs('compra')).length === 3)
  await go(`/notas/${n.id}`)
  rec(`${t} la nota se abre en su pantalla`, await p.getByText('Lupita Gómez').first().isVisible() || (await p.locator('input').evaluateAll((l) => l.some((x) => x.value === 'Lupita Gómez'))))
  await go('/material-necesario'); rec(`${t} los renglones salen en Por comprar`, await p.getByText('10 pijas de 2 pulgadas').first().isVisible())
  await go('/asistente')

  // 2. Leerlas.
  await ask('¿qué medidas tengo de Lupita y qué falta comprar?', [usa('buscar', { texto: 'Lupita', tipos: ['nota'] }), usa('ver', { tipo: 'nota', id: n.id.slice(0, 8) }), usa('listar', { que: 'por_comprar' })], 'La puerta es de 80 por 2.10.')
  rec(`${t} lee la nota completa y la lista`, /\[nota /.test(ultimo()) && /80 cm/.test(ultimo()) && /Por comprar[\s\S]*Resistol/.test(ultimo()))

  // 3. Agregarle a la nota: antes y después; se deshace.
  await ask('agrégale a la nota de Lupita que el ancho es 90', [usa('proponer_agregar_nota', { nota: 'Lupita', texto: 'ancho 90' })], 'Lista para confirmar.')
  rec(`${t} enseña de cuánto a cuánto cambia`, await tarjeta.getByText(/de 80 cm a 90 cm/).isVisible() && await tarjeta.getByText(/Ahora dice: 80 × 210 cm/).isVisible())
  await shot('2-agregar')
  await boton('Confirmar').click(); await listo()
  rec(`${t} cambia la medida`, (await docs('note'))[0].pieces[0].mm.ancho === 900)
  await ask('deshaz eso', [usa('deshacer_ultimo')], 'Toca el botón.')
  await boton('Sí, deshacer').click(); await p.getByText('Se deshizo:').waitFor()
  rec(`${t} deshacer la regresa como estaba`, (await docs('note')).length === 1 && (await docs('note'))[0].pieces[0].mm.ancho === 800)

  // 4. Marcar y quitar.
  await ask('ya compré el resistol y quita la lija', [usa('proponer_marcar_compras', { que: 'comprado', cuales: ['resistol'] }), usa('proponer_marcar_compras', { que: 'quitar', cuales: ['lija'] })], 'Listas para confirmar.')
  rec(`${t} quitar va en rojo y dice si se recupera`, await p.locator('.lote-paso.peligro').getByText(/Se puede recuperar/).isVisible())
  await shot('3-marcar-y-quitar')
  await boton('Confirmar todo').click(); await listo()
  const l = await docs('compra')
  rec(`${t} una queda comprada y la otra se va`, l.length === 2 && !!l.find((x) => x.text === 'Resistol').done && !l.find((x) => x.text.includes('pijas')).done)

  // 5. Con voz: una duda no abre el micrófono; lo sencillo se guarda con «sí».
  await boton('Nueva conversación').click(); await boton('Sin voz').click()
  let van = await mics()
  await ask('anota puerta 80 por dos ocho', [usa('proponer_nota', { texto: 'puerta 80 por dos ocho' })], '¿El alto es 208 o 280?')
  await p.waitForTimeout(6000)
  rec(`${t} con dudas se ve qué revisar y pide el dedo`, await tarjeta.getByText('Revisa: Alto: ¿208 cm o 280 cm?').isVisible() && (await mics()) === van && await boton('Confirmar').isVisible())
  await shot('4-duda')
  await boton('Quitar').click(); await p.waitForTimeout(300)
  await ask('agrégale a la nota de Lupita muro 12', [usa('proponer_agregar_nota', { nota: 'Lupita', texto: 'puerta muro 12' })], 'Confírmalo.'); await p.waitForTimeout(6000)
  rec(`${t} una medida para una nota con piezas pide el dedo`, (await mics()) === van && await boton('Confirmar').isVisible() && !(await tarjeta.getByText(/Revisa:/).count()))
  await boton('Quitar').click(); await p.waitForTimeout(300)
  await ask('quita las pijas de la lista', [usa('proponer_marcar_compras', { que: 'quitar', cuales: ['pijas'] })], 'Confírmalo.'); await p.waitForTimeout(6000)
  rec(`${t} quitar nunca se guarda con la voz`, (await mics()) === van && (await docs('compra')).length === 2)
  await p.locator('.lote-paso').getByRole('button', { name: 'Quitar', exact: true }).click(); await p.waitForTimeout(300)
  await ask('faltan taquetes', [usa('proponer_compras', { renglones: ['Taquetes'] })], 'Va.')
  await p.getByText('Di sí para guardar').waitFor({ timeout: 25_000 })
  await p.evaluate(() => window.__mic.at(-1).onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'sí', confidence: 0.9 }], { isFinal: true })] }))
  await listo()
  rec(`${t} «sí» apunta lo que falta`, (await docs('compra')).filter((x) => x.text === 'Taquetes').length === 1)
  rec(`${t}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}
async function conRegistros(tema, width, height) {
  const { t, context, p, errs, usa, boton, go, ask, docs, listo, mics, tarjeta, shot } = await chatSimulado('registros', tema, width, height)
  const filas = (tabla) => p.evaluate(async (x) => (await (await import('/src/data/db.ts')).db.table(x).toArray()).filter((r) => !r.deletedAt), tabla)
  const suelta = async () => { await p.waitForTimeout(6000); return mics() }
  const di = (texto) => p.evaluate((x) => window.__mic.at(-1).onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: x, confidence: 0.9 }], { isFinal: true })] }), texto)
  await p.evaluate(async () => {
    const imp = (x) => import(`/src/data/${x}.ts`)
    const { db } = await imp('db'), biz = (await db.business.toArray())[0], [lupita] = await db.contact.toArray()
    const { dayKey, addDays, weekStart } = await imp('dates'), hoy = dayKey(new Date(), biz.timezone)
    const cita = { kind: 'medir', contactId: lupita.id, address: 'Hidalgo 12', note: '' }
    const { createAppointment } = await imp('agenda')
    await createAppointment(biz.id, { ...cita, date: addDays(hoy, 3), time: '10:00', title: 'Clóset' })
    await createAppointment(biz.id, { ...cita, date: addDays(hoy, 8), time: '12:00', title: 'Cocina' })
    const { createSale } = await imp('transactions')
    await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash', contactId: lupita.id })
    const f = await createSale(biz.id, { amountCents: 120_000, concept: 'Buró', paymentMethod: 'cash' })
    await db.txn.update(f.id, { invoice: { id: 'f', uuid: 'u' } })
    const { saveWorker, saveShift } = await imp('attendance'), w = await saveWorker(biz.id, { name: 'Chuy Pérez', rateCents: 6000 })
    await saveShift(biz.id, { workerId: w.id, day: addDays(weekStart(hoy), -7), in: '08:00', out: '18:00', breakMin: 60 })
    window.__lunes = addDays(weekStart(hoy), -7)
  })

  // 1. Mover una cita: dos de Lupita, pregunta cuál; antes y después; se deshace.
  await ask('pasa la cita de Lupita a las 4', [usa('proponer_cambiar_cita', { cita: 'Lupita', hora: '16:00' })], '¿Cuál de las dos?')
  rec(`${t} dos citas: pregunta cuál y nada cambia`, await tarjeta.getByRole('button', { name: /Cocina/ }).isVisible() && await tarjeta.getByRole('button', { name: /Clóset/ }).isVisible() && !(await filas('appointment')).some((x) => x.time === '16:00'))
  await shot('1-cual')
  await tarjeta.getByRole('button', { name: /Cocina/ }).click(); await tarjeta.getByText(/Hora: de 12:00.* a 4:00/).waitFor()
  await shot('2-cita')
  await boton('Confirmar').click(); await listo()
  rec(`${t} cambia solo la que se escogió`, (await filas('appointment')).find((x) => x.title === 'Cocina').time === '16:00' && (await filas('appointment')).find((x) => x.title === 'Clóset').time === '10:00')
  await ask('deshaz eso', [usa('deshacer_ultimo')], 'Toca el botón.')
  await boton('Sí, deshacer').click(); await p.getByText('Se deshizo:').waitFor()
  rec(`${t} deshacer la regresa a su hora`, (await filas('appointment')).find((x) => x.title === 'Cocina').time === '12:00')

  // 2. Corregir una venta; la que tiene factura lleva a su pantalla.
  await ask('la repisa de Lupita fueron 850 y el buró mil', [usa('proponer_corregir_venta', { venta: 'repisa', monto: 850 }), usa('proponer_corregir_venta', { venta: 'buró', monto: 1000 })], 'La del buró tiene factura.')
  rec(`${t} dice antes y después, y por qué la otra no`, await tarjeta.getByText('Total: de $900.00 a $850.00').isVisible() && await tarjeta.getByText(/factura/i).first().isVisible() && await tarjeta.getByRole('link', { name: 'Ver la venta' }).isVisible())
  await shot('3-corregir-venta')
  await tarjeta.getByRole('button', { name: /^Confirmar este/ }).click(); await p.locator('.lote-hecho').waitFor()
  rec(`${t} corrige la venta`, (await filas('txn')).some((x) => x.concept === 'Repisa' && x.amountCents === 85_000) && (await filas('txn')).some((x) => x.concept === 'Buró' && x.amountCents === 120_000))

  // 3. Si cambió después de ver la tarjeta, no se borra.
  await boton('Nueva conversación').click()
  await ask('borra la repisa de Lupita', [usa('proponer_borrar', { que: 'venta', cual: 'repisa' })], 'Revísala antes de borrarla.')
  await shot('4-borrar')
  await p.evaluate(async () => { const { db } = await import('/src/data/db.ts'), v = (await db.txn.toArray()).find((x) => x.concept === 'Repisa'); await db.txn.update(v.id, { updatedAt: new Date(Date.now() + 5).toISOString() }) })
  await boton('Sí, borrar').click(); await tarjeta.getByText(/Cambió desde que lo viste/).waitFor()
  rec(`${t} si cambió, no la borra`, (await filas('txn')).some((x) => x.concept === 'Repisa'))
  await boton('Sí, borrar').click(); await listo()
  rec(`${t} al volver a confirmar, sí`, !(await filas('txn')).some((x) => x.concept === 'Repisa'))
  await ask('no, recupera la repisa', [usa('proponer_recuperar', { cual: 'repisa' })], 'Lista para recuperar.')
  await shot('5-recuperar')
  await boton('Sí, recuperar').click(); await p.waitForTimeout(500)
  rec(`${t} la recupera de la Papelera`, (await filas('txn')).filter((x) => x.concept === 'Repisa' && x.amountCents === 85_000).length === 1)

  // 4. Horas y pago de la semana.
  await boton('Nueva conversación').click(); await boton('Sin voz').click()
  await ask('ya llegó Chuy', [usa('proponer_asistencia', { trabajador: 'Chuy', que: 'entrada' })], 'Confírmalo.')
  await p.getByText('Di sí para guardar').waitFor({ timeout: 25_000 }); await di('sí'); await listo()
  rec(`${t} la entrada de hoy se guarda con «sí»`, (await docs('shift')).filter((x) => !x.out).length === 1)
  let van = await mics()
  const lunes = await p.evaluate(() => window.__lunes)
  await ask('prepárame la raya de Chuy de la semana pasada', [usa('proponer_pago_semana', { trabajador: 'Chuy', semana: lunes, metodo: 'efectivo' })], 'Lista para que la confirmes.')
  rec(`${t} el pago dice horas y monto, y no abre el micrófono`, await tarjeta.getByText(/Chuy Pérez.*\$540\.00 \(efectivo\)/).isVisible() && (await suelta()) === van)
  await shot('6-raya')
  await tarjeta.getByRole('button', { name: /Sí, pagar \$540\.00/ }).click(); await p.waitForTimeout(600)
  rec(`${t} queda un gasto y el turno pagado`, (await filas('txn')).filter((x) => x.type === 'expense' && x.amountCents === 54_000).length === 1 && (await docs('shift')).filter((x) => x.paidAt).length === 1)

  // 5. Borrar nunca con la voz, y la falta explica que no se guarda.
  await boton('Nueva conversación').click(); van = await mics()
  await ask('borra la cita del clóset', [usa('proponer_borrar', { que: 'cita', cual: 'clóset' })], 'Revísala.')
  rec(`${t} borrar no abre el micrófono`, (await suelta()) === van && (await filas('appointment')).length === 2)
  await boton('Quitar').click(); await p.waitForTimeout(300)
  const dia = await p.evaluate(async () => (await import('/src/data/dates.ts')).addDays(window.__lunes, 1))
  await ask('Chuy no vino ese martes', [usa('proponer_asistencia', { trabajador: 'Chuy', que: 'falta', dia })], 'No se le paga ese día.')
  rec(`${t} la falta dice que no hay nada que anotar`, await tarjeta.getByText(/no se le paga/).isVisible() && await tarjeta.getByRole('link', { name: 'Ir a Horas del equipo' }).isVisible())
  await shot('7-falta')
  await tarjeta.getByRole('link', { name: 'Ir a Horas del equipo' }).click(); await p.getByText('Chuy Pérez').first().waitFor()
  rec(`${t} el botón lleva a Horas del equipo`, (await p.evaluate(() => location.pathname)) === '/horas')
  await go('/asistente')
  rec(`${t}: sin errores en la consola`, !errs.length, errs.slice(0, 2).join(' | '))
  await context.close()
}
const solo = process.env.SOLO
if (!solo || solo === 'registros') for (const [tema, w, h] of [['claro', 360, 780], ['oscuro', 360, 780]]) await conRegistros(tema, w, h).catch((e) => rec(`registros ${tema}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
if (solo === 'registros') { await browser.close(); console.log(bad ? `${bad} fallas` : 'Todo bien'); process.exit(bad ? 1 : 0) }
if (!solo || solo === 'notas') for (const [tema, w, h] of [['claro', 360, 780], ['oscuro', 360, 780]]) await conNotas(tema, w, h).catch((e) => rec(`notas ${tema}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
if (solo === 'notas') { await browser.close(); console.log(bad ? `${bad} fallas` : 'Todo bien'); process.exit(bad ? 1 : 0) }
if (!solo || solo === 'si') for (const [tema, w, h] of [['claro', 360, 640], ['oscuro', 390, 844]]) await conSi(tema, w, h).catch((e) => rec(`sí ${tema}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
if (solo === 'si') { await browser.close(); console.log(bad ? `${bad} fallas` : 'Todo bien'); process.exit(bad ? 1 : 0) }
if (!solo || solo === 'cambio') for (const [tema, w, h] of [['claro', 390, 844], ['oscuro', 360, 640]]) await cambioDeServidor(tema, w, h).catch((e) => rec(`cambio ${tema}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
if (solo === 'cambio') { await browser.close(); console.log(bad ? `${bad} fallas` : 'Todo bien'); process.exit(bad ? 1 : 0) }
if (!solo || solo === 'v2') for (const tema of ['claro', 'oscuro']) await platicas(tema).catch((e) => rec(`v2 ${tema}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
if (solo === 'v2') { await browser.close(); console.log(bad ? `${bad} fallas` : 'Todo bien'); process.exit(bad ? 1 : 0) }
for (const [w, h] of [[360, 640], [390, 844]]) await avisos(w, h).catch((e) => rec(`${w}x${h}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
for (const tema of ['claro', 'oscuro']) await recorrido(tema).catch((e) => rec(tema, false, String(e.message).split('\n').slice(0, 4).join(' ')))
await browser.close()
console.log(bad ? `${bad} fallas` : 'Todo bien')
process.exit(bad ? 1 : 0)
