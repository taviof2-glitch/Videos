// Recorrido del asistente en Chromium real, 360x780, claro y oscuro: 8 preguntas seguidas, escoger entre varios, voz, y cita al calendario.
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
const cita = (x) => ({ text: 'Revisa y confirma:', action: { type: 'cita', tipo: 'medir', fecha: '2027-02-05', hora: '10:00', cliente: '', cliente_id: '', titulo: '', direccion: '', nota: '', ...x } })

async function recorrido(tema) {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', acceptDownloads: true, timezoneId: 'America/Mexico_City' })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const reqs = [], errs = [], muebles = []
  let ans = { text: 'ok' }
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await p.addInitScript((t) => {
    if (t === 'oscuro') localStorage.setItem('houselite-theme', 'dark')
    class Dictado { start() { window.__dictado = this; setTimeout(() => this.onstart?.(), 0) } stop() { setTimeout(() => this.onend?.(), 0) } abort() {} }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
    window.__voz = []
    speechSynthesis.speak = (u) => { window.__voz.push(u.text) }
    speechSynthesis.cancel = () => { window.__voz.push('|calla|') }
  }, tema)
  await p.route(/\/src\/sync\/assistant\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/\/api\/assistant$/, async (r) => { reqs.push(r.request().postDataJSON()); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) }) })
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
  await p.route(/\/src\/sync\/assistant\.ts/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, body: (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"') })
  })
  await p.route(/\/api\/assistant$/, async (r) => { reqs.push(r.request().postDataJSON()); await r.fulfill({ status: falla ? 500 : 200, contentType: 'application/json', body: JSON.stringify(falla ? { message: 'El asistente no pudo contestar.' } : ans) }) })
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
for (const [w, h] of [[360, 640], [390, 844]]) await avisos(w, h).catch((e) => rec(`${w}x${h}`, false, String(e.message).split('\n').slice(0, 4).join(' ')))
for (const tema of ['claro', 'oscuro']) await recorrido(tema).catch((e) => rec(tema, false, String(e.message).split('\n').slice(0, 4).join(' ')))
await browser.close()
console.log(bad ? `${bad} fallas` : 'Todo bien')
process.exit(bad ? 1 : 0)
