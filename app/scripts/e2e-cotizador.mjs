// Recorrido en Chromium real de «cotiza un buró de 50»: del asistente, la foto y la Biblioteca al Cotizador, en 360x780.
// Uso: node scripts/e2e-cotizador.mjs [carpeta-de-capturas]   (APP_URL=http://localhost:4178 usa un servidor de desarrollo ya abierto)
// La inteligencia artificial y la sesión se simulan aquí: no usa llaves ni internet. Necesita el servidor de desarrollo (no la app compilada).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const shots = process.argv[2]
const PORT = 4191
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

const dato = (campo, valor, unidad = 'sin_unidad') => ({ campo, valor, unidad, dicho: String(valor) })
const mueble = (clave, ...datos) => ({ clave, cantidad: 1, datos, color: '', material: '', detalles: [] })
const ficha = (x) => ({ text: 'Listo, lo armé.', action: { type: 'cotizar_mueble', accion: 'nuevo', muebles: [], cambios: [], falta: [], cliente: {}, ...x } })
const cambia = (campo, valor) => ficha({ accion: 'cambiar', cambios: [{ mueble: 0, campo, op: 'poner', valor, unidad: 'sin_unidad' }] })
const foto = (key, values = {}, client) => ({ key, values, explanation: 'Se ve en la foto.', assumptions: [], confidence: 'alta', ...(client && { client }) })

async function session(mas = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', ...mas })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  const S = { ans: undefined, furn: undefined, reqs: [], wait: 0, errs: [] }
  p.on('pageerror', (e) => S.errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !/status of 503/.test(m.text()) && S.errs.push(`${m.text()} ${m.location().url}`))
  await p.addInitScript(() => {
    class Dictado { start() { window.__dictado = this; setTimeout(() => this.onstart?.(), 0) } stop() { setTimeout(() => this.onend?.(), 0) } abort() { this.stop() } }
    window.SpeechRecognition = window.webkitSpeechRecognition = Dictado
  })
  await p.route(/\/src\/sync\/(assistant(V2)?|bot)\.ts/, async (r) => {
    const res = await r.fetch()
    const body = (await res.text()).replace(/await sessionToken\(\)\.catch\(\(\) => (undefined|void 0)\)/g, '"prueba"')
    await r.fulfill({ response: res, body })
  })
  await p.route(/\/api\/(assistant|furniture)$/, async (r) => {
    // Este recorrido va por el ciclo de antes (el nuevo se recorre en e2e-asistente): el servidor contesta como si estuviera apagado.
    if (r.request().postDataJSON()?.v === 2) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"usa_v1"}' })
    S.reqs.push(r.request().postDataJSON())
    if (S.wait) await new Promise((x) => setTimeout(x, S.wait))
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/furniture/.test(r.request().url()) ? S.furn : S.ans) })
  })
  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByText('Tu negocio hoy').waitFor()
  const h = {
    p, S,
    path: () => p.evaluate(() => location.pathname),
    go: async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(900) },
    ask: async (q, ans, wait = 1500) => { await h.go('/asistente'); S.ans = ans; await p.getByLabel('Tu pregunta').fill(q); await p.getByRole('button', { name: 'Enviar' }).click(); await p.waitForTimeout(wait) },
    // Ya no hay pestañas: «Cotizar» es la pantalla única (la caja a la vista); en costos, aprendido o guardadas sale su título.
    tab: async () => ((await p.getByLabel('Escribe, dicta o manda foto').filter({ visible: true }).count()) ? 'Cotizar' : p.locator('h1').filter({ visible: true }).first().innerText()),
    price: async () => (await p.locator('.quoter-big').filter({ visible: true }).first().innerText()).replace(/\s+/g, ' '),
    what: () => p.locator('.pick-open-txt strong').filter({ visible: true }).first().innerText(),
    client: () => p.locator('input[list=quoter-customers]').first().inputValue(),
    tira: async () => { const t = p.getByRole('status', { name: 'Lo que llegó al Cotizador' }); return (await t.count()) ? (await t.innerText()).replace(/\s+/g, ' ') : '' },
    form: () => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('houselite-cotizador-') && !/buzon|apartado/.test(x)); return k && JSON.parse(localStorage.getItem(k)).form }),
    buzon: () => p.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith('houselite-cotizador-buzon')).length),
    shot: async (n) => { const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); rec(`${n}: nada se sale de lado`, w[0] <= w[1], w.join('/')); if (shots) await p.screenshot({ path: `${shots}/${n}.png` }) },
    // Guardar espera el mejor acomodo de cortes: se espera a que la cotización quede escrita, no un tiempo fijo.
    save: async () => {
      const antes = JSON.stringify(await quotes(h))
      await p.getByRole('button', { name: /^(Guardar|Actualizar) cotización/ }).filter({ visible: true }).first().click()
      for (let i = 0; i < 100 && JSON.stringify(await quotes(h)) === antes; i++) await p.waitForTimeout(150)
      await p.getByText(/Cotización (guardada en Cotizaciones|actualizada)|Guardada en Cotizaciones/).filter({ visible: true }).first().waitFor({ timeout: 15000 })
      await p.waitForTimeout(300)
    },
    photo: async (g) => {
      await h.go('/cotizador'); S.furn = g
      const box = p.getByLabel('Escribe, dicta o manda foto').filter({ visible: true }).first()
      await box.fill('lo de la foto')
      await p.getByRole('button', { name: 'Cotizar esto' }).filter({ visible: true }).first().click()
      await p.waitForTimeout(1200)
    },
    close: async (id) => { rec(`${id}: sin errores en la consola`, !S.errs.length, S.errs.slice(0, 2).join(' | ')); await context.close() },
  }
  return h
}
const quotes = (h) => h.p.evaluate(async () => { const l = await indexedDB.databases(); const db = await new Promise((r) => { const q = indexedDB.open(l[0].name); q.onsuccess = () => r(q.result) }); return new Promise((r) => { const q = db.transaction('quote').objectStore('quote').getAll(); q.onsuccess = () => r(q.result) }) })
const solo = process.argv.slice(3)
const run = async (id, fn, mas) => { if (solo.length && !solo.includes(id)) return; const h = await session(mas); try { await fn(h) } catch (e) { rec(id, false, String(e.message).split('\n').slice(0, 3).join(' ')); if (shots) await h.p.screenshot({ path: `${shots}/error-${id}.png` }) } await h.close(id) }

await run('1-texto', async (h) => {
  await h.ask('cotiza un buró de 50 para Lupita', { ...ficha({ muebles: [mueble('buro', dato('ancho', 50))], cliente: { nombre: 'Lupita' } }), precio: 1 })
  const f = await h.form()
  rec('1 texto: sin tocar nada llega a Cotizar con medida, cliente y precio', (await h.path()) === '/cotizador' && /Cotizar/.test(await h.tab()) && f?.base?.values.ancho === 500 && (await h.client()) === 'Lupita' && /[1-9]/.test(await h.price()), `${await h.what()} · ${await h.client()} · ${await h.price()} · ${await h.tira()}`)
  rec('1 texto: el buzón quedó vacío', (await h.buzon()) === 0)
  rec('1 texto: se mandó la señal nueva', h.S.reqs[0].cotiza === 1)
  await h.shot('1-buro')
})
await run('1-voz', async (h) => {
  await h.go('/asistente'); h.S.ans = ficha({ muebles: [mueble('buro', dato('ancho', 50))] })
  await h.p.getByRole('button', { name: 'Dictar con la voz' }).click()
  await h.p.waitForTimeout(300)
  await h.p.evaluate(() => { const r = [{ transcript: 'cotiza un buró de 50' }]; r.isFinal = true; window.__dictado.onresult?.({ resultIndex: 0, results: [r] }); window.__dictado.stop() })
  await h.p.waitForTimeout(3500)
  rec('1 voz: al terminar de hablar llega solo', (await h.path()) === '/cotizador' && (await h.form())?.base?.values.ancho === 500, await h.price().catch(() => 'sin precio'))
})
await run('2', async (h) => {
  await h.ask('¿Cuánto cuesta un buró?', ficha({ accion: 'preguntar_precio', muebles: [mueble('buro')] }))
  rec('2 preguntar deja tarjeta y no cambia de pantalla', (await h.path()) === '/asistente' && (await h.p.getByText('Abrir en el Cotizador').isVisible()))
  await h.shot('2-tarjeta')
  await h.p.getByText('Abrir en el Cotizador').click(); await h.p.waitForTimeout(900)
  rec('2 la tarjeta abre el mueble', (await h.path()) === '/cotizador' && (await h.form())?.base?.key === 'buro')
  h.S.wait = 1500
  await h.ask('cotiza una cómoda', ficha({ muebles: [mueble('comoda')] }), 200)
  await h.go('/obras'); await h.p.waitForTimeout(1800)
  rec('2 si ya te fuiste no te mueve', (await h.path()) === '/obras', await h.path())
  await h.go('/asistente')
  rec('2 y la tarjeta te espera', await h.p.getByText('Abrir en el Cotizador').isVisible())
})
await run('3', async (h) => {
  for (const [n, g, re] of [['buro', foto('buro', { ancho: 450 }, { name: 'Rosa', phone: '3781112233', when: '', address: '', summary: '' }), /Buró/], ['cocina', foto('cot_cocina_inf', { largo: 300 }), /ocina/], ['servicio', foto('srv_espejo'), /spejo/]]) {
    await h.photo(g)
    rec(`3 foto de ${n}: queda en Cotizar con precio`, /Cotizar/.test(await h.tab()) && re.test(await h.p.locator('main').innerText()) && /[1-9]/.test(await h.price()), `${await h.price()} · ${await h.tira()}`)
    if (n === 'buro') rec('3 foto: trae el cliente del chat', (await h.client()) === 'Rosa')
    await h.shot(`3-foto-${n}`)
  }
  await h.ask('cotiza una cocina', ficha({ muebles: [mueble('cocina')] }))
  rec('3 cocina completa: Cotizar con precio y sus módulos a la mano', /Cotizar/.test(await h.tab()) && /[1-9]/.test(await h.price()) && (await h.p.locator('summary').filter({ hasText: /^\d+ módulos/ }).first().isVisible()), await h.price())
  await h.shot('3-cocina')
  const recta = await h.price()
  await h.p.locator('.cot-tira').getByRole('button', { name: 'En U', exact: true }).click(); await h.p.waitForTimeout(700)
  rec('3 cocina: contestar con un botón cambia el precio y quita la pregunta', (await h.price()) !== recta && !/recta, en L/.test(await h.tira()), `${recta} → ${await h.price()} · ${await h.tira()}`)
  await h.p.locator('summary').filter({ hasText: /^\d+ módulos/ }).first().click(); await h.p.waitForTimeout(400); await h.shot('3-cocina-modulos')
  await h.p.locator('input[list=quoter-customers]').first().fill('Ana')
  await h.save()
  const id = (await quotes(h)).at(-1)?.id
  await h.go('/inicio'); await h.go(`/cotizador?q=${id}`)
  rec('3 abrir una guardada: Cotizar, nunca Bases', !!id && /Cotizar/.test(await h.tab()), await h.tab())
})
for (const [clave, k, a, b] of [['cot_closet', 'clóset por medidas', 2.6, 2.8], ['buro', 'buró', 60, 80]]) await run(`4-${clave}`, async (h) => {
  const ancho = async () => { const f = await h.form(); return f?.base?.values.ancho ?? f?.med?.ancho ?? f?.med?.largo }
  await h.ask('cotiza', ficha({ muebles: [mueble(clave, ...(clave === 'buro' ? [] : [dato('ancho', 2.4)]))] }))
  const p0 = await h.price()
  await h.ask('el mismo pero más ancho', cambia('ancho', a)); const w1 = await ancho(), p1 = await h.price()
  await h.ask('ahora de más', cambia('ancho', b)); const w2 = await ancho()
  const last = h.S.reqs.at(-1)
  rec(`4 ${k}: el segundo cambio parte del primero`, w1 !== w2 && !!last.borrador && last.borrador !== h.S.reqs.at(-2).borrador && p0 !== p1, `${w1} → ${w2} · ${p0} / ${p1} / ${await h.price()} · ${await h.tira()}`)
  rec(`4 ${k}: lo que hay en pantalla va aparte del resumen`, !last.context.includes(last.borrador) && last.context === h.S.reqs[0].context)
  await h.shot(`4-${clave}`)
})
for (const caso of ['guardada sin tocar', 'guardada con cambios', 'a medias']) await run(`5-${caso}`, async (h) => {
  await h.ask('cotiza una cómoda para Ana', ficha({ muebles: [mueble('comoda', dato('ancho', 90))], cliente: { nombre: 'Ana' } }))
  if (caso !== 'a medias') {
    await h.save()
    const [q] = await quotes(h)
    await h.go(`/cotizador?q=${q.id}`)
  }
  if (caso === 'guardada con cambios') { await h.p.locator('input[list=quoter-customers]').first().fill('Ana María'); await h.p.waitForTimeout(400) }
  const antes = { q: JSON.stringify(await quotes(h)), f: JSON.stringify(await h.form()), c: await h.client(), p: await h.price() }
  await h.ask('cotiza un buró para Beto', ficha({ muebles: [mueble('buro')], cliente: { nombre: 'Beto' } }))
  rec(`5 ${caso}: llega B como cotización nueva`, (await h.client()) === 'Beto' && /Empecé una cotización nueva/.test(await h.tira()), await h.tira())
  await h.p.reload(); await h.p.waitForTimeout(2500)
  if ((await h.path()) !== '/cotizador') await h.go('/cotizador')
  rec(`5 ${caso}: al recargar B sigue ahí`, (await h.client()) === 'Beto' && (await h.form())?.base?.key === 'buro')
  rec(`5 ${caso}: la guardada de A no cambió`, JSON.stringify(await quotes(h)) === antes.q)
  if (caso === 'a medias') await h.shot('5-nueva')
  await h.p.getByRole('button', { name: 'Deshacer', exact: true }).filter({ visible: true }).first().click(); await h.p.waitForTimeout(700)
  rec(`5 ${caso}: Deshacer regresa A igual`, (await h.client()) === antes.c && JSON.stringify(await h.form()) === antes.f && (await h.price()) === antes.p, `${await h.client()} · ${await h.price()} (antes ${antes.p})`)
  rec(`5 ${caso}: y la guardada sigue igual`, JSON.stringify(await quotes(h)) === antes.q)
})
await run('6-seguir', async (h) => {
  const num = async () => Number((await h.price()).replace(/[^\d.]/g, ''))
  const boton = async (n) => { await h.p.getByRole('button', { name: n, exact: true }).filter({ visible: true }).first().click(); await h.p.waitForTimeout(700) }
  await h.ask('cotiza una cómoda para Ana', ficha({ muebles: [mueble('comoda')], cliente: { nombre: 'Ana' } }))
  const a = await num()
  await h.ask('cotiza un buró', ficha({ muebles: [mueble('buro')], cliente: { nombre: 'Beto' } }))
  const b = await num()
  await boton('Agregar a la anterior')
  const t = await h.p.locator('main').innerText()
  rec('«Agregar a la anterior» deja las dos con el cliente de antes', (await h.client()) === 'Ana' && /Cómoda/.test(t) && /Buró/.test(t), `${a} + ${b} → ${await num()} · ${await h.tira()}`)
  await h.shot('6-agregada')
  await h.ask('cotiza una zapatera para Carla', ficha({ muebles: [mueble('zapatera')], cliente: { nombre: 'Carla' } }))
  await h.p.locator('input[list=quoter-customers]').first().fill('Carla R'); await h.p.waitForTimeout(500)
  rec('al seguir trabajando, la anterior sigue apartada', /sigue apartada/.test(await h.tira()), await h.tira())
  await h.shot('6-apartada')
  await boton('Recuperarla')
  rec('Recuperarla trae la anterior y aparta la de ahora', (await h.client()) === 'Ana' && /Volver a la otra/.test(await h.tira()), await h.tira())
  await boton('Volver a la otra')
  rec('y se puede volver a la otra', (await h.client()) === 'Carla R', await h.tira())
  await h.ask('también una cómoda', ficha({ accion: 'agregar', muebles: [mueble('comoda')] }))
  rec('«también» suma a la de pantalla', (await h.client()) === 'Carla R' && /agregué/.test(await h.tira()) && /Zapatera/.test(await h.p.locator('main').innerText()), await h.tira())
})
const ANA = ficha({ muebles: [mueble('comoda')], cliente: { nombre: 'Ana' } }), BETO = ficha({ muebles: [mueble('buro')], cliente: { nombre: 'Beto' } })
for (const [caso, sigue] of [['el mismo de 60', async (h) => h.ask('el mismo pero de 60', cambia('ancho', 60))], ['también una zapatera', async (h) => h.ask('también una zapatera', ficha({ accion: 'agregar', muebles: [mueble('zapatera')] }))], ['guardar y otra para Carla', async (h) => { await h.save(); await h.ask('zapatera para Carla', ficha({ muebles: [mueble('zapatera')], cliente: { nombre: 'Carla' } })) }], ['otra para Carla sin guardar', async (h) => h.ask('zapatera para Carla', ficha({ muebles: [mueble('zapatera')], cliente: { nombre: 'Carla' } }))]]) await run(`9-${caso}`, async (h) => {
  await h.ask('cómoda para Ana', ANA); const p0 = await h.price()
  await h.ask('buró para Beto', BETO)
  await sigue(h)
  await h.p.reload(); await h.p.waitForTimeout(2000); if ((await h.path()) !== '/cotizador') await h.go('/cotizador')
  const fila = h.p.locator('div.price-drift-btns').filter({ hasText: 'de Ana sigue apartada' })
  rec(`9 ${caso}: Ana sigue apartada`, (await fila.count()) === 1, await h.tira())
  if (/sin guardar/.test(caso)) rec('9 y Beto también se puede regresar', /Deshacer/.test(await h.tira()))
  await h.shot(`9-${caso.replace(/ /g, '-')}`)
  await fila.getByRole('button', { name: 'Recuperarla' }).click(); await h.p.waitForTimeout(700)
  rec(`9 ${caso}: Ana regresa igual`, (await h.client()) === 'Ana' && (await h.price()) === p0, `${await h.client()} ${await h.price()} (${p0}) · ${await h.tira()}`)
})
await run('10-otro-cliente', async (h) => {
  await h.ask('cómoda para Ana', ANA); await h.save()
  // El acomodo de sus hojas puede acabar de mejorar solo, un momento después de guardarla: eso no es un cambio de la cotización.
  const sinHojas = (x) => JSON.stringify({ ...x, updatedAt: 0, quoter: { ...x.quoter, sheetPlan: 0 } })
  const [q] = await quotes(h), antes = sinHojas(q)
  await h.go(`/cotizador?q=${q.id}`)
  await h.ask('el mismo pero de 80 para Beto', { ...cambia('ancho', 80), action: { ...cambia('ancho', 80).action, cliente: { nombre: 'Beto' } } })
  rec('10 «el mismo de 80 para Beto» es una cotización nueva', (await h.client()) === 'Beto' && /nueva/.test(await h.tira()), await h.tira())
  await h.save()
  const l = await quotes(h)
  rec('10 la de Ana no cambió y hay dos', l.length === 2 && sinHojas(l.find((x) => x.id === q.id)) === antes, `${l.length}`)
  rec('10 al guardar, la tira ya no habla del mueble', !/Entend|nueva/.test(await h.tira()), await h.tira())
})
await run('11-abrir-guardada', async (h) => {
  await h.ask('buró para Beto', BETO); await h.save(); const [q] = await quotes(h)
  await h.ask('cómoda para Ana', ANA)
  await h.go('/cotizaciones'); await h.go(`/cotizador?q=${q.id}`); await h.p.waitForTimeout(600)
  rec('11 abrir una guardada aparta la de Ana', (await h.client()) === 'Beto' && /de Ana sigue apartada/.test(await h.tira()), `${await h.client()} · ${await h.tira()}`)
  await h.shot('11-abrir')
})
await run('12-tarjeta-vieja', async (h) => {
  await h.ask('cómoda para Ana', ANA)
  await h.ask('¿cuánto cuesta el mismo de 60?', cambia('ancho', 60))
  await h.go('/cotizador'); await h.p.getByRole('button', { name: 'Cerrar' }).filter({ visible: true }).first().click().catch(() => {})
  await h.p.locator('input[list=quoter-customers]').first().fill('Beto'); await h.save()
  const antes = JSON.stringify(await quotes(h))
  await h.go('/asistente'); await h.p.getByText('Abrir en el Cotizador').click(); await h.p.waitForTimeout(900)
  rec('12 la tarjeta vieja no se encima a la de otro cliente', (await h.client()) !== 'Beto' && /nueva/.test(await h.tira()) && JSON.stringify(await quotes(h)) === antes, await h.tira())
})
await run('13-varios', async (h) => {
  await h.ask('cómoda para Ana', ANA)
  await h.ask('también un buró', ficha({ accion: 'agregar', muebles: [mueble('buro')] }))
  const borrador = async () => { const f = await h.form(); return f.base.key }
  rec('13 en pantalla va el que se agregó', (await borrador()) === 'buro')
  await h.ask('a la cómoda ponle 1.40', ficha({ accion: 'cambiar', muebles: [mueble('comoda')], cambios: [{ mueble: 1, campo: 'ancho', op: 'poner', valor: 1.4, unidad: 'm' }] }))
  const t = await h.p.locator('main').innerText()
  rec('13 cambia la cómoda de la lista y el buró sigue', (await borrador()) === 'buro' && /Cómoda/.test(t) && /140/.test(await h.tira()), await h.tira())
  rec('13 el asistente recibe los productos con número', /\n1: /.test(h.S.reqs.at(-1).borrador), h.S.reqs.at(-1).borrador)
  await h.shot('13-varios')
})
await run('14-sin-contestar', async (h) => {
  h.S.wait = 4000
  await h.ask('cotiza una zapatera', BETO, 300)
  await h.p.reload(); await h.p.waitForTimeout(1500); if ((await h.path()) !== '/asistente') await h.go('/asistente')
  rec('14 la pregunta sin contestar vuelve al cuadro', (await h.p.getByLabel('Tu pregunta').inputValue()) === 'cotiza una zapatera' && (await h.p.getByText(/No alcancé a contestarte/).isVisible()))
  await h.shot('14-sin-contestar')
})
await run('7-biblioteca', async (h) => {
  const modulo = async (i) => { await h.go('/cotizador'); await h.p.locator('.pick-open').filter({ visible: true }).click(); await h.p.getByRole('button', { name: 'Por estilo' }).click(); await h.p.waitForTimeout(900); await h.p.locator('.lib-card').nth(i).click(); await h.p.waitForTimeout(500); await h.p.getByRole('button', { name: 'Cotizar solo este' }).click(); await h.p.waitForTimeout(900) }
  await modulo(0)
  const uno = await h.what()
  rec('Biblioteca: un módulo queda en Cotizar con precio', /Cotizar/.test(await h.tab()) && /[1-9]/.test(await h.price()), `${uno} · ${await h.price()} · ${await h.tira()}`)
  await h.p.locator('input[list=quoter-customers]').first().fill('Ana'); await h.p.waitForTimeout(400)
  await modulo(1)
  rec('Biblioteca: el segundo se suma sin quitar el primero ni el cliente', (await h.client()) === 'Ana' && /agregué/.test(await h.tira()) && (await h.p.locator('main').innerText()).includes(uno.split(' (')[0]), `${await h.what()} · ${await h.price()} · ${await h.tira()}`)
  await h.shot('7-biblioteca')
})
await run('15-fondos', async (h) => {
  for (const [n, texto, van] of [
    ['traseras de cajón y laterales en el tablero', 'Fondo\n1 pza 900x720\n4 lados de cajón 450x120\n2 traseras de cajón 400x120\n2 laterales con ranura para fondo 720x560', { 3: ['Fondo'], 15: ['Lados de cajón', 'Traseras de cajón', 'Laterales con ranura para fondo'] }],
    ['«Fondo mdf» es de 3 mm', 'Fondo mdf\n1 pza 900x720\n2 lados 720x560', { 3: ['Fondo'], 15: ['Lados'] }],
    ['«Fondos» de cada mueble', 'Fondos\ncloset 900x700 1\nburó 500x400 2\ncajones 400x350 4', { 3: ['Closet', 'Buró', 'Cajones'] }],
  ]) {
    // Cada una empieza en una lista nueva.
    await h.go('/inicio')
    await h.p.evaluate(() => { for (const [k, v] of Object.entries(localStorage)) if (/"materials":\[/.test(v)) localStorage.removeItem(k) })
    await h.go('/cortes')
    await h.p.getByLabel('Pega, dicta o escribe tus piezas').fill(texto)
    await h.p.getByRole('button', { name: /^Agregar \d+ pieza/ }).click(); await h.p.waitForTimeout(1500)
    const hay = await h.p.evaluate(() => { for (const v of Object.values(localStorage)) { try { const x = JSON.parse(v), y = x?.materials ? x : x?.p; if (y?.materials && y?.pieces) return y } catch { /* otro dato */ } } })
    const de = {}
    for (const x of hay?.pieces ?? []) (de[hay.materials.find((m) => m.id === x.materialId).esp] ??= []).push(x.name)
    rec(`15 ${n}`, JSON.stringify(de) === JSON.stringify(van), JSON.stringify(de))
    await h.shot(`15-${n.split(' ')[0].replace(/[«»]/g, '')}`)
  }
})
const nueva = async (h) => { await h.p.getByRole('button', { name: 'Más del Cotizador' }).click(); await h.p.getByRole('button', { name: 'Nueva cotización' }).click(); await h.p.waitForTimeout(400) }
const elige = async (h, busca, n = 0) => { await h.p.locator('.pick-open').filter({ visible: true }).click(); await h.p.locator('.pick-sheet input').first().fill(busca); await h.p.waitForTimeout(250); await h.p.locator('.pick-card').nth(n).click(); await h.p.waitForTimeout(600) }
await run('16-una-pantalla', async (h) => {
  const { p } = h
  await h.go('/cotizador')
  await p.getByRole('group', { name: 'Para empezar rápido' }).getByRole('button', { name: /Buró/ }).click(); await p.waitForTimeout(700)
  rec('16 un solo precio grande', (await p.locator('.quoter-big').count()) === 1)
  rec('16 piezas, km y flete a la vista', (await p.locator('.cot-piezas li').count()) === 4 && (await p.getByLabel('Distancia a la obra (km, ida)').isVisible()) && /flete/.test(await p.locator('.cot-precio').innerText()))
  const alto = await p.evaluate(() => document.documentElement.scrollHeight); rec('16 buró: menos de 1,900 px (sin el aviso de costos de ejemplo)', alto - ((await p.locator('.cot .notice, .cot .note-box').first().boundingBox())?.height ?? 0) < 1900, `${alto}`)
  const chicos = await p.evaluate(() => [...document.querySelectorAll('.cot button, .cot select, .cot summary, .cot input:not([type=checkbox]):not([type=file])')].filter((x) => x.offsetParent && !x.closest('p')).filter((x) => { const r = x.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5 }).map((x) => x.outerHTML.slice(0, 80)))
  rec('16 todo lo que se toca mide 44 o más', !chicos.length, chicos.join(' | '))
  const fondo = p.locator('#cot-fondo'), v = []
  for (const t of ['600', '60', '0.60']) { await fondo.fill(t); await fondo.press('Tab'); await p.waitForTimeout(250); v.push(`${(await h.form()).base.values.fondo} ${await h.price()}`) }
  rec('16 «600», «60» y «0.60» son la misma medida', new Set(v).size === 1 && v[0].startsWith('600 '), v.join(' · '))
  await fondo.fill('40'); await p.waitForTimeout(300)
  const precio = await h.price(); await h.save()
  const [q] = await quotes(h); rec('16 lo guardado es lo de la barra', q.totalCents === Math.round(Number(precio.replace(/[^\d.]/g, '')) * 100), `${precio} / ${q.totalCents}`)
  await h.shot('16-buro')
})
await run('17-no-cabe', async (h) => {
  const { p } = h
  // Un clóset o ropero de más de 2.44 ya sale con su fijo: no avisa. Los demás sí.
  await h.go('/cotizador'); await elige(h, 'ropero'); await p.locator('#cot-alto').fill('260'); await p.locator('#cot-alto').press('Tab'); await p.waitForTimeout(900)
  rec('17 el ropero de 2.60 ya no dice que no cabe', (await p.locator('.aviso-hoja').count()) === 0 && /fijo/i.test(await p.locator('main').innerText()))
  await h.go('/cotizador'); await elige(h, 'librero')
  const alto = p.locator('#cot-alto'); await alto.fill('260'); await alto.press('Tab'); await p.waitForTimeout(900)
  const caja = await alto.boundingBox(), aviso = await p.locator('.aviso-hoja').boundingBox()
  rec('17 el aviso queda junto al alto', !!aviso && aviso.y - (caja.y + caja.height) < 80 && aviso.y > caja.y, `${aviso?.y - caja.y - caja.height}`)
  await h.shot('17-aviso')
  const antes = await h.price()
  await p.getByRole('button', { name: 'Partir en 2' }).click(); await p.waitForTimeout(900)
  rec('17 «Partir en 2»: ya cabe todo y cuesta lo mismo', (await p.locator('.aviso-hoja').count()) === 0 && (await h.price()) === antes, `${antes} → ${await h.price()}`)
  await h.shot('17-partido')
})
await run('17-cuerpos', async (h) => {
  const { p } = h, pon = (d) => h.ask('cotiza un librero', ficha({ muebles: [mueble('librero', ...d)] })), boton = async (name) => { await p.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click(); await p.waitForTimeout(700) }
  const dice = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ')
  await pon([dato('alto', 220), dato('puertas', 2)]); const normal = await h.price()
  await pon([dato('alto', 260), dato('puertas', 2)]); const entero = await h.price()
  await boton('Partir en 2')
  await boton('Quitar Librero / estante: cuerpo de arriba')
  rec('17 quitar el de arriba: el de abajo se cobra normal y se avisa', (await h.price()) === normal && /se cobra como mueble normal/.test(await dice()), `${entero} → ${await h.price()}, normal ${normal}`)
  await boton('Deshacer')
  rec('17 «Deshacer» regresa los dos cuerpos', (await h.price()) === entero && (await h.form())?.partido?.cuerpo === 'abajo', await h.price())
  await boton('Quitar Librero / estante')
  const caja = await h.price()
  rec('17 quitar el de pantalla: el de arriba se cobra normal y se avisa', caja !== entero && /se cobra como mueble normal/.test(await dice()), caja)
  if (shots) await h.shot('17-cuerpo-solo')
  await boton('Deshacer')
  rec('17 «Deshacer» regresa el de pantalla', (await h.price()) === entero, await h.price())
  await boton('Editar Librero / estante: cuerpo de arriba')
  const f = await h.form(), d = await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-cotizador-') && !/buzon|apartado/.test(x)))))
  rec('17 editar el de arriba: mismo total y sin «Mi precio»', (await h.price()) === entero && f?.partido?.cuerpo === 'arriba' && !d.mine, await h.price())
  await h.save(); const q = (await quotes(h)).at(-1)
  await h.go('/inicio'); await h.go(`/cotizador?q=${q.id}`)
  rec('17 se guarda sin «Mi precio» y abre igual', !q.quoter.mine && (await h.price()) === entero, await h.price())
  await boton('Duplicar Librero / estante')
  rec('17 duplicar un cuerpo suma un mueble normal y se avisa', /otro .+\. Va sin su otro cuerpo/.test(await dice()) && (await h.price()) !== entero, await h.price())
  await pon([dato('alto', 260), dato('puertas', 2)]);
  await boton('Partir en 2')
  await p.getByText('Cambiar el estilo de todos').click(); await boton('Shaker')
  rec('17 el estilo de todos no habla de un precio que nadie puso', /Cambié el estilo/.test(await dice()) && !/precio puesto por ti/.test(await dice()), await h.price())
  await boton('Deshacer')
  rec('17 y se deshace', (await h.price()) === entero, await h.price())
  // Tal como viene del buscador, con sus 2 puertas.
  await elige(h, 'ropero'); const w = p.locator('#cot-ancho'); await w.fill('260'); await w.press('Tab'); await p.waitForTimeout(900); const ancho = await h.price()
  rec('17 el ropero de 260 de ancho ya no dice que no cabe', (await p.locator('.aviso-hoja').count()) === 0, ancho)
})
await run('18-mismo-calculo', async (h) => {
  const { p } = h, que = async () => { const f = await h.form(); return `${f.base?.key ?? f.type}` }
  const r = {}
  await h.ask('cotiza un librero', ficha({ muebles: [mueble('librero', dato('ancho', 80))] })); r.asistente = await que(); await nueva(h)
  await h.photo(foto('librero', { ancho: 800 })); r.foto = await que(); await nueva(h)
  await elige(h, 'librero'); r.buscador = await que()
  rec('18 asistente, foto y buscador ponen el mismo cálculo', new Set(Object.values(r)).size === 1, JSON.stringify(r))
})
await run('19-caja', async (h) => {
  const { p } = h
  await h.go('/cotizador'); h.S.furn = foto('buro', { ancho: 500 })
  await p.getByRole('button', { name: 'Dictar', exact: true }).click(); await p.waitForTimeout(300)
  await p.evaluate(() => { const r = [{ transcript: 'buró de cincuenta' }]; r.isFinal = true; window.__dictado.onresult?.({ resultIndex: 0, results: [r] }); window.__dictado.stop() })
  // Si el navegador corta antes, se aguantan 2.5 s de silencio por si sigue hablando.
  await p.waitForTimeout(4000)
  rec('19 dictar en la caja se manda solo', (await h.form())?.base?.values.ancho === 500 && h.S.reqs.length === 1 && /buró de cincuenta/.test(JSON.stringify(h.S.reqs[0])), await h.tira())
  await p.locator('.cot-entendi').click(); await p.waitForTimeout(200)
  rec('19 tocar «Entendí» deja corregirlo en la caja', (await p.getByLabel('Escribe, dicta o manda foto').inputValue()) === 'buró de cincuenta' && (await p.evaluate(() => document.activeElement?.tagName)) === 'TEXTAREA')
  await p.getByLabel('Escribe, dicta o manda foto').fill(''); await nueva(h)
  // Foto, mandar y guardar: con el toque de la cámara son cuatro.
  await p.locator('.cot-pide input[type=file]').setInputFiles({ name: 'buro.png', mimeType: 'image/png', buffer: Buffer.from(await p.screenshot()) }); await p.waitForTimeout(600)
  await h.shot('19-foto')
  await p.getByRole('button', { name: 'Cotizar esto' }).click(); await p.waitForTimeout(1300); await h.save()
  rec('19 foto: de la cámara a guardada en 4 toques', (await quotes(h)).length === 1, await h.price())
  // Lo movido en las hojas se queda al cerrar y no vuelve a acomodar solo.
  const plan = () => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('houselite-cotizador-') && !/buzon|apartado/.test(x)); return JSON.stringify(JSON.parse(localStorage.getItem(k)).plan?.tablero ?? null) })
  await p.getByRole('button', { name: 'Ver hojas' }).click(); await p.waitForTimeout(900)
  await p.getByRole('button', { name: 'Menos hojas' }).click().catch(() => {}); await p.waitForTimeout(1200); await h.shot('19-hojas')
  await p.getByRole('button', { name: /^Cerrar/ }).filter({ visible: true }).last().click(); await p.waitForTimeout(700)
  const a = await plan(); await p.reload(); await p.waitForTimeout(1500); if ((await h.path()) !== '/cotizador') await h.go('/cotizador')
  rec('19 en una guardada, el acomodo movido se queda al cerrar las hojas y al recargar', a !== 'null' && (await plan()) === a, a === 'null' ? 'no se guardó' : (await plan()).slice(0, 60))
})
// Los demás caminos directos: siempre a Cotizar, con precio, y lo guardado igual a la pantalla.
const cents = (t) => Math.round(Number(t.replace(/[^\d.]/g, '')) * 100)
const guardada = async (h, n) => { const precio = await h.price(); await h.save(); const q = (await quotes(h)).at(-1); rec(`${n}: lo guardado es lo de la pantalla`, q.totalCents === cents(precio), `${precio} / ${q.totalCents}`); await h.go('/inicio'); await h.go(`/cotizador?q=${q.id}`); rec(`${n}: abrir la guardada enseña el mismo precio`, (await h.path()) === '/cotizador' && (await h.price()) === precio, await h.price()); return q }
// Los mensajes al cliente dicen centímetros o metros, nunca milímetros.
const mensaje = async (h, n, q) => { await h.go(`/cotizaciones/${q.id}`); const t = await h.p.locator('main').innerText(); rec(`${n}: el cliente no lee milímetros`, !/\d{3,4}(?: ?[×x] ?\d+)* ?mm/.test(t), (t.match(/.{0,30}\d{3,4} ?mm.{0,10}/) ?? [''])[0]) }
await run('20-disenador', async (h) => {
  await h.go('/disenar'); await h.p.getByRole('button', { name: 'Pasar al Cotizador' }).click(); await h.p.waitForTimeout(900)
  rec('20 diseñador: llega a Cotizar con precio', (await h.path()) === '/cotizador' && (await h.form())?.base?.key === 'disenador' && /[1-9]/.test(await h.price()), `${await h.price()} · ${await h.tira()}`)
  await h.shot('20-disenador'); await mensaje(h, '20 diseñador', await guardada(h, '20 diseñador'))
})
await run('20-cocina-L', async (h) => {
  await h.ask('cotiza una cocina en L de 3 por 1.80', ficha({ muebles: [mueble('cocina', dato('paredA', 3, 'm'), dato('paredB', 1.8, 'm'))] }))
  const k = (await h.form())?.base?.kitchen
  rec('20 cocina en L: las dos paredes y su precio', k?.forma === 'L' && k.paredes.A === 3000 && k.paredes.B === 1800 && /[1-9]/.test(await h.price()), `${await h.price()} · ${await h.tira()}`)
  rec('20 cocina en L: dice qué incluye', /incluye cubierta/i.test(await h.p.locator('main').innerText()))
  await h.shot('20-cocina-L'); await mensaje(h, '20 cocina en L', await guardada(h, '20 cocina en L'))
})
await run('20-varios', async (h) => {
  await h.ask('cotiza un buró de 50, una cómoda, un librero de 80 y un espejo', ficha({ muebles: [mueble('buro', dato('ancho', 50)), mueble('comoda'), mueble('librero', dato('ancho', 80)), mueble('srv_espejo')], cliente: { nombre: 'Lupita' } }))
  const t = await h.p.locator('main').innerText()
  rec('20 tres muebles y un servicio llegan juntos', (await h.path()) === '/cotizador' && [/Buró/, /Cómoda/, /Librero/, /spejo/].every((x) => x.test(t)) && /[1-9]/.test(await h.price()), `${await h.price()} · ${await h.tira()}`)
  await h.shot('20-varios'); const q = await guardada(h, '20 varios'); await mensaje(h, '20 varios', q)
  // El precio de la guardada no se mueve por volver a abrirla y actualizarla.
  await h.go(`/cotizador?q=${q.id}`); await h.p.locator('input[list=quoter-customers]').first().fill('Lupita R'); await h.save()
  rec('20 actualizar solo el cliente no cambia el precio', (await quotes(h)).find((x) => x.id === q.id).totalCents === q.totalCents)
})
await run('20-buscador', async (h) => {
  await h.go('/buscar'); await h.p.locator('main input').first().fill('buró'); await h.p.waitForTimeout(600)
  await h.p.locator('main a.plain').filter({ hasText: /Buró/ }).first().click(); await h.p.waitForTimeout(900)
  rec('20 buscador: el mueble llega cotizado', (await h.path()) === '/cotizador' && (await h.form())?.base?.key === 'buro' && /[1-9]/.test(await h.price()), `${await h.path()} · ${await h.price().catch(() => 'sin precio')}`)
})
await run('20-cocina3d', async (h) => {
  await h.go('/cocina-3d', 2500); await h.p.getByRole('button', { name: 'Pasar al Cotizador' }).click(); await h.p.waitForTimeout(1200)
  rec('20 cocina 3D: llega a Cotizar con precio', (await h.path()) === '/cotizador' && !!(await h.form())?.base?.kitchen && /[1-9]/.test(await h.price()), `${await h.price()} · ${await h.tira()}`)
  await guardada(h, '20 cocina 3D')
})
await run('20-producto', async (h) => {
  await h.go('/inventario/nuevo'); await h.p.getByLabel('Nombre', { exact: false }).first().fill('Banca'); await h.p.getByLabel('Cantidad disponible').fill('5'); await h.p.getByLabel('Precio de venta').fill('700')
  await h.p.getByRole('button', { name: /Guardar|Crear|Agregar/ }).last().click(); await h.p.waitForTimeout(600)
  await h.ask('cotiza dos bancas del inventario', ficha({ muebles: [{ ...mueble('Banca'), cantidad: 2 }] }))
  rec('20 producto del inventario: entra con su precio de venta', (await h.path()) === '/cotizador' && /Banca/.test(await h.p.locator('main').innerText()) && cents(await h.price()) === 140000, await h.price())
  await guardada(h, '20 producto')
})
await run('20-compartir', async (h) => {
  h.S.furn = foto('buro', { ancho: 500 }, { name: 'Rosa', phone: '', when: '', address: '', summary: '' })
  await h.go(`/compartir?text=${encodeURIComponent('Rosa: quiero un buró de 50')}`); await h.p.getByRole('button', { name: 'Cotizar este chat' }).click()
  for (let i = 0; i < 40 && (await h.path()) !== '/cotizador'; i++) await h.p.waitForTimeout(200)
  await h.p.waitForTimeout(700)
  rec('20 chat compartido: llega cotizado y con su cliente', (await h.path()) === '/cotizador' && (await h.form())?.base?.key === 'buro' && (await h.client()) === 'Rosa', `${await h.path()} · ${await h.price().catch(() => 'sin precio')}`)
})
await run('20-pedido', async (h) => {
  const id = await h.p.evaluate(async () => {
    const l = await indexedDB.databases(), db = await new Promise((r) => { const q = indexedDB.open(l[0].name); q.onsuccess = () => r(q.result) })
    const todo = (s) => new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result) }), [b] = await todo('business'), at = new Date().toISOString(), id = crypto.randomUUID()
    const tx = db.transaction(['order', 'orderItem'], 'readwrite'), base = { businessId: b.id, createdAt: at, updatedAt: at }
    tx.objectStore('order').put({ ...base, id, number: 1, status: 'pending', source: 'web', customerName: 'Rosa · 3781112233', notes: 'Desde el cotizador en línea.', totalCents: 1500000 })
    tx.objectStore('orderItem').put({ ...base, id: crypto.randomUUID(), orderId: id, position: 0, name: 'Closet de 2.4 m (estimado $15,000–$18,000)', quantity: 1, unitPriceCents: 1500000 })
    await new Promise((r) => { tx.oncomplete = r }); return id
  })
  await h.go(`/pedidos/${id}`); await h.shot('20-pedido-detalle'); await h.p.getByRole('button', { name: /otiza/ }).first().click(); await h.p.waitForTimeout(1200)
  rec('20 pedido en línea: llega con su cliente, sus metros y su precio', (await h.path()) === '/cotizador' && (await h.client()) === 'Rosa' && /[1-9]/.test(await h.price()), `${await h.client()} · ${await h.price()} · ${await h.tira()}`)
  await h.shot('20-pedido')
})
await run('20-borrador-viejo', async (h) => {
  await h.ask('cotiza un buró de 50 para Lupita', ficha({ muebles: [mueble('buro', dato('ancho', 50))], cliente: { nombre: 'Lupita' } }))
  const f = await h.form()
  for (const tab of ['bases', 'biblioteca', 'servicios', 'despiece']) {
    await h.go('/inicio')
    // Como lo dejaba la app de antes: en una pestaña que ya no existe, sin candado y sin lo que se agregó después.
    await h.p.evaluate((t) => { const k = Object.keys(localStorage).find((x) => x.startsWith('houselite-cotizador-') && !/buzon|apartado/.test(x)), d = JSON.parse(localStorage.getItem(k)); for (const x of ['tv', 'plan', 'tira', 'puestas', 'en3D']) delete d[x]; localStorage.setItem(k, JSON.stringify({ ...d, tab: t })) }, tab)
    await h.p.reload(); await h.p.waitForTimeout(1200); await h.go('/cotizador')
    // Con la máquina ocupada la pantalla tarda en cargar: se espera a que esté, no un tiempo fijo.
    for (const x of [h.p.getByLabel('Escribe, dicta o manda foto'), h.p.locator('.quoter-big')]) await x.filter({ visible: true }).first().waitFor({ timeout: 15000 })
    const d = await h.form()
    rec(`20 borrador de antes en «${tab}»: abre Cotizar con su mueble, su cliente y precio`, /Cotizar/.test(await h.tab()) && d?.base?.key === 'buro' && d.base.values.ancho === f.base.values.ancho && (await h.client()) === 'Lupita' && /[1-9]/.test(await h.price()), `${await h.tab()} · ${await h.price()}`)
  }
})
await run('20-obra', async (h) => {
  await h.ask('cotiza una cómoda y un librero para Ana', ficha({ muebles: [mueble('comoda'), mueble('librero')], cliente: { nombre: 'Ana' } })); const cot = await h.p.locator('.cot-hojas').innerText(), enPantalla = Number(cot.match(/(\d+) hojas?/)?.[1]) + Number(cot.match(/(\d+) de fondo/)?.[1] ?? 0); await h.save()
  const q = (await quotes(h)).at(-1); await h.go(`/cotizaciones/${q.id}`)
  await h.p.locator('summary').filter({ hasText: /^Más opciones$/ }).click(); await h.p.getByRole('button', { name: /^Pasar a obra/ }).first().click(); await h.p.waitForTimeout(1200)
  // Una pieza cortada: esa hoja ya se empezó.
  await h.go(`/taller/${q.id}?p=1`); await h.p.waitForTimeout(700)
  const sella = async () => JSON.stringify((await quotes(h)).find((x) => x.id === q.id).job.sheetPlan.tablero.plan.sheets.map((s) => s.placed.map((x) => [x.x, x.y, x.w, x.h].map(Math.round))))
  const antes = await sella()
  await h.p.getByRole('button', { name: /Pasar al despiece/ }).click(); await h.p.waitForTimeout(1800)
  const m = await h.p.locator('.hoja-ya').first().textContent()
  rec('20 obra → Lista de cortes: la hoja empezada sale con candado', /Empezada/.test(m) && (await h.p.locator('.hoja-ya').count()) === 1, `${await h.p.locator('.hoja-ya').count()}`)
  rec('20 obra: mismas hojas en el Cotizador y en la Lista de cortes', enPantalla > 0 && (await h.p.locator('.cortes-suma').innerText()).startsWith(`${enPantalla} hojas`), `${enPantalla} · ${(await h.p.locator('.cortes-suma').innerText()).replace(/\s+/g, ' ')}`)
  await h.shot('20-cortes')
  await h.p.locator('.hoja-tarjeta').filter({ hasText: 'Empezada' }).first().click(); await h.p.waitForTimeout(600); await h.shot('20-cortes-hoja')
  rec('20 obra: la empezada no se mueve y se puede terminar', (await h.p.getByRole('button', { name: 'Ya la corté' }).count()) === 1 && (await h.p.locator('.hojas header').innerText()).includes('Empezada'))
  await h.p.getByRole('button', { name: 'Ya la corté' }).click(); await h.p.waitForTimeout(400)
  rec('20 obra: al marcarla dice «Cortada»', (await h.p.locator('.hojas header').innerText()).includes('Cortada'))
  await h.p.getByRole('button', { name: 'Cerrar', exact: true }).last().click(); await h.p.waitForTimeout(300)
  rec('20 obra: mirar la lista no movió las hojas de la obra', (await sella()) === antes)
})
await run('21-teclado-y-atras', async (h) => {
  await h.ask('cotiza un buró de 50', ficha({ muebles: [mueble('buro', dato('ancho', 50))] }))
  await h.p.locator('.cot .cm-tres input').first().focus()
  let llego = false
  for (let i = 0; i < 20 && !llego; i++) { await h.p.keyboard.press('Enter'); await h.p.waitForTimeout(60); llego = await h.p.evaluate(() => document.activeElement?.getAttribute('list') === 'quoter-customers') }
  rec('21 Enter pasa de las medidas al cliente sin atorarse en lo plegado', llego)
  await h.ask('cotiza un escritorio de 120', ficha({ muebles: [mueble('escritorio', dato('ancho', 120))] }))
  const listas = await h.p.locator('.cot select:visible').count()
  await h.p.locator('.cot .cm-tres input').first().focus()
  llego = false
  for (let i = 0; i < 25 && !llego; i++) { await h.p.keyboard.press('Enter'); await h.p.waitForTimeout(60); llego = await h.p.evaluate(() => document.activeElement?.getAttribute('list') === 'quoter-customers') }
  rec('21 Enter también llega al cliente en un mueble con listas de opciones', llego && listas > 0, `${listas} listas`)
  await h.p.locator('.pick-open').click(); await h.p.waitForTimeout(400)
  await h.p.locator('.pick-search').fill('buro'); await h.p.keyboard.press('Enter'); await h.p.waitForTimeout(150)
  rec('21 Enter en el buscador no brinca a lo que queda atrás', await h.p.evaluate(() => !!document.activeElement?.closest('[role=dialog]')))
  await h.p.keyboard.press('Escape'); await h.p.waitForTimeout(400)
  const titulo = () => h.p.locator('h1').filter({ visible: true }).first().innerText()
  await h.p.getByRole('button', { name: /^Guardadas/ }).click(); await h.p.waitForTimeout(400)
  const antes = await titulo(); await h.p.goBack(); await h.p.waitForTimeout(500)
  rec('21 «atrás» en Guardadas regresa a cotizar', antes === 'Guardadas' && (await titulo()) === 'Cotizador' && (await h.path()) === '/cotizador', await titulo())
  await h.p.getByRole('button', { name: /^Guardadas/ }).click(); await h.p.waitForTimeout(400); await h.p.locator('.tabbar a[href="/cotizador"]').click(); await h.p.waitForTimeout(400)
  rec('21 tocar «Cotizador» en el menú regresa a cotizar', (await titulo()) === 'Cotizador')
})
// Patas de madera: total 70 con patas de 35 es un mueble de 35, y todo (piezas, dibujos, plano, precio) sale de ahí.
await run('22-patas', async (h) => {
  const { p } = h, centro = (l) => l.evaluate((e) => e.scrollIntoView({ block: 'center' })), texto = (l) => l.innerText().then((t) => t.replace(/\s+/g, ' ')), caja = p.getByRole('group', { name: 'Alto con sus patas' })
  const altos = () => Promise.all(['Alto total', 'Patas', 'Mueble'].map((n) => caja.getByRole('textbox', { name: n, exact: true }).inputValue()))
  const lateral = () => texto(p.locator('.cot-piezas li', { hasText: 'Lateral' }).first())
  const mas = p.locator('details.cot-opciones > summary')
  await h.go('/cotizador'); await elige(h, 'mueble de tv de piso')
  await p.locator('#cot-alto').fill('70'); await p.waitForTimeout(500)
  const antes = JSON.stringify((await h.form()).base.values), p0 = await h.price()
  await mas.click(); await p.getByLabel('Apoyo en el piso').selectOption('madera'); await p.waitForTimeout(500)
  const pide = p.locator('#pregunta-patas')
  rec('22 al poner patas pregunta si el alto ya las incluye, y no mueve el mueble', /¿Los 70 cm ya incluyen las patas\?/.test(await texto(pide)) && JSON.stringify((await h.form()).base.values) === antes, await texto(pide))
  rec('22 sin contestar no da piezas y dice por qué', /Contesta si el alto ya incluye las patas/.test(await texto(p.locator('#cot-taller'))))
  await mas.click(); await p.waitForTimeout(200); await pide.scrollIntoViewIfNeeded(); await h.shot('22-pregunta')
  await pide.getByRole('button', { name: /^Sí/ }).click(); await p.waitForTimeout(500)
  const pata = caja.getByRole('textbox', { name: 'Patas', exact: true })
  await pata.fill('35'); await pata.press('Tab'); await p.waitForTimeout(700)
  rec('22 total 70 y patas 35: el mueble queda de 35', (await altos()).join() === '70,35,35', (await altos()).join())
  rec('22 el lateral va entre arriba y abajo, de 32 y el precio cambia', /× 32\b/.test(await lateral()) && (await h.price()) !== p0, `${await lateral()} · ${p0} → ${await h.price()}`)
  await pata.fill('0'); await pata.press('Tab'); await p.waitForTimeout(300)
  rec('22 patas en 0 no las quita sola: dice cómo', (await altos()).join() === '70,35,35' && /Para quitar las patas/.test(await texto(caja)), (await altos()).join())
  await caja.scrollIntoViewIfNeeded(); await h.shot('22-altos')
  await caja.getByRole('textbox', { name: 'Mueble', exact: true }).fill('40'); await p.waitForTimeout(400)
  rec('22 mover el mueble mueve el total', (await altos()).join() === '75,35,40', (await altos()).join())
  await p.locator('#cot-alto').fill('45'); await p.waitForTimeout(400)
  rec('22 si no queda mueble lo dice y no da piezas', /lo menos es/.test(await texto(caja)) && /Corrige las medidas/.test(await texto(p.locator('#cot-taller'))), await texto(caja))
  await h.shot('22-no-cabe')
  await p.locator('#cot-alto').fill('70'); await p.waitForTimeout(600)
  await centro(p.locator('.lib-draw').filter({ visible: true }).first()); await h.shot('22-dibujo')
  await p.getByRole('button', { name: 'Ver en 3D' }).click(); await p.locator('.furniture-3d svg').first().waitFor()
  const vista = p.locator('.furniture-3d > svg').first()
  rec('22 el 3D dibuja 4 patas y acota cuerpo, patas y total', (await vista.locator('.pata').count()) === 4 && /35 cm/.test(await vista.textContent()) && /70 cm/.test(await vista.textContent()))
  await centro(vista); await h.shot('22-3d')
  await p.getByRole('button', { name: 'Ver dibujo' }).click()
  await p.locator('summary', { hasText: /^Plano/ }).click(); const plano = p.getByRole('img', { name: /^Plano de/ }); await plano.waitFor()
  rec('22 el plano lleva las patas y el total', (await plano.locator('.pata').count()) === 4 && /150 × 70 × 40/.test(await plano.textContent()) && /70 cm/.test(await plano.textContent()), (await plano.textContent()).slice(0, 60))
  await plano.scrollIntoViewIfNeeded(); await h.shot('22-plano')
  await p.locator('summary', { hasText: /^Plano/ }).click()
  const antesDe = { a: (await altos()).join(), l: await lateral() }, q = await guardada(h, '22 patas')
  rec('22 al abrirla sigue igual: 70, 35, 35 y el mismo lateral', (await altos()).join() === antesDe.a && antesDe.a === '70,35,35' && (await lateral()) === antesDe.l && (await p.locator('#pregunta-patas').count()) === 0, `${await altos()} · ${await lateral()}`)
  rec('22 se guarda el cuerpo de 350 con patas de 350', q.quoter.base.values.alto === 350 && q.quoter.base.opts.patas === 350)
  await mas.click(); await p.getByLabel('Apoyo en el piso').selectOption('ruedas'); await p.waitForTimeout(500)
  rec('22 con ruedas vuelve el campo «Alto» de siempre, con el total', (await caja.count()) === 0 && (await p.locator('#cot-alto').inputValue()) === '70' && (await h.form()).base.opts.patas === undefined)
  await h.go(`/presentar/${q.id}`); await h.shot('22-presentar')
})
await run('22-patas-taller', async (h) => {
  const { p } = h, caja = p.getByRole('group', { name: 'Alto con sus patas' })
  await h.go('/cotizador'); await elige(h, 'ropero infantil')
  rec('22 el ropero infantil abre con su campo de siempre', (await caja.count()) === 0 && (await p.locator('#cot-alto').count()) === 1)
  await p.getByText('Lleva patas de 20 cm.').scrollIntoViewIfNeeded(); await h.shot('22-t-ropero')
  const antes = await h.price()
  await p.getByRole('button', { name: 'Cambiar su alto' }).click(); await p.waitForTimeout(500)
  rec('22 al pedirlo salen sus tres altos con el mismo precio', (await caja.count()) === 1 && (await h.price()) === antes, `${antes} → ${await h.price()}`)
  await h.go('/cotizador'); await elige(h, 'mueble de tv de piso')
  const q = await guardada(h, '22 taller')
  // Una guardada de antes: con patas, sin decir si el alto ya las incluye, y ya en obra.
  await p.evaluate(async (id) => { const l = await indexedDB.databases(), db = await new Promise((r) => { const x = indexedDB.open(l[0].name); x.onsuccess = () => r(x.result) }), t = db.transaction('quote', 'readwrite'), s = t.objectStore('quote'); const c = await new Promise((r) => { const x = s.get(id); x.onsuccess = () => r(x.result) }); c.quoter.base.opts.apoyo = 'madera'; c.status = 'accepted'; c.job = { stage: 'material' }; s.put(c); await new Promise((r) => { t.oncomplete = r }); db.close() }, q.id)
  await h.go(`/taller/${q.id}`); await p.getByText('¿El alto ya incluye las patas?').scrollIntoViewIfNeeded()
  rec('22 el taller avisa antes de cortar y lleva a la cotización', (await p.getByRole('link', { name: 'Ver la cotización' }).filter({ visible: true }).count()) >= 1)
  await h.shot('22-t-aviso')
})
await run('22-patas-disenador', async (h) => {
  const { p } = h, campo = (n) => p.getByRole('textbox', { name: n, exact: true }), pon = async (n, v) => { await campo(n).fill(String(v)); await campo(n).press('Enter'); await p.waitForTimeout(300) }
  await h.go('/disenar'); await p.locator('.mod-card').first().waitFor()
  await p.locator('.mod-card', { hasText: 'Mueble de TV' }).click(); await pon('Alto del mueble', 70); await pon('Ancho del mueble', 150); await pon('Fondo del mueble', 40)
  await p.getByLabel('Apoyo en el piso').selectOption('madera'); await p.waitForTimeout(300)
  rec('22 diseñador: pregunta en centímetros, como escribe esa pantalla', /¿Los 70 cm ya incluyen las patas\?/.test(await p.locator('#pregunta-patas').innerText()))
  const directo = p.getByRole('button', { name: 'Guardar directo como cotización' })
  rec('22 diseñador: sin contestar no se guarda directo', await directo.isDisabled())
  await p.locator('#pregunta-patas').scrollIntoViewIfNeeded(); await h.shot('22-d-pregunta')
  await p.locator('#pregunta-patas').getByRole('button', { name: /^Sí/ }).click(); await pon('Alto de las patas', 35)
  rec('22 diseñador: 70 de alto con patas de 35 y mueble de 35', (await Promise.all(['Alto total con patas', 'Alto de las patas'].map((n) => campo(n).inputValue()))).join() === '70,35' && (await p.getByText('Sin las patas, el mueble mide 35 cm de alto.').count()) === 1)
  await campo('Alto total con patas').scrollIntoViewIfNeeded(); await h.shot('22-d-altos')
  await p.getByRole('img', { name: 'Vista de frente' }).scrollIntoViewIfNeeded(); await h.shot('22-d-frente')
  await p.getByText('Cómo abre, medidas y ropa de ejemplo').click(); await p.getByRole('button', { name: 'Medidas y persona' }).click(); await p.locator('canvas').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(2500); await h.shot('22-d-3d')
  await p.getByRole('button', { name: 'Ver despiece' }).click()
  rec('22 diseñador: el lateral va entre arriba y abajo, de 320', /Lateral\s+2\s+400 × 320/.test(await p.locator('.cut-table').innerText()), (await p.locator('.cut-table').innerText()).slice(0, 80))
  rec('22 diseñador: ya contestada sí se guarda', await directo.isEnabled())
  await p.getByRole('button', { name: 'Pasar al Cotizador' }).click(); await p.waitForTimeout(900)
  rec('22 diseñador: llega al Cotizador con sus tres altos', (await p.getByRole('group', { name: 'Alto con sus patas' }).getByRole('textbox', { name: 'Alto total', exact: true }).inputValue()) === '70')
  await h.shot('22-d-cotizador')
})
// Editor 3D: `/disenar` y el mueble de una cotización (`/disenar?q=…&pieza=…`).
const ed = (h) => {
  const { p } = h, campo = (n) => p.getByRole('textbox', { name: n, exact: true }).filter({ visible: true }).last()
  return {
    campo, valor: (n) => campo(n).inputValue(),
    pon: async (n, v) => { await campo(n).fill(String(v)); await campo(n).press('Enter'); await p.waitForTimeout(400) },
    pieza: async (n, i = 0) => { if (!(await p.getByRole('dialog', { name: 'Piezas del mueble' }).count())) await p.getByRole('button', { name: 'Piezas', exact: true }).click(); await p.locator('.pz-lista button').filter({ hasText: n }).nth(i).click(); await p.waitForTimeout(300) },
    hoja: () => p.locator('.pz-hoja').getAttribute('aria-label'),
    toca: async (fx, fy) => { const b = await p.locator('.d3-escena canvas').boundingBox(); await p.mouse.click(b.x + b.width * fx, b.y + b.height * fy); await p.waitForTimeout(900) },
    barra: () => p.locator('.d3-barra').innerText().then((t) => t.replace(/\s+/g, ' ')),
    chicos: () => p.evaluate(() => [...document.querySelectorAll('.d3-escena button, .pz-hoja button, .d3-barra button')].filter((x) => x.offsetParent && !x.classList.contains('link')).map((x) => [x, x.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([x, r]) => `${x.getAttribute('aria-label') ?? x.textContent} ${Math.round(r.width)}x${Math.round(r.height)}`).join()),
    diseno: () => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-')); return k && JSON.parse(localStorage.getItem(k)).state }),
  }
}
const hojas = (n) => (n.kind === 'leaf' ? [n] : n.parts.flatMap(hojas))
const cambiaQuote = (h, id, dato) => h.p.evaluate(async ([id, dato]) => { const l = await indexedDB.databases(); const db = await new Promise((r) => { const q = indexedDB.open(l[0].name); q.onsuccess = () => r(q.result) }); await new Promise((r) => { const t = db.transaction('quote', 'readwrite'), s = t.objectStore('quote'), g = s.get(id); g.onsuccess = () => s.put({ ...g.result, ...dato }); t.oncomplete = r }) }, [id, dato])
await run('23-editor', async (h) => {
  const { p } = h, e = ed(h)
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1800)
  rec('23 el 3D es lo primero y se ve completo', (await p.locator('.d3-escena').boundingBox()).y < 180)
  await h.shot('23-abre')
  await e.toca(0.5, 0.5); const tocada = await e.hoja()
  rec('23 un toque en el mueble elige algo', !!tocada, tocada); await h.shot('23-toque')
  const c = await p.locator('.d3-escena canvas').boundingBox(), s = await p.locator('.pz-hoja').boundingBox()
  rec('23 la hoja no tapa el mueble', s.y >= c.y + c.height - 1, `${Math.round(c.y + c.height)} / ${Math.round(s.y)}`)
  rec('23 todo se alcanza con el dedo', !(await e.chicos()), await e.chicos())
  await p.getByRole('button', { name: 'Listo' }).click()
  await p.locator('.mod-card', { hasText: 'Mueble de TV' }).first().click(); await p.waitForTimeout(900)
  await e.pieza('Cajón'); const antes = await e.diseno()
  const campoAlto = await p.locator('.pz-hoja input').first().getAttribute('aria-label'); rec('23 el cajón se abre con su alto', !!campoAlto, campoAlto)
  await h.shot('23-cajon')
  await e.pon(campoAlto, 18); rec('23 el cajón queda de 18 cm y fijo', hojas((await e.diseno()).design.root).some((x) => x.altos?.includes(180)))
  await p.getByRole('button', { name: /^Más: alto/ }).first().click(); await p.waitForTimeout(300); rec('23 + sube 1 cm', hojas((await e.diseno()).design.root).some((x) => x.altos?.includes(190)))
  await h.shot('23-cajon-fijo')
  await p.getByRole('button', { name: /^Se reparte/ }).first().click(); await p.waitForTimeout(300); rec('23 «Se reparte» lo suelta', !hojas((await e.diseno()).design.root).some((x) => x.altos?.some((v) => v != null)))
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(200); rec('23 deshacer regresa los 19 cm', hojas((await e.diseno()).design.root).some((x) => x.altos?.includes(190)))
  await p.locator('.pz-hoja').getByRole('button', { name: 'Rehacer' }).click(); await p.waitForTimeout(200); rec('23 rehacer los suelta otra vez', !hojas((await e.diseno()).design.root).some((x) => x.altos?.some((v) => v != null)))
  await e.pon(campoAlto, 300); rec('23 lo que no cabe no se hace y se dice', !!(await p.locator('.pz-hoja [role=alert]').innerText()), await p.locator('.pz-hoja [role=alert]').innerText()); await h.shot('23-no-cabe')
  const total = (x) => hojas(x.design.root).filter((y) => y.fill === 'cajones').reduce((n, y) => n + y.n, 0)
  await p.getByRole('button', { name: 'Otra igual' }).click(); await p.waitForTimeout(300); rec('23 «Otra igual» pone un cajón más', total(await e.diseno()) === total(antes) + 1)
  await p.locator('.pz-hoja').getByRole('button', { name: 'Quitar', exact: true }).click(); await p.waitForTimeout(300); rec('23 «Quitar» lo quita', total(await e.diseno()) === total(antes)); await h.shot('23-lista')
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); if (await p.locator('.pz-hoja').count()) await p.getByRole('button', { name: 'Listo' }).click()
  // Un espacio, desde el dibujo de frente: partirlo en dos.
  await p.locator('.design-front').evaluate((x) => scrollBy(0, x.getBoundingClientRect().top - 460)); await p.waitForTimeout(300)
  const hueco = await p.locator('.design-front .d3-hueco').nth(1).boundingBox(), n0 = hojas((await e.diseno()).design.root).length; await p.mouse.click(hueco.x + 20, hueco.y + 15); await p.waitForTimeout(900)
  rec('23 tocar un hueco elige el espacio', (await e.hoja()) === 'Espacio', await e.hoja()); await h.shot('23-espacio')
  await p.getByRole('button', { name: 'Partir en 2 niveles' }).click(); await p.waitForTimeout(300); rec('23 partir en 2 niveles', hojas((await e.diseno()).design.root).length === n0 + 1)
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300); if (await p.locator('.pz-hoja').count()) await p.getByRole('button', { name: 'Listo' }).click()
  // Más chico completo: todo se vuelve a repartir y el precio baja.
  const precio = () => p.getByRole('status', { name: 'Precio' }).innerText().then(cents), p1 = await precio()
  await e.pon('Ancho del mueble', 120); await p.waitForTimeout(400); rec('23 más angosto cuesta menos', (await precio()) < p1, `${p1} / ${await precio()}`); await h.shot('23-medidas')
  // Arrastrar la bolita del ancho: cambia el mueble en un solo paso.
  await p.evaluate(() => scrollTo(0, 0)); await p.getByRole('button', { name: 'Centrar el mueble' }).click(); await p.waitForTimeout(700)
  const b = await p.locator('.d3-escena canvas').boundingBox(), w0 = (await e.diseno()).values
  let movio
  for (let x = 0.97; x > 0.55 && !movio; x -= 0.03) for (let y = 0.3; y < 0.8 && !movio; y += 0.04) { await p.mouse.move(b.x + b.width * x, b.y + b.height * y); if (await p.locator('.d3-escena canvas').evaluate((c) => c.style.cursor === 'grab')) { await p.mouse.down(); await p.mouse.move(b.x + b.width * x - 14, b.y + b.height * y, { steps: 6 }); await h.shot('23-arrastre'); await p.mouse.up(); await p.waitForTimeout(400); movio = JSON.stringify((await e.diseno()).values) !== JSON.stringify(w0) } }
  rec('23 arrastrar una orilla cambia el tamaño', !!movio, `${JSON.stringify(w0)} → ${JSON.stringify((await e.diseno()).values)}`)
  await p.locator('.d3-barra').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300); rec('23 un arrastre es un solo «Deshacer»', JSON.stringify((await e.diseno()).values) === JSON.stringify(w0))
})
await run('23-cotizacion', async (h) => {
  const { p } = h, e = ed(h)
  await h.ask('cotiza un buró de 50 para Lupita', ficha({ muebles: [mueble('buro', dato('ancho', 50))], cliente: { nombre: 'Lupita' } })); await h.save()
  const q0 = (await quotes(h)).at(-1), esta = async () => (await quotes(h)).find((x) => x.id === q0.id), igual = async () => JSON.stringify(await esta()) === JSON.stringify(q0)
  await h.go(`/cotizaciones/${q0.id}`); await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.waitForTimeout(1500)
  const ofrece = p.getByRole('button', { name: 'Pasarlo a piezas y editar' })
  rec('23 del catálogo: dice qué cambia, los dos precios y pregunta', (await ofrece.count()) === 1 && (await p.locator('.d3-precios').count()) === 1); await h.shot('23-pasar')
  await p.getByRole('button', { name: 'No, dejarlo como está' }).click(); await p.waitForTimeout(700)
  rec('23 decir que no regresa y no toca nada', (await igual()) && (await h.path()) === `/cotizaciones/${q0.id}`, await h.path())
  await h.go(`/disenar?q=${q0.id}&pieza=main`); await ofrece.click(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); await h.shot('23-cot-abre')
  await e.pon('Ancho del mueble', 60); await p.waitForTimeout(900)
  rec('23 antes y ahora en la barra', /Antes \$/.test(await e.barra()), await e.barra()); rec('23 editar no escribe en la cotización', await igual())
  await p.getByRole('button', { name: 'Dejar como estaba' }).scrollIntoViewIfNeeded(); await h.shot('23-cot-cambia')
  await h.go('/inicio'); await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  rec('23 lo que quedó a medias sigue ahí', (await e.valor('Ancho del mueble')) === '60')
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(400); await h.shot('23-revisar')
  rec('23 lo primero es la medida, y los botones se ven', /^Ancho: 60 cm \(antes 50\)/.test(await p.locator('.d3-revisar .d3-mide').innerText()) && await p.locator('.d3-rev-pie .btn').last().evaluate((x) => x.getBoundingClientRect().bottom <= innerHeight), await p.locator('.d3-revisar .d3-mide').innerText())
  const ahora = cents(await p.locator('.d3-revisar .d3-precios strong').nth(1).innerText())
  await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2000)
  const q1 = await esta(); rec('23 guarda el mueble y el precio que dijo', q1.totalCents === ahora && q1.quoter.base?.values?.ancho === 600 && q1.quoter.base?.key === 'disenador', `${ahora} / ${q1.totalCents}`)
  rec('23 regresa y ya no hay borrador', (await h.path()) !== '/disenar' && !(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('houselite-editar3d'))))); await h.shot('23-guardada')
  // Dejar como estaba.
  await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(900); await e.pon('Ancho del mueble', 80); await p.waitForTimeout(500)
  p.once('dialog', (d) => d.accept()); await p.getByRole('button', { name: 'Dejar como estaba' }).click(); await p.waitForTimeout(700)
  rec('23 «Dejar como estaba» no cambia nada', JSON.stringify(await esta()) === JSON.stringify(q1) && !(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('houselite-editar3d')))))
  // En obra: el precio acordado no se mueve; base y piezas cambian juntas.
  await h.go(`/cotizaciones/${q0.id}`); await p.locator('summary').filter({ hasText: /^Más opciones$/ }).click(); await p.getByRole('button', { name: /^Pasar a obra/ }).first().click(); await p.waitForTimeout(1500)
  await h.go(`/taller/${q0.id}?p=1`); await p.waitForTimeout(900); const q2 = await esta()
  await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(900); await e.pon('Ancho del mueble', 90); await p.waitForTimeout(1200)
  rec('23 obra: dice «Precio acordado»', /Precio acordado/.test(await e.barra()), await e.barra())
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(400); await h.shot('23-revisar-obra')
  const aviso = await p.locator('.d3-revisar').innerText(); rec('23 obra: ofrece anotar la diferencia, sin marcar', /Anotar \$/.test(aviso) && !(await p.locator('.d3-revisar input[type=checkbox]').isChecked()), aviso.replace(/\s+/g, ' ').slice(0, 260))
  await p.locator('.d3-revisar input[type=checkbox]').check(); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2200)
  const q3 = await esta(); rec('23 obra: cambió el mueble y no lo acordado', q3.totalCents === q2.totalCents && q3.quoter.base.values.ancho === 900 && JSON.stringify(q3.job.pieces ?? q3.job.cutPieces ?? q3.job) !== JSON.stringify(q2.job.pieces ?? q2.job.cutPieces ?? q2.job), `${q2.totalCents} / ${q3.totalCents}`)
  rec('23 obra: quedó anotado el cambio pendiente', (q3.job.changes ?? []).length === 1, JSON.stringify(q3.job.changes ?? null)?.slice(0, 200))
  // Si otro lo cambió mientras tanto, no se encima.
  await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(900); await e.pon('Ancho del mueble', 100); await p.waitForTimeout(900)
  await cambiaQuote(h, q0.id, { quoter: { ...q3.quoter, base: { ...q3.quoter.base, values: { ...q3.quoter.base.values, ancho: 850 } } } })
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(1200)
  rec('23 si cambió en otro lado, no lo encima y ofrece abrirlo', (await p.getByRole('button', { name: 'Abrirlo como está ahora' }).count()) === 1 && (await esta()).quoter.base.values.ancho === 850); await h.shot('23-cambiado')
})
// Desde el Cotizador: es el mismo mueble de ida y vuelta, y lo que quedó a medias no se pierde.
await run('23-cotizador', async (h) => {
  const { p } = h, e = ed(h), abre = async (t) => { await p.getByRole('link', { name: t }).filter({ visible: true }).first().click(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200) }
  await h.ask('cotiza un buró de 50 para Lupita', ficha({ muebles: [mueble('buro', dato('ancho', 50))], cliente: { nombre: 'Lupita' } }))
  await p.getByRole('link', { name: 'Editar en 3D' }).filter({ visible: true }).first().scrollIntoViewIfNeeded(); await h.shot('23-c-boton')
  await abre('Editar en 3D')
  rec('23 del Cotizador: lleva el nombre del mueble y no ofrece modelos', /^Buró/.test(await p.locator('h1').filter({ visible: true }).first().innerText()) && !(await p.getByText('Empezar de cero').count()), await p.locator('h1').filter({ visible: true }).first().innerText())
  await h.shot('23-c-abre')
  // Cada campo sale una sola vez aunque se cambie muchas veces (dos hermanos con la misma llave se duplicaban).
  const hueco = p.locator('.design-front .d3-hueco').first(); await p.locator('.design-front').evaluate((x) => scrollBy(0, x.getBoundingClientRect().top - 460)); await p.waitForTimeout(300); const hb = await hueco.boundingBox(); await p.mouse.click(hb.x + 20, hb.y + 15); await p.waitForTimeout(900)
  const n0 = await p.locator('.pz-hoja .pz-campo').count()
  for (const m of [/^Más: ancho/, /^Menos: ancho/, /^Más: alto/]) { const b = p.locator('.pz-hoja').getByRole('button', { name: m }).first(); if ((await b.count()) && (await b.isEnabled())) await b.click(); await p.waitForTimeout(250) }
  rec('23 los campos de la hoja no se repiten al cambiar', n0 > 0 && (await p.locator('.pz-hoja .pz-campo').count()) === n0, `${n0} / ${await p.locator('.pz-hoja .pz-campo').count()}`)
  rec('23 «Ver todas las piezas» se alcanza', (await p.getByRole('button', { name: 'Ver todas las piezas' }).boundingBox()).height >= 43.5)
  // Acostado: el mueble y la hoja a la vez, sin la barra encima.
  await p.setViewportSize({ width: 780, height: 360 }); await p.waitForTimeout(700); await p.locator('.d3-escena').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await h.shot('23-c-acostado')
  const c = await p.locator('.d3-escena canvas').boundingBox(), s = await p.locator('.pz-hoja').boundingBox()
  rec('23 acostado: el 3D y la hoja se ven juntos', c.x + c.width <= s.x + 1 && s.x + s.width <= 781 && c.height > 100 && s.height > 180 && !(await p.locator('.d3-barra').isVisible()), JSON.stringify([c, s].map((b) => [b.x, b.y, b.width, b.height].map(Math.round))))
  await p.setViewportSize({ width: 360, height: 780 }); await p.waitForTimeout(400); await p.getByRole('button', { name: 'Listo' }).click()
  await e.pon('Ancho del mueble', 63); await h.shot('23-c-cambia')
  rec('23 los botones de la barra no se enciman', await p.locator('.d3-barra').evaluate((x) => { const r = (e) => e.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(x.querySelector('[role=status]')); return t.getBoundingClientRect().right <= r([...x.querySelectorAll('button')].at(-1)).left }))
  await p.locator('.page-head a').filter({ visible: true }).first().click(); await p.waitForTimeout(900)
  rec('23 la flecha regresa al Cotizador, que no cambió', (await h.path()) === '/cotizador' && (await h.form()).base.key === 'buro')
  rec('23 y dice que quedó algo sin pasar', (await p.getByText('Tienes cambios en 3D que no has pasado aquí').filter({ visible: true }).count()) > 0)
  await p.getByRole('link', { name: 'Seguir en 3D' }).filter({ visible: true }).first().scrollIntoViewIfNeeded(); await h.shot('23-c-seguir')
  await abre('Seguir en 3D'); rec('23 sigue lo que tenía, sin preguntar', (await e.valor('Ancho del mueble')) === '63', await e.valor('Ancho del mueble'))
  p.once('dialog', (d) => d.accept()); await p.getByRole('button', { name: 'Dejar como estaba' }).click(); await p.waitForTimeout(900)
  rec('23 «Dejar como estaba» lo quita', (await h.path()) === '/cotizador' && (await p.getByRole('link', { name: 'Seguir en 3D' }).count()) === 0)
  await abre('Editar en 3D'); await e.pon('Ancho del mueble', 66)
  await p.locator('.d3-barra').getByRole('button', { name: 'Pasar al Cotizador' }).click(); await p.waitForTimeout(1500)
  const f = await h.form(); rec('23 regresa cambiado, con su cliente y su nombre', f.base.values.ancho === 660 && f.base.design?.v === 2 && (await h.client()) === 'Lupita' && /^Buró/.test(await h.what()), `${await h.what()} · ${await h.client()}`); await h.shot('23-c-regresa')
  await h.save(); const q = (await quotes(h)).at(-1); rec('23 se guarda como «Buró»', /Buró/.test(JSON.stringify(q.title)) && !/libre/i.test(q.title), q.title)
  // Entra al taller con sus piezas; si llega sin ellas (otro teléfono), pide revisarlas antes de marcar.
  await h.go(`/cotizaciones/${q.id}`); await p.locator('summary').filter({ hasText: /^Más opciones$/ }).click(); await p.getByRole('button', { name: /^Pasar a obra/ }).first().click(); await p.waitForTimeout(1500)
  const o = (await quotes(h)).at(-1); rec('23 la obra nace con sus piezas', (o.job?.pieces ?? []).length > 0)
  const { pieces: _p, piecesAuto: _a, herrajes: _h, piezasDe: _d, ...job } = o.job; await cambiaQuote(h, q.id, { job })
  await h.go(`/taller/${q.id}?p=1`); await p.waitForTimeout(1200)
  rec('23 sin piezas guardadas no deja marcar y dice qué hacer', (await p.getByRole('alert').filter({ hasText: 'revisa las piezas' }).count()) > 0 && !(await quotes(h)).at(-1).job.pieceState); await h.shot('23-c-revisa')
  await p.getByRole('button', { name: 'Ya las revisé' }).first().click(); await p.waitForTimeout(700)
  rec('23 al revisarlas quedan guardadas', ((await quotes(h)).at(-1).job.pieces ?? []).length > 0 && !(await p.getByRole('button', { name: 'Ya las revisé' }).count()))
  // Si el mueble se guardó pero falla anotar el cambio de precio, se dice (antes callaba).
  await p.route(/\/src\/data\/changes\.ts/, (r) => r.abort()); await p.goto(`${BASE}/disenar?q=${q.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  await e.pon('Ancho del mueble', 80); await p.waitForTimeout(900); await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.locator('.d3-revisar input[type=checkbox]').check(); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2000)
  rec('23 si no se pudo anotar el cambio, lo dice y el mueble ya quedó', /El mueble ya se guardó, pero no se pudo anotar/.test(await p.locator('.d3-revisar').innerText()) && (await quotes(h)).at(-1).quoter.base.values.ancho === 800); await h.shot('23-c-sin-anotar')
  h.S.errs = h.S.errs.filter((x) => !/changes\.ts/.test(x))
})
// Los muebles que ahora también se editan en 3D: de la caja al Cotizador, al editor y de regreso.
const al3D = async (h) => { const { p } = h; await p.getByRole('link', { name: /^(Editar|Seguir) en 3D$/ }).filter({ visible: true }).first().click(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1800) }
const plegado = async (h, t) => { const s = h.p.locator('details.mini-fold > summary', { hasText: t }).first(); await s.scrollIntoViewIfNeeded(); await s.click(); await h.p.waitForTimeout(300) }
const abiertas = async (h) => { await h.p.getByRole('button', { name: 'Abrir puertas y cajones' }).click(); await h.p.waitForTimeout(1300) }
await run('24-corredizo', async (h) => {
  const { p } = h, e = ed(h)
  await h.photo(foto('closet_corredizo', { ancho: 1800, alto: 2300, fondo: 600 })); await al3D(h)
  rec('24 clóset corredizo: llega al editor en piezas', (await e.diseno())?.key !== undefined || /180/.test(await e.valor('Ancho del mueble')), await e.valor('Ancho del mueble')); await h.shot('24-corredizo-cerrado')
  await abiertas(h); await h.shot('24-corredizo-abierto')
  await e.pieza('Puerta'); rec('24 la hoja corrediza se puede elegir', /puerta|hoja/i.test(await e.hoja()), await e.hoja()); await h.shot('24-corredizo-hoja')
  await p.getByRole('button', { name: 'Listo' }).click(); await e.pieza('Tubo')
  rec('24 el tubo se mueve por número', (await p.locator('.pz-hoja input').count()) > 0, await e.hoja())
  const n = await p.locator('.pz-hoja input').first().getAttribute('aria-label'), v = Number((await e.valor(n)).replace(',', '.')); await e.pon(n, v - 10)
  const quedo = Number((await e.valor(n)).replace(',', '.')); rec('24 el tubo quedó 10 cm más abajo', Math.abs(quedo - (v - 10)) < 0.2, `${n}: ${v} → ${quedo}`)
  rec('24 todo se alcanza con el dedo', !(await e.chicos()), await e.chicos()); await h.shot('24-corredizo-tubo')
})
await run('24-escritorio', async (h) => {
  const { p } = h, e = ed(h)
  await h.photo(foto('escritorio', { ancho: 1200, fondo: 600, alto: 750 })); await al3D(h); await h.shot('24-escritorio')
  await plegado(h, 'Agregar una pieza suelta'); await h.shot('24-escritorio-agregar')
  await p.getByRole('button', { name: 'Tabla acostada' }).click(); await p.waitForTimeout(900)
  const hay = async () => (await e.diseno())?.design?.libres?.length ?? 0, n0 = await hay()
  rec('24 la tabla suelta queda puesta y elegida', n0 > 0 && !!(await e.hoja()), `${n0} · ${await e.hoja()}`); await h.shot('24-escritorio-suelta')
  const nombres = await p.locator('.pz-hoja input').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label'))), alto = nombres.find((x) => /piso|altura/i.test(x)) ?? nombres[0], a0 = await e.valor(alto)
  await e.pon(alto, 40); rec('24 se mueve por número', (await e.valor(alto)) === '40', `${alto}: ${a0} → ${await e.valor(alto)}`)
  // Con el dedo: se jala la pieza elegida desde el centro de su recuadro.
  const cual = JSON.stringify((await e.diseno()).design.libres), c = await p.locator('.d3-escena canvas').boundingBox()
  let movio = false
  for (const [fx, fy] of [0.42, 0.45, 0.48, 0.5, 0.53, 0.56].flatMap((y) => [0.32, 0.36, 0.4, 0.44].map((x) => [x, y]))) { await p.mouse.move(c.x + c.width * fx, c.y + c.height * fy); await p.mouse.down(); await p.mouse.move(c.x + c.width * fx, c.y + c.height * fy - 30, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300); if (JSON.stringify((await e.diseno()).design.libres) !== cual) { movio = true; break } }
  rec('24 se mueve con el dedo', movio); await h.shot('24-escritorio-movida')
  if (!(await p.locator('.pz-hoja').count())) await e.pieza('Tabla')
  await p.locator('.pz-hoja').getByRole('button', { name: /^Quitar/ }).first().click(); await p.waitForTimeout(400); rec('24 se quita', (await hay()) === n0 - 1, `${n0} → ${await hay()}`)
})
await run('24-bano', async (h) => {
  const { p } = h, e = ed(h)
  await h.photo(foto('lavabo', { ancho: 800, alto: 800, fondo: 480 })); const antes = await h.price(); await al3D(h); await h.shot('24-bano')
  await abiertas(h); await e.toca(0.42, 0.6); rec('24 baño: abierto se elige lo de adentro', !!(await e.hoja()), await e.hoja()); await h.shot('24-bano-abierto')
  await p.getByRole('button', { name: 'Listo' }).click(); await e.pon('Ancho del mueble', 90); await h.shot('24-bano-90')
  await p.locator('.d3-barra .btn.primary, .d3-barra .btn.sale').first().click(); await p.waitForTimeout(1500)
  rec('24 baño: regresa al Cotizador con sus 90 y su precio', (await h.path()) === '/cotizador' && (await h.form())?.base?.values.ancho === 900, `${antes} → ${await h.price()}`); await h.shot('24-bano-regreso')
})
await run('24-foto', async (h) => {
  const { p } = h, e = ed(h), avisos = []; p.on('dialog', (d) => { avisos.push(d.message()); void d.dismiss() })
  const esp = (mide, lleva, cuantos, mas = {}) => ({ mide, lleva, cuantos, cajones: [], abre: 'normal', vidrio: false, adentro: 'no_se_ve', atras: 0, duda: '', ...mas })
  const diseno = { acomodo: 'columnas', partes: [{ mide: 100, espacios: [esp(60, 'repisas', 3), esp(40, 'puertas', 2)] }], maletero: { mide: 0, puertas: 0 }, frente: { puertas: 0, corredizas: false }, base: { tipo: 'zoclo', mide: 4 }, cubierta: 'no', fondo: 'si' }
  await h.photo({ ...foto('librero', { ancho: 900 }), clase: 'mueble', muebles: [{ ...mueble('librero', { ...dato('ancho', 900, 'mm'), origen: 'escrito' }), diseno }], cliente: {}, cambios: [], falta: [], avisos: [], ficha: { accion: 'nuevo', muebles: [{ ...mueble('librero', { ...dato('ancho', 900, 'mm'), origen: 'escrito' }), diseno }], cambios: [], falta: [], cliente: {} } })
  rec('24 foto: el mueble llega ya en piezas', (await h.form())?.base?.key === 'disenador' && (await h.form()).base.design.revisa?.length > 0, JSON.stringify((await h.form())?.base?.design?.revisa)); await h.shot('24-foto')
  await p.locator('a.btn.sale[aria-label="Enviar por WhatsApp"]').filter({ visible: true }).first().click(); await p.waitForTimeout(500)
  rec('24 foto: antes de mandarla avisa lo que falta', /Falta confirmar/.test(avisos[0] ?? '') && (await quotes(h)).length === 0, avisos[0])
  await al3D(h); rec('24 foto: el editor dice qué confirmar', (await p.locator('.d3-dudas li').count()) > 0, `${await p.locator('.d3-dudas li').count()}`); await h.shot('24-foto-3d')
  await p.locator('.d3-dudas').scrollIntoViewIfNeeded(); await h.shot('24-foto-dudas')
  await p.locator('.d3-dudas').getByRole('button', { name: /^Ver: No se ve/ }).first().click(); await p.waitForTimeout(1300); rec('24 foto: «Ver» lo elige', !!(await e.hoja()), await e.hoja()); await h.shot('24-foto-ver')
  await p.getByRole('button', { name: 'Listo' }).click()
  for (let i = 0; i < 9 && (await p.locator('.d3-dudas li').count()); i++) { await p.locator('.d3-dudas').getByRole('button', { name: /^Está bien/ }).first().click(); await p.waitForTimeout(250) }
  rec('24 foto: confirmado, ya no pide nada', !(await p.locator('.d3-dudas').count()))
  await p.locator('.d3-barra .btn.primary, .d3-barra .btn.sale').first().click(); await p.waitForTimeout(1500)
  rec('24 foto: regresa sin pendientes', (await h.path()) === '/cotizador' && !(await h.form()).base.design.revisa, await h.price())
})
await run('24-crear', async (h) => {
  const { p } = h
  await h.photo(foto('buro', { ancho: 500 }))
  // Una cotización de antes: el clóset solo por metro.
  await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('houselite-cotizador-') && !/buzon|apartado/.test(x)), d = JSON.parse(localStorage.getItem(k)); d.f = { ...d.f, type: 'closet', q: '2', xmat: '0', xhrs: '0' }; d.byMed = false; delete d.med; delete d.base; delete d.form; delete d.tira; window.__d = [k, JSON.stringify(d)] })
  await p.addInitScript(([k, d]) => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem(k, d) } }, await p.evaluate(() => window.__d))
  await p.goto(`${BASE}/cotizador`); await p.waitForTimeout(2500); await h.shot('24-crear')
  // Ya guardada así, también se abre en 3D desde su cotización.
  await h.save(); const g = (await quotes(h)).at(-1), e = ed(h), esta = async () => (await quotes(h)).find((x) => x.id === g.id)
  await h.go(`/cotizaciones/${g.id}`); await p.locator(`a[href*="/disenar?q=${g.id}"]`).first().scrollIntoViewIfNeeded(); await h.shot('24-guardada-boton')
  await p.locator(`a[href*="/disenar?q=${g.id}"]`).first().click(); await p.waitForTimeout(1500); await h.shot('24-guardada-ofrece')
  rec('24 guardada por metro: dice que se armó nuevo y no escribe', /se armó nuevo/.test(await p.locator('main').innerText()) && JSON.stringify(await esta()) === JSON.stringify(g))
  await p.getByRole('button', { name: 'Pasarlo a piezas y editar' }).click(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); await e.pon('Ancho del mueble', 210); await p.waitForTimeout(900); await h.shot('24-guardada-3d')
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(400); await h.shot('24-guardada-revisa'); const vale = cents(await p.locator('.d3-revisar .d3-precios strong').nth(1).innerText())
  await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2000)
  const g1 = await esta(); rec('24 guardada por metro: queda en piezas y con el precio que dijo', g1.quoter.type === 'otro' && g1.quoter.base?.values?.ancho === 2100 && g1.totalCents === vale, `${g.totalCents} → ${g1.totalCents} / ${vale}`)
  await p.evaluate(() => { sessionStorage.removeItem('x') }); await p.goto(`${BASE}/cotizador`); await p.waitForTimeout(2500)
  const b = p.getByRole('button', { name: 'Crear su 3D' }).filter({ visible: true }).first(); rec('24 lo cotizado por metro ofrece crear su 3D', (await b.count()) > 0, await h.what())
  const antes = await h.price(); await b.click(); await p.getByRole('group', { name: 'Crear su 3D' }).scrollIntoViewIfNeeded(); await h.shot('24-crear-aviso')
  rec('24 crear: primero avisa y no cambia nada', !(await h.form()).base && (await h.price()) === antes, await p.getByRole('group', { name: 'Crear su 3D' }).innerText().then((t) => t.replace(/\s+/g, ' ')))
  await p.getByRole('button', { name: 'Ponerlo en 3D' }).click(); await p.waitForTimeout(900)
  rec('24 crear: queda en piezas y al mismo precio por metro', (await h.form())?.base?.key === 'disenador' && (await h.price()) === antes, `${antes} → ${await h.price()} · ${await h.tira()}`); await h.shot('24-crear-listo')
  await al3D(h); await h.shot('24-crear-3d')
})
// Llevar piezas con el dedo (toques de verdad) y por nombre.
const dedo = async (h) => {
  const { p } = h, cdp = await p.context().newCDPSession(p), manda = (type, ...ps) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map(([x, y], id) => ({ x, y, id })) })
  const lienzo = () => p.locator('.d3-escena canvas').boundingBox(), hud = async () => ((await p.locator('.hud-3d').count()) ? p.locator('.hud-3d').innerText() : ''), en = async (fx, fy) => { const b = await lienzo(); return [b.x + b.width * fx, b.y + b.height * fy] }
  let ya
  const d = {
    hud, manda, en,
    baja: async (fx, fy, ms = 420) => { ya = await en(fx, fy); await manda('touchStart', ya); await p.waitForTimeout(ms) },
    va: async (fx, fy, pasos = 4) => { const [x, y] = await en(fx, fy), [x0, y0] = ya; for (let i = 1; i <= pasos; i++) await manda('touchMove', [x0 + ((x - x0) * i) / pasos, y0 + ((y - y0) * i) / pasos]); ya = [x, y]; await p.waitForTimeout(70) },
    suelta: async () => { await manda('touchEnd'); await p.waitForTimeout(700) },
    segundo: async () => { await manda('touchStart', ya, [ya[0] + 60, ya[1] + 40]); await p.waitForTimeout(300); await manda('touchEnd'); await p.waitForTimeout(400) },
    /** Deja presionado por el mueble hasta levantar lo que se busca. */
    toma: async (re, xs = [0.2, 0.9], ys = [0.15, 0.9]) => { for (let y = ys[1]; y > ys[0]; y -= 0.06) for (let x = xs[0]; x < xs[1]; x += 0.07) { await d.baja(x, y); for (let i = 0; i < 6 && !(await hud()); i++) await p.waitForTimeout(60); if (re.test(await hud())) return [x, y]; await manda('touchCancel'); await p.waitForTimeout(60) } throw new Error(`no se levantó ${re}`) },
    /** Lleva lo levantado hasta que el letrero diga ese lugar. */
    hasta: async (re, xs = [0.1, 0.95], ys = [0.08, 0.92]) => { for (let y = ys[0]; y < ys[1]; y += 0.06) for (let x = xs[0]; x < xs[1]; x += 0.06) { await d.va(x, y); if (!re.test(await hud())) continue; await p.waitForTimeout(250); if (re.test(await hud())) return hud() } throw new Error(`no hay lugar ${re}`) },
  }
  return d
}
const modelo = async ({ p }, n) => { await p.locator('.mod-card', { hasText: n }).first().click(); await p.waitForTimeout(900); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500) }
const TACTIL = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const cols = (d) => (d.design.root.kind === 'split' && d.design.root.dir === 'col' ? d.design.root.parts : [d.design.root]).map((c) => hojas(c).flatMap((x) => [x, ...(x.dentro ? hojas(x.dentro) : [])]).map((x) => `${x.fill}${x.fill === 'cajones' || x.fill === 'repisas' ? x.n : ''}`).join('+')).join(' | ')
await run('25-llevar', async (h) => {
  const { p } = h, e = ed(h), d = await dedo(h), ve = async () => cols(await e.diseno())
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500)
  rec('25 la pista sale una vez', /Deja presionada/.test(await d.hud()), await d.hud()); await h.shot('25-pista')
  await modelo(h, 'Closet con cajonera')
  const c0 = await ve(), precio = async () => cents(await p.getByRole('status', { name: 'Precio' }).innerText()), p0 = await precio(), crudo = JSON.stringify((await e.diseno()).design)
  await d.toma(/Este cajón/); rec('25 al dejar presionado se levanta el cajón y ya no sale la pista', /Este cajón/.test(await d.hud()), await d.hud()); await h.shot('25-levanta')
  const l = await d.hasta(/caj.*columna 3|(Abajo|Todo).*columna 3/i); await h.shot('25-lleva'); rec('25 mientras se lleva no cambia nada', (await ve()) === c0, l)
  await d.suelta(); const c1 = await ve(); rec('25 el cajón pasó a otra columna', c1 !== c0 && c1.split(' | ')[2] !== c0.split(' | ')[2], `${c0} → ${c1} · ${l}`); await h.shot('25-suelta'); await p.waitForTimeout(400)
  rec('25 queda elegido', /ajón/.test(await e.hoja() ?? ''), await e.hoja())
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300)
  rec('25 un solo «Deshacer» lo regresa, con su precio', JSON.stringify((await e.diseno()).design) === crudo && (await precio()) === p0, `${p0} / ${await precio()}`)
  if (await p.locator('.pz-hoja').count()) await p.getByRole('button', { name: 'Listo' }).click()
  await d.toma(/Este cajón/); await d.va(0.02, 0.02); const fuera = await d.hud(); await h.shot('25-fuera'); await d.suelta(); rec('25 soltar fuera no cambia nada', JSON.stringify((await e.diseno()).design) === crudo, fuera)
  const [x, y] = await d.toma(/Este cajón/); await d.hasta(/columna 3/); await d.segundo(); rec('25 otro dedo lo cancela', JSON.stringify((await e.diseno()).design) === crudo && !(await d.hud()), await d.hud())
  await d.baja(x, y); await d.hasta(/columna 3/); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await d.suelta(); rec('25 Escape lo cancela', JSON.stringify((await e.diseno()).design) === crudo)
  // Rápido, sin dejar presionado, sigue girando la vista.
  const foto = () => p.locator('.d3-escena canvas').screenshot().then((b) => b.toString('base64')), f0 = await foto(); await d.baja(x, y, 20); await d.va(x + 0.25, y); const h1 = await d.hud(); await d.suelta(); rec('25 mover rápido gira y no levanta nada', !h1 && (await foto()) !== f0 && JSON.stringify((await e.diseno()).design) === crudo); await h.shot('25-gira')
  await p.getByRole('button', { name: 'Centrar el mueble' }).click(); await p.waitForTimeout(600)
  // El cajón elegido: rápido cambia su alto; presionado, se lleva.
  const cx = 0.47, cy = 0.7
  await d.baja(cx, cy, 60); await d.suelta(); await p.waitForTimeout(500); rec('25 un toque corto lo elige', /ajón/.test(await e.hoja() ?? ''), await e.hoja())
  await p.waitForTimeout(3000) // sin tarjeta de video la escena tarda en quedarse quieta y un jalón rápido llegaría tarde
  await d.baja(cx, cy, 20); await d.va(cx, cy - 0.12, 2); const alto = await d.hud(); await d.suelta(); rec('25 elegido, jalarlo rápido cambia su alto', /Cajón de/.test(alto) && JSON.stringify((await e.diseno()).design) !== crudo && (await ve()) === c0, alto)
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300)
  // Por nombre, sin gesto.
  await e.pieza('Cajón'); await p.getByRole('button', { name: 'Mover a otro lado' }).click(); await p.waitForTimeout(300); await h.shot('25-mover'); rec('25 la lista se alcanza con el dedo', !(await e.chicos()), await e.chicos())
  await p.locator('.pz-hoja .pz-lista button').filter({ hasText: 'columna 3' }).first().click(); await p.waitForTimeout(700); rec('25 con el botón también se mueve', (await ve()).split(' | ')[2] !== c0.split(' | ')[2], await ve()); await h.shot('25-movido')
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300)
  await e.pieza('Cajón'); await p.locator('.pz-hoja').getByRole('button', { name: /^Mover los \d cajones/ }).click(); await p.waitForTimeout(300); await h.shot('25-grupo')
  await p.locator('.pz-hoja .pz-lista button').filter({ hasText: 'columna 3' }).first().click(); await p.waitForTimeout(700); rec('25 se mueven todos los cajones', /cajones/.test((await ve()).split(' | ')[2]), await ve())
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300); if (await p.locator('.pz-hoja').count()) await p.getByRole('button', { name: 'Listo' }).click()
  // Una repisa.
  await d.toma(/Esta repisa/); const lr = await d.hasta(/^(?!Queda|Aquí estaba).*columna/); await h.shot('25-repisa'); await d.suelta(); rec('25 la repisa se lleva', JSON.stringify((await e.diseno()).design) !== crudo, `${lr} · ${await ve()}`)
}, TACTIL)
await run('25-puertas', async (h) => {
  const { p } = h, e = ed(h), d = await dedo(h), ve = async () => cols(await e.diseno())
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  await modelo(h, 'Mueble de TV'); const c0 = await ve()
  await d.toma(/Las? puertas?/); const l = await d.hasta(/Tapar|Cambiar/); await h.shot('25-puerta'); await d.suelta(); rec('25 la puerta se lleva a tapar otro espacio', (await ve()) !== c0, `${l} · ${c0} → ${await ve()}`); await h.shot('25-puerta-puesta')
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300); if (await p.locator('.pz-hoja').count()) await p.getByRole('button', { name: 'Listo' }).click()
  // Un cajón, atrás de las puertas: se abren mientras se lleva y quedan abiertas para verlo.
  await d.toma(/Este cajón|Esta repisa|Este tubo/); const li = await d.hasta(/atrás de la puerta/); await h.shot('25-adentro'); await d.suelta(); await h.shot('25-adentro-puesto')
  rec('25 cabe atrás de las puertas y quedan abiertas', (await ve()) !== c0 && (await p.getByRole('button', { name: 'Cerrar puertas y cajones' }).count()) === 1, `${li} · ${await ve()}`)
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300)
  // La columna completa: se escoge en la hoja y se arrastra o se toca su lugar verde.
  await e.pieza('Puerta'); await p.getByRole('button', { name: 'Mover a otro lado' }).click(); await p.getByRole('button', { name: 'Toda la columna' }).click(); await p.waitForTimeout(300); await h.shot('25-columna')
  await d.toma(/^Suelta en/, [0.24, 0.3], [0.5, 0.75]); const lc = await d.hasta(/^Lugar \d/); await h.shot('25-columna-lleva'); await d.suelta(); rec('25 la columna cambia de lugar', (await ve()) !== c0 && (await ve()).split(' | ').sort().join() === c0.split(' | ').sort().join(), `${lc} · ${c0} → ${await ve()}`)
}, TACTIL)
// Un clóset de dos torres: la torre completa se cambia por la otra; por la cara de adentro se toma lo de su espacio.
await run('25-torres', async (h) => {
  const { p } = h, e = ed(h), d = await dedo(h), xs = async () => (await e.diseno()).design.cuerpos.map((c) => c.x).join()
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  await p.evaluate(async () => { const t = await import('/src/data/toDesign.ts'), b = await import('/src/data/bases.ts'), T = b.templateOf('closet'), o = b.defaultOpts({ esp: 15 }, T), r = t.toDesign({ key: 'closet', values: b.defaultValues(T), opts: o }), k = Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-')); localStorage.setItem(k, JSON.stringify({ state: r.base, color: 'Blanco' })) })
  await p.reload(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); const x0 = await xs()
  await d.toma(/^Torre 1, con todo/, [0.2, 0.9], [0.05, 0.95]); await h.shot('25-torre'); const l = await d.hasta(/Cambiar por Torre 2/); await h.shot('25-torre-lleva'); await d.suelta()
  rec('25 una torre se cambia por la otra', (await xs()) === x0.split(',').reverse().join(), `${x0} → ${await xs()} · ${l}`)
  await p.locator('.pz-hoja').getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(300); rec('25 y se deshace en un paso', (await xs()) === x0, await xs())
}, TACTIL)
await run('25-cotizacion', async (h) => {
  const { p } = h, e = ed(h), d = await dedo(h)
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  await modelo(h, 'Closet con cajonera'); await p.getByRole('textbox', { name: 'Cliente' }).fill('Lupita'); await p.getByRole('button', { name: 'Guardar directo como cotización' }).click(); await p.waitForTimeout(2500)
  const q0 = (await quotes(h)).at(-1), esta = async () => (await quotes(h)).find((x) => x.id === q0.id)
  await p.goto(`${BASE}/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500)
  await d.toma(/Este cajón/); const l = await d.hasta(/columna 3/); await d.suelta(); await p.waitForTimeout(900); rec('25 de una cotización: se lleva y no escribe nada', JSON.stringify(await esta()) === JSON.stringify(q0) && /Antes \$|Precio/.test(await e.barra()), `${l} · ${await e.barra()}`)
  await p.getByRole('button', { name: 'Listo' }).click(); await p.waitForTimeout(300)
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(500); const t = await p.locator('.d3-revisar').innerText(); rec('25 al guardar dice qué pasó de un lado a otro', /Cajón: pasó de la columna \d a la columna 3/.test(t), t.replace(/\s+/g, ' ').slice(0, 220)); await h.shot('25-revisar')
  const vale = cents(await p.locator('.d3-revisar .d3-precios strong').nth(1).innerText()); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2200)
  const q1 = await esta(); rec('25 guardada con el precio que dijo', q1.totalCents === vale && cols(q1.quoter.base) !== cols(q0.quoter.base), `${vale} / ${q1.totalCents} · ${cols(q1.quoter.base)}`)
  await p.goto(`${BASE}/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); await h.shot('25-reabierta')
  await d.toma(/Este cajón/); await d.hasta(/columna 1/); await d.suelta(); const quien = await e.hoja(); await p.getByRole('button', { name: 'Listo' }).click(); await p.waitForTimeout(300); rec('25 guardada y vuelta a abrir: se sigue llevando', (await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).isEnabled()) && /ajón/.test(quien ?? ''), quien)
}, TACTIL)
// ── Armar un mueble desde cero con «Agregar» ──
const armar = async (h) => {
  const { p } = h, e = ed(h), d = await dedo(h), hoja = p.locator('.pz-hoja')
  const a = {
    e, d, hoja, precio: async () => cents(await p.getByRole('status', { name: 'Precio' }).innerText()), agua: (n) => p.waitForTimeout(n),
    cero: async (w, al, f) => { await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200); await p.getByRole('button', { name: 'Empezar de cero' }).tap(); const c = p.getByRole('dialog', { name: 'Empezar de cero' }); await c.waitFor(); for (const [n, v] of [['Ancho', w], ['Alto', al], ['Fondo', f]]) await c.getByRole('textbox', { name: n }).fill(String(v)); if (a.foto) await h.shot(a.foto); await c.getByRole('button', { name: 'Crear la caja' }).tap(); await p.waitForTimeout(1200) },
    abre: async (s) => { if (!(await p.getByRole('dialog', { name: 'Agregar', exact: true }).count())) await p.locator('.d3-escena').getByRole('button', { name: 'Agregar', exact: true }).tap(); await p.waitForTimeout(250); if (s) { await p.getByRole('group', { name: 'Secciones' }).getByRole('button', { name: s }).tap(); await p.waitForTimeout(350) } },
    carta: (n) => hoja.locator('.mod-card').filter({ has: p.getByText(n, { exact: true }) }).first(),
    toca: async (s, n) => { await a.abre(s); const c = a.carta(n); await c.evaluate((x) => x.scrollIntoView({ block: 'center' })); await c.tap(); await p.waitForTimeout(400) },
    en: async (fx, fy) => { const b = await p.locator('.d3-escena canvas').boundingBox(); await p.touchscreen.tap(b.x + b.width * fx, b.y + b.height * fy); await p.waitForTimeout(900) },
    /** Escogido qué, lo pone en el lugar de la lista que diga eso. */
    lista: async (re) => { await p.getByText('O escoge de la lista').tap(); await p.waitForTimeout(250); await hoja.locator('.pz-lista button').filter({ hasText: re }).first().tap(); await p.waitForTimeout(700) },
    /** Lo deja presionado en la hoja y lo lleva con el dedo hasta que el letrero diga ese lugar. */
    lleva: async (s, n, re, foto, xs, ys) => {
      await a.abre(s); const c = a.carta(n); await c.evaluate((x) => x.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); const b = await c.boundingBox(), l = await p.locator('.d3-escena canvas').boundingBox()
      await d.baja((b.x + b.width / 2 - l.x) / l.width, (b.y + b.height / 2 - l.y) / l.height, 480); for (let i = 0; i < 20 && !/llévalo/.test(await d.hud()); i++) await p.waitForTimeout(100); if (!/llévalo/.test(await d.hud())) throw new Error(`no se levantó ${n}: ${await d.hud()} ${await hoja.allInnerTexts()}`.replace(/\s+/g, ' '))
      const donde = await d.hasta(re, xs, ys); if (foto) { await p.waitForTimeout(250); await h.shot(foto) } await d.suelta(); await p.waitForTimeout(400); return donde
    },
    listo: async () => { if (await hoja.count()) { await hoja.getByRole('button', { name: /^(Listo|Cancelar)$/ }).tap(); await p.waitForTimeout(300) } },
    deshacer: async () => { await p.getByRole('button', { name: 'Deshacer' }).filter({ visible: true }).first().tap(); await p.waitForTimeout(250) },
    ks: async () => JSON.stringify((await e.diseno()).design).match(/"k":"[a-z_0-9]+"/g)?.map((x) => x.slice(5, -1)).sort().join() ?? '',
  }
  return a
}
await run('26-closet', async (h) => {
  const { p } = h, a = await armar(h), { e, d } = a, ve = async () => cols(await e.diseno())
  a.foto = '26-medidas'; await a.cero(180, 220, 60); const s0 = await e.diseno(), p0 = await a.precio().catch(() => 0)
  rec('26 empieza con una caja vacía de esas medidas y abre «Agregar»', s0.values.ancho === 1800 && s0.values.alto === 2200 && s0.values.fondo === 600 && (await ve()) === 'abierto' && (await p.getByRole('dialog', { name: 'Agregar', exact: true }).count()) === 1); await h.shot('26-cero')
  rec('26 todo se alcanza con el dedo', !(await e.chicos()), await e.chicos())
  // Una pared: se toca y queda donde se tocó; luego en cm.
  await a.toca('General', 'Pared vertical'); await h.shot('26-pared-donde'); await a.en(0.42, 0.5); const w = (await e.diseno()).design.root
  rec('26 la pared queda donde tocó, elegida y con sus medidas', w.kind === 'split' && w.dir === 'col' && w.sizes[0] > 400 && Math.abs(w.sizes[0] - 885) > 8 && /Pared vertical/.test(await e.hoja() ?? ''), `${w.sizes?.join()} · ${await e.hoja()}`); await h.shot('26-pared')
  await e.pon('Ancho a la izquierda', 80); rec('26 y se mide en cm', (await e.diseno()).design.root.sizes[0] === 800)
  // Con el dedo desde la hoja.
  const l1 = await a.lleva('Clóset', 'Tubo', /columna 1/, '26-lleva-tubo'); rec('26 llevar el tubo con el dedo', /^tubo \| /.test(await ve()), `${l1} · ${await ve()}`); await h.shot('26-tubo')
  const antes = JSON.stringify((await e.diseno()).design); await a.abre('General'); const c = a.carta('Repisa'), b = await c.boundingBox(), l = await p.locator('.d3-escena canvas').boundingBox()
  await d.baja((b.x + 40 - l.x) / l.width, (b.y + 40 - l.y) / l.height, 480); await d.va(0.5, 0.5); const en = await d.hud(); await d.va(0.5, 1.3); await d.suelta(); rec('26 soltarlo afuera del mueble no pone nada', JSON.stringify((await e.diseno()).design) === antes, en)
  // Mover el dedo de una vez recorre la lista, no levanta nada.
  await a.abre('Clóset'); const l0 = await p.locator('.pz-hoja .pz-cuerpo').evaluate((x) => x.scrollTop), k = await a.carta('Cajón').boundingBox(); await d.baja((k.x + 30 - l.x) / l.width, (k.y + 60 - l.y) / l.height, 30); await d.va((k.x + 30 - l.x) / l.width, (k.y - 60 - l.y) / l.height, 8); await d.suelta(); rec('26 deslizar recorre la lista', (await p.locator('.pz-hoja .pz-cuerpo').evaluate((x) => x.scrollTop)) > l0 && JSON.stringify((await e.diseno()).design) === antes)
  const l2 = await a.lleva('General', 'Pared horizontal', /^Arriba \d.*abajo \d/, '26-lleva-pared', [0.62, 0.8], [0.4, 0.6]); const c2 = (await e.diseno()).design.root.parts[1]; rec('26 la pared horizontal va a la altura del dedo y dice cuánto queda', c2.kind === 'split' && c2.dir === 'row', `${l2} · ${c2.sizes?.join()}`)
  await a.toca('General', '3 cajones'); await a.lista(/columna 2/); await h.shot('26-cajones'); rec('26 los 3 cajones quedan en la columna 2', /cajones3/.test(await ve()), await ve())
  // Otra igual, varias veces.
  await a.toca('General', 'Repisa'); await a.lista(/columna 1/); const una = await ve(); await p.getByRole('button', { name: 'Poner otro igual' }).tap(); await p.waitForTimeout(400); await a.lista(/columna 1/); rec('26 «Poner otro igual» repite', (await ve()) !== una && /Repisa/.test(await e.hoja() ?? ''), `${una} → ${await ve()}`)
  await a.toca('Clóset', 'Luz LED'); await a.lista(/columna 1/); await a.toca('Clóset', 'Percheros'); await h.shot('26-percheros-donde'); await a.lista(/./); await h.shot('26-percheros')
  rec('26 los accesorios quedan puestos', /luz/.test(await a.ks()) && /percheros/.test(await a.ks()), await a.ks())
  // Lo que no cabe sale apagado y dice por qué.
  await a.abre('Cocina'); await p.waitForTimeout(800); const no = a.carta('Tarja'); await no.evaluate((x) => x.scrollIntoView({ block: 'center' })); const gris = await no.evaluate((x) => x.classList.contains('ag-no')); await no.tap(); await p.waitForTimeout(300); const porque = await p.locator('.pz-hoja .notice').innerText(); rec('26 lo que no cabe sale apagado y dice por qué', gris && /cubierta/.test(porque), porque); await h.shot('26-no-cabe')
  // Una puerta desde su espacio.
  await a.listo(); const lleno = JSON.stringify((await e.diseno()).design)
  await a.deshacer(); rec('26 deshacer quita lo último', !/percheros/.test(await a.ks()) && /luz/.test(await a.ks()), await a.ks()); await p.getByRole('button', { name: 'Rehacer' }).filter({ visible: true }).first().tap(); await p.waitForTimeout(300); rec('26 rehacer lo regresa igual', JSON.stringify((await e.diseno()).design) === lleno)
  const pv = await a.precio(); rec('26 el precio sube con lo que lleva', pv > p0, `${p0} → ${pv}`)
  // A cotización, de vuelta al 3D, a obra, al taller y a la compra.
  await p.getByRole('textbox', { name: 'Cliente' }).fill('Lupita'); await p.getByRole('button', { name: 'Guardar directo como cotización' }).click(); await p.waitForTimeout(2500); const q0 = (await quotes(h)).at(-1), esta = async () => (await quotes(h)).find((x) => x.id === q0.id)
  rec('26 la cotización sale al precio que se veía y con su mueble', q0.totalCents === pv && JSON.stringify(q0.quoter.base.design.root) === JSON.stringify(JSON.parse(lleno).root), `${pv} / ${q0.totalCents}`); await h.shot('26-cotizacion')
  await p.goto(`${BASE}/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500)
  await a.toca('Clóset', 'Corbatero'); await a.lista(/columna 1/); await p.waitForTimeout(900); rec('26 en la cotización también se agrega y no escribe nada', JSON.stringify(await esta()) === JSON.stringify(q0) && /Antes \$/.test(await e.barra()), await e.barra()); await h.shot('26-cot-agrega')
  await a.listo(); await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).tap(); await p.waitForTimeout(500); await h.shot('26-cot-revisa'); const vale = cents(await p.locator('.d3-revisar .d3-precios strong').nth(1).innerText()); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2200)
  const q1 = await esta(); rec('26 guardada con el precio que dijo y su corbatero', q1.totalCents === vale && q1.totalCents > q0.totalCents && /corbatero/.test(JSON.stringify(q1.quoter.base)), `${q0.totalCents} → ${q1.totalCents} / ${vale}`)
  await h.go(`/cotizaciones/${q0.id}`); await p.locator('summary').filter({ hasText: /^Más opciones$/ }).click(); await p.getByRole('button', { name: /^Pasar a obra/ }).first().click(); await p.waitForTimeout(1800)
  await h.go(`/disenar?q=${q0.id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200); await a.toca('Más', 'Contacto'); await a.lista(/columna 1/); await p.waitForTimeout(1200)
  rec('26 en obra: el precio acordado no se mueve', /Precio acordado/.test(await e.barra()) && cents((await e.barra()).match(/\$[\d,.]+/)[0]) === q1.totalCents, await e.barra()); await a.listo()
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).tap(); await p.waitForTimeout(500); await h.shot('26-obra-revisa'); await p.getByRole('button', { name: 'Guardar el cambio' }).click(); await p.waitForTimeout(2500); const q2 = await esta()
  rec('26 en obra: guardó el contacto al mismo precio', q2.totalCents === q1.totalCents && /contacto/.test(JSON.stringify(q2.quoter.base)), `${q1.totalCents} / ${q2.totalCents}`)
  await h.go(`/taller/${q0.id}?p=1`); await p.waitForTimeout(1500); await h.shot('26-taller'); const n = await p.evaluate(async (q) => { const b = await import('/src/data/bases.ts'), k = await import('/src/data/quoter.ts'), r = b.calcBase(q.quoter.base, k.DEFAULT_CONFIG); return { pz: r.built.pieces.reduce((s, x) => s + x.q, 0), nombres: [...new Set(r.built.pieces.map((x) => x.n))] } }, q2), pz = q2.job.pieces ?? []
  rec('26 el taller corta las mismas piezas que el 3D', !pz.length || pz.reduce((s, x) => s + x.q, 0) === n.pz, `${pz.reduce((s, x) => s + x.q, 0)} / ${n.pz} · ${n.nombres.join()}`)
  await h.go(`/taller/${q0.id}`); await p.waitForTimeout(1200); await p.getByRole('tab', { name: 'Armado' }).or(p.getByRole('button', { name: 'Armado', exact: true })).first().tap(); await p.waitForTimeout(600); await p.getByText('Accesorios', { exact: true }).first().scrollIntoViewIfNeeded().catch(() => undefined); const ta = await p.locator('main').evaluate((x) => x.textContent); rec('26 el armado dice qué accesorios lleva', /Accesorios/.test(ta) && /Contacto/.test(ta) && /electricista/.test(ta)); await h.shot('26-armado')
  await h.go('/material-necesario'); await p.waitForTimeout(2500); const m = await p.locator('main').innerText(); rec('26 «Qué comprar» lleva los accesorios', /Contacto/.test(m) && /Corbatero/.test(m) && /Gancho para colgar/.test(m) && /LED/.test(m), m.replace(/\s+/g, ' ').slice(0, 700)); await h.shot('26-comprar')
}, TACTIL)
await run('27-empotrado', async (h) => {
  const { p } = h, a = await armar(h), { e } = a, L = () => p.evaluate(async () => { const b = await import('/src/data/bases.ts'), s = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-')))).state; return b.acomodoDe(s).pieces.map((x) => x.n) })
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200); await p.getByRole('button', { name: 'Empezar de cero' }).tap()
  const c = p.getByRole('dialog', { name: 'Empezar de cero' }); await c.getByLabel('Es un clóset empotrado en la pared').check(); await p.waitForTimeout(200); await h.shot('27-cero'); await c.getByRole('button', { name: 'Crear el marco' }).tap(); await p.waitForTimeout(900)
  rec('27 de cero sale solo el marco', (await L()).join() === 'Marco de lado,Marco de arriba', (await L()).join()); await h.shot('27-marco')
  await a.toca('Clóset', 'Maletero'); await a.toca('General', 'Pared vertical'); await a.en(0.5, 0.6); await a.toca('Clóset', 'Tubo'); await a.lista(/columna 1/); await a.toca('General', '3 cajones'); await a.lista(/columna 2/); await a.listo(); await h.shot('27-lleno')
  const pz = await L(); rec('27 lleva costado donde van los cajones y nada de laterales', pz.includes('Costado contra el muro') && !pz.some((n) => /^(Lateral|Techo|Base|Fondo)(?! de caj)/.test(n)), pz.join())
  await p.locator('.d3-medidas').scrollIntoViewIfNeeded(); await h.shot('27-medidas'); const chicos = await e.chicos(); rec('27 todo se alcanza con el dedo', !chicos, chicos)
  const p1 = await a.precio(); await p.getByRole('textbox', { name: /^Ancho del marco/ }).fill('10'); await p.getByRole('textbox', { name: /^Ancho del marco/ }).press('Enter'); await p.waitForTimeout(600); rec('27 el ancho del marco se cambia y vale lo mismo', (await e.diseno()).design.empotrado.marco === 100 && (await a.precio()) === p1, `${p1} → ${await a.precio()}`)
  await p.getByLabel(/^Clóset empotrado/).uncheck(); await p.waitForTimeout(700); rec('27 se quita y regresa la caja', (await L()).includes('Lateral'), (await L()).join()); await p.getByLabel(/^Clóset empotrado/).check(); await p.waitForTimeout(700)
  await a.toca('Clóset', 'Puertas corredizas'); await h.shot('27-corr-donde'); await p.locator('.pz-hoja .pz-cuerpo > button').first().tap(); await p.waitForTimeout(900); await a.listo(); await h.shot('27-corredizas'); rec('27 con corredizas', (await L()).includes('Hoja corrediza'), (await L()).join())
}, TACTIL)
await run('30-closet-casa', async (h) => {
  const { p } = h, a = await armar(h), L = () => p.evaluate(async () => { const b = await import('/src/data/bases.ts'), s = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-')))).state, l = b.acomodoDe(s), q = (k) => l.boxes.filter((x) => x.ref?.part === k); return { p: q('puerta').map((x) => Math.round(x.y + x.h)), f: q('fijo').length, c: l.cajones, t: q('tubo').length, ancho: Math.round(q('cajon')[0]?.w) } })
  const bien = (x) => x.p.length === 3 && new Set(x.p).size === 1 && x.f === 1 && x.c === 3 && x.t === 2 && x.ancho > 455 && x.ancho < 502
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); await h.shot('30-de-entrada')
  await p.locator('.mod-card').first().tap(); await p.waitForTimeout(1200); const x = await L(); rec('30 el diseñador empieza con el clóset de la casa', bien(x), JSON.stringify(x)); await h.shot('30-modelo')
  const w = p.getByRole('textbox', { name: /^Ancho del mueble/ }).first(); await w.fill('180'); await w.press('Enter'); await p.waitForTimeout(800); const y = await L(); rec('30 más ancho: la cajonera sigue de 50 y el fijo corrido', bien(y), JSON.stringify(y)); await h.shot('30-ancho')
  await abiertas(h); await h.shot('30-abierto'); void a
  await h.go('/cotizador'); await elige(h, 'closet'); await p.waitForTimeout(700); await h.shot('30-medidas'); const lg = p.getByRole('textbox', { name: /^Largo/ }).first(); await lg.fill('240'); await lg.press('Tab'); await p.waitForTimeout(500); const md = await h.form(); rec('30 por medidas, más largo agrega puertas y sigue el modelo', md.med?.largo === 240 && md.med.puertas === 5, JSON.stringify(md.med)); await h.shot('30-largo'); await p.locator('.cot-dibujo, .sketch, svg.sketch').first().scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => undefined); await h.shot('30-dibujo')
  const crea = p.getByRole('button', { name: /Crear su 3D/ }).filter({ visible: true }).first(); await crea.scrollIntoViewIfNeeded(); await crea.click(); await p.waitForTimeout(900); await h.shot('30-crear')
}, TACTIL)
// Las reglas del taller: por dentro al ras de entrada, se cambia por mueble y la caja del cajón se puede ajustar.
await run('31-al-ras', async (h) => {
  const { p } = h, a = await armar(h), { e } = a
  await a.cero(100, 90, 45); await a.toca('General', '3 cajones'); await a.en(0.5, 0.5); await h.shot('31-cajones')
  const caja = p.getByRole('textbox', { name: /^Largo de la caja/ }).first(); await caja.scrollIntoViewIfNeeded(); rec('31 la caja del cajón sale 5 cm menos que el fondo', (await caja.inputValue()) === '40', await caja.inputValue()); await h.shot('31-caja')
  await caja.fill('35'); await caja.press('Enter'); await p.waitForTimeout(500); rec('31 y se puede cambiar', JSON.stringify((await e.diseno()).design).includes('"caja":{"l":350}')); await a.listo()
  const f = p.getByLabel(/^Puertas y cajones/).first(); await f.scrollIntoViewIfNeeded(); await h.shot('31-medidas'); rec('31 empieza por dentro y a tope', (await e.diseno()).design.frentes === 'dentro' && (await e.diseno()).design.aTope === true)
  await f.selectOption({ label: 'Por fuera, tapan el canto' }); await p.waitForTimeout(500); rec('31 se cambia a por fuera', (await e.diseno()).design.frentes === 'fuera'); const chicos = await e.chicos(); rec('31 todo se alcanza con el dedo', !chicos, chicos)
  await h.go('/cotizador'); await elige(h, 'comoda'); await p.getByText('Más opciones').filter({ visible: true }).first().click(); const o = p.getByLabel('Puertas y cajones').filter({ visible: true }).first(); await o.scrollIntoViewIfNeeded(); await h.shot('31-opciones'); await o.selectOption('fuera'); await p.waitForTimeout(400); rec('31 en el Cotizador también', (await h.form()).base.opts.frentes === 'fuera')
}, TACTIL)
// Colores por pieza, el mueble en pantalla completa para el cliente y el enlace que se le manda.
await run('32-colores', async (h) => {
  const { p } = h, a = await armar(h), { e } = a, V = p.locator('.cliente-3d')
  await a.cero(100, 90, 45); await a.toca('General', 'Pared vertical'); await a.en(0.5, 0.5); await a.listo(); await a.toca('General', '3 cajones'); await a.lista(/columna 1/); await a.listo(); await a.toca('General', 'Puerta'); await a.lista(/columna 2/); await h.shot('32-tapa')
  const p1 = await a.precio(), g = p.getByRole('group', { name: 'Color de la pieza' }), dentro = p.getByRole('group', { name: 'Color del cajón por dentro' })
  await a.listo(); await e.pieza('Puerta'); await g.scrollIntoViewIfNeeded(); await h.shot('32-puerta'); rec('32 la puerta dice cuántas bisagras lleva', /Lleva 2 bisagras/.test(await p.locator('.pz-hoja').innerText()))
  await g.getByRole('button', { name: 'Negro' }).tap(); await p.waitForTimeout(500); rec('32 una pieza lleva su color', /"n":"Negro"/.test(JSON.stringify((await e.diseno()).design)) && (await a.precio()) === p1, `${p1} → ${await a.precio()}`)
  await a.listo(); await e.pieza('Cajón 1'); await dentro.scrollIntoViewIfNeeded(); await h.shot('32-cajon'); await dentro.getByRole('button', { name: 'Nogal' }).tap(); await p.waitForTimeout(400); await a.listo()
  await p.getByText('Otro color en puertas, cajones o repisas').tap(); await p.getByRole('group', { name: 'Qué parte se pinta' }).getByRole('button', { name: 'Puertas y tapas' }).tap(); await p.getByRole('group', { name: /^Color: puertas/ }).getByRole('button', { name: 'Nogal' }).tap(); await p.waitForTimeout(500); await h.shot('32-grupos')
  const chicos = await e.chicos(); rec('32 todo se alcanza con el dedo', !chicos, chicos); await p.locator('.d3-escena').scrollIntoViewIfNeeded(); await h.shot('32-pintado')
  await p.getByRole('button', { name: 'Enseñar al cliente en pantalla completa' }).tap(); await V.locator('canvas').waitFor(); await p.waitForTimeout(1200); await h.shot('32-cliente'); rec('32 al cliente no se le enseña dinero', !/\$|costo|precio/i.test(await V.innerText()), await V.innerText())
  const c = await V.locator('canvas').boundingBox(), ab = () => V.getByRole('button', { name: 'Cerrar todo' }).count()
  await p.touchscreen.tap(c.x + c.width * 0.33, c.y + c.height * 0.55); await p.waitForTimeout(900); rec('32 al tocar se abre uno', (await ab()) === 1); await h.shot('32-uno')
  if (await ab()) await V.getByRole('button', { name: 'Cerrar todo' }).tap(); await p.waitForTimeout(900); await V.getByRole('button', { name: 'Abrir todo' }).tap(); await p.waitForTimeout(1200); await h.shot('32-todo')
  await V.getByRole('button', { name: 'Colores' }).tap(); await V.getByRole('button', { name: 'Divisiones y repisas' }).tap(); await V.getByRole('button', { name: 'Gris', exact: false }).first().tap(); await p.waitForTimeout(500); await h.shot('32-cliente-color'); await V.getByRole('button', { name: 'Dejar estos colores' }).tap(); await p.waitForTimeout(600); rec('32 deja los colores que escogió', !!(await e.diseno()).design.tonos.dentro && !(await V.count()))
  // De la cotización guardada.
  await p.getByLabel('Cliente', { exact: true }).fill('Ana'); await p.getByRole('button', { name: 'Guardar directo como cotización' }).tap(); await p.waitForURL(/cotizaciones\/./); await p.waitForTimeout(1200); const id = (await h.path()).split('/').pop()
  await h.go(`/presentar/${id}`); await p.locator('.present-3d button').first().scrollIntoViewIfNeeded(); await h.shot('32-presentar'); await p.locator('.present-3d button').first().tap(); await V.locator('canvas').waitFor(); await p.waitForTimeout(1200); await h.shot('32-de-cotizacion'); await p.goBack(); await p.waitForTimeout(500); rec('32 «Atrás» cierra el 3D y sigue en la presentación', !(await V.count()) && /presentar/.test(await h.path()), await h.path())
  const v = await p.evaluate(async (i) => { const { db } = await import('/src/data/db.ts'); const q = await db.quote.get(i); return { v: q.view3d, hojas: q.quoter } }, id); rec('32 el 3D guardado lleva colores y cajas', v.v.tonos?.length >= 2 && v.v.boxes.some((b) => b.length >= 18), JSON.stringify(v.v.tonos)); const { writeFileSync } = await import('node:fs'); if (shots) writeFileSync(`${shots}/vista.json`, JSON.stringify(v.v))
}, TACTIL)
// De una foto al 3D en el diseñador: con sus colores y divisiones, la foto a la vista y lo que se le pida cambiar.
await run('33-foto-3d', async (h) => {
  const { p, S } = h, a = await armar(h), { e } = a, sec = p.locator('.foto-3d'), foto1 = { name: 'mueble.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }
  const esp = (mide, lleva, cuantos, x = {}) => ({ mide, lleva, cuantos, ...x }), dato = (campo, valor) => ({ campo, valor, unidad: 'cm', dicho: `${valor}`, origen: 'dicho' })
  const resp = (frentes, cajones) => ({ clase: 'mueble', key: 'credenza', values: {}, explanation: 'Una credenza.', assumptions: [], confidence: 'alta', ficha: { accion: 'nuevo', cambios: [], falta: [], cliente: {}, muebles: [{ clave: 'credenza', cantidad: 1, datos: [dato('ancho', 160), dato('alto', 80), dato('fondo', 40)], color: '', material: '', detalles: [], diseno: {
    acomodo: 'columnas', maletero: { mide: 0, puertas: 0 }, frente: { puertas: 0, corredizas: false }, base: { tipo: 'zoclo', mide: 8 }, cubierta: 'no', fondo: 'si', acabado: { cuerpo: 'Blanco #f1f0ec', frentes, cajones: '', dentro: '', fondo: '', jaladera: 'arco', estilo: 'liso' },
    partes: [{ mide: 35, espacios: [esp(100, 'puertas', 1, { adentro: 'repisas', atras: 1 })] }, { mide: 30, espacios: [esp(40, 'partido', 0, { partido: { en: 'columnas', espacios: [esp(50, 'abierto', 0), esp(50, 'abierto', 0)] } }), esp(60, 'cajones', cajones)] }, { mide: 35, espacios: [esp(100, 'puertas', 1, { adentro: 'repisas', atras: 1 })] }] } }] } })
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await sec.scrollIntoViewIfNeeded(); await h.shot('33-vacio')
  await sec.locator('input[type=file]').setInputFiles(foto1); await sec.locator('textarea').fill('de 1.60 de ancho'); S.furn = resp('Nogal #8a5a36', 2); await sec.getByRole('button', { name: 'Hacerlo en 3D' }).tap(); await sec.getByText(/Compáralo/).waitFor(); await p.waitForTimeout(900)
  const d = await e.diseno(), r = S.reqs.at(-1); rec('33 manda la foto con lo escrito y pide el reparto completo', r.diseno === 2 && r.images?.length === 1 && r.text === 'de 1.60 de ancho', JSON.stringify([r.diseno, r.text])); rec('33 queda con medidas, colores y jaladera', d.values.ancho === 1600 && d.design.tonos?.frentes?.n === 'Nogal' && d.design.jala?.k === 'arco', JSON.stringify([d.values, d.design.tonos, d.design.jala]))
  await h.shot('33-listo'); const chicos = await e.chicos(); rec('33 todo se alcanza con el dedo', !chicos, chicos); await p.locator('.d3-escena').scrollIntoViewIfNeeded(); await h.shot('33-3d')
  await sec.locator('textarea').fill('con 3 cajones y puertas negras'); S.furn = resp('Negro #2e2e2e', 3); await sec.getByRole('button', { name: 'Cambiarlo' }).tap(); await p.waitForTimeout(2500); const t = S.reqs.at(-1), x = await e.diseno(); rec('33 el cambio va con la foto y con lo de antes', t.images?.length === 1 && /1\.60[^]*3 cajones/.test(t.text) && x.design.tonos.frentes.n === 'Negro', t.text)
  await p.locator('.d3-escena').scrollIntoViewIfNeeded(); await h.shot('33-cambio'); await sec.scrollIntoViewIfNeeded(); await sec.getByRole('button', { name: 'Ver la foto 1 en grande' }).tap(); await p.waitForTimeout(300); await h.shot('33-grande'); await p.getByRole('button', { name: 'Cerrar la foto' }).tap(); await p.waitForTimeout(300)
  S.furn = { error: 'nada', message: 'No encontré ningún mueble.' }; await sec.locator('textarea').fill('otra cosa'); await sec.getByRole('button', { name: 'Cambiarlo' }).tap(); await p.waitForTimeout(1200); rec('33 si falla lo dice y no toca el mueble', /No encontré/.test(await sec.innerText()) && (await e.diseno()).design.tonos.frentes.n === 'Negro' && (await sec.locator('textarea').inputValue()) === 'otra cosa')
}, TACTIL)
await run('28-closet-precio', async (h) => {
  const { p } = h, card = p.locator('.closet-precio').filter({ visible: true }).first(), txt = async () => (await card.innerText()).replace(/\s+/g, ' ')
  await h.photo(foto('closet', { ancho: 2400, alto: 2700 })); await p.waitForTimeout(600)
  rec('28 clóset del catálogo: enseña los dos precios y cuál conviene', /Por metro.*\$.*Por material.*\$/.test(await txt()) && /conviene|casi igual/.test(await txt()), await txt())
  await card.scrollIntoViewIfNeeded(); await h.shot('28-dos')
  const m = await h.price(); await card.getByRole('button', { name: /^Por material/ }).click(); await p.waitForTimeout(500); const t = await h.price()
  rec('28 cobrar por material cambia el precio', m !== t && (await h.form()).base.opts.cobro === 'material', `${m} → ${t}`)
  await card.getByRole('button', { name: /^Por metro/ }).click(); await p.waitForTimeout(400); await card.getByLabel(/^Da más trabajo/).check(); await p.waitForTimeout(400)
  rec('28 más trabajo sube el de por metro', (await h.price()) !== m && (await h.form()).base.opts.dificil === true, `${m} → ${await h.price()}`)
  const b = p.getByRole('button', { name: 'Mejor maletero aparte' }).filter({ visible: true }).first(), f = await b.count(); if (f) { await b.scrollIntoViewIfNeeded(); await h.shot('28-fijo'); await b.click(); await p.waitForTimeout(500) }
  rec('28 pasa de 2.44: dice del fijo y ofrece el maletero aparte', f > 0 && (await h.form()).base.values.maletero === 2 && !/no cabe/i.test(await p.locator('main').innerText()), `${f}`); await h.shot('28-aparte')
  await al3D(h); await h.shot('28-3d'); await p.locator('.closet-precio').first().scrollIntoViewIfNeeded(); await h.shot('28-3d-precio')
  // Solo por metro y por medidas.
  await h.go('/cotizador'); await elige(h, 'closet'); await p.waitForTimeout(500); await h.shot('28-metro'); if (await card.count()) { await card.scrollIntoViewIfNeeded(); await h.shot('28-metro-precio') }
  // Un mueble de tarja de 50 de fondo avisa que no alcanza.
  await h.photo(foto('coc_fregadero', { ancho: 900, fondo: 500 })); await p.waitForTimeout(500); const w = p.getByText(/La tarja no alcanza/).filter({ visible: true }).first(); rec('28 tarja en mueble de 50: avisa', (await w.count()) > 0); if (await w.count()) await w.scrollIntoViewIfNeeded(); await h.shot('28-tarja')
})
await run('29-cajas', async (h) => {
  const { p } = h, a = await armar(h), { e } = a, d = async () => (await e.diseno()), hoja = p.getByRole('dialog', { name: 'Agregar una caja' })
  await a.cero(45, 76, 50); await a.toca('General', 'Pared horizontal'); await a.en(0.5, 0.5); await a.listo()
  const pon = async (n, v) => { const x = p.getByRole('textbox', { name: n }).filter({ visible: true }).first(); await x.fill(String(v)); await x.press('Enter'); await p.waitForTimeout(600) }
  await e.pieza('Pared horizontal').catch(() => undefined); await h.shot('29-hoja'); await a.listo()
  await p.locator('.d3-medidas').scrollIntoViewIfNeeded(); await pon(/^Fondo del mueble/, 150); rec('29 el fondo pasa de 1.20', (await d()).values.fondo === 1500, JSON.stringify((await d()).values)); await pon(/^Fondo del mueble/, 50)
  await a.toca('General', 'Caja'); await h.shot('29-caja'); rec('29 pregunta de qué lado y sus medidas', (await hoja.count()) === 1); await hoja.getByLabel('Ancho').fill('60'); await hoja.getByRole('button', { name: 'Agregar la caja' }).tap(); await p.waitForTimeout(1200); await h.shot('29-dos')
  const x = await d(); rec('29 quedan dos cajas pegadas', x.values.ancho === 1050 && x.design.cuerpos?.length === 2, JSON.stringify(x.values)); rec('29 la nueva queda elegida', (await e.hoja()) === 'Espacio', await e.hoja())
  await a.listo().catch(() => undefined); await p.getByText('Medidas de «Caja 1»').scrollIntoViewIfNeeded(); await p.getByText('Medidas de «Caja 1»').tap(); await p.waitForTimeout(300); await h.shot('29-medidas'); await pon(/^Ancho de «Caja 1»/, 90); const y = await d(); rec('29 una caja crece y la otra se recorre', y.values.ancho === 1500 && y.design.cuerpos[1].x === 900 && y.design.cuerpos[1].w === 600, JSON.stringify(y.values))
  await pon(/^Alto de «Caja 1»/, 200); rec('29 cada caja con su alto', (await d()).design.cuerpos.map((c) => c.h).join() === '2000,760', (await d()).design.cuerpos.map((c) => c.h).join()); await p.locator('.d3-escena').scrollIntoViewIfNeeded(); await h.shot('29-alta')
}, TACTIL)
// Cocina en 3D: abre por dentro, un color por grupo, por módulo y por pieza, y se enseña al cliente en pantalla completa.
await run('35-cocina-3d', async (h) => {
  const { p } = h, V = p.getByRole('dialog'), lee = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-cocina3d-')))).state.kitchen), lienzo = p.locator('.split-stage canvas'), ab = async () => (await V.getByRole('button', { name: /^(Abrir|Cerrar) todo$/ }).innerText()).trim()
  await h.go('/cocina-3d', 2500); await lienzo.waitFor(); await p.waitForTimeout(1200); await lienzo.scrollIntoViewIfNeeded(); await h.shot('35-cocina')
  await p.getByRole('button', { name: 'Abrir puertas y cajones' }).tap(); await p.waitForTimeout(1200); await lienzo.scrollIntoViewIfNeeded(); await h.shot('35-abierta'); await p.getByRole('button', { name: 'Cerrar puertas' }).tap()
  await p.getByText('Otro color arriba, abajo o por dentro').tap(); const g = p.getByRole('group', { name: 'Qué parte se pinta' }).first()
  await g.getByRole('button', { name: 'Puertas de abajo' }).tap(); await p.getByRole('group', { name: 'Color: puertas de abajo' }).getByRole('button', { name: 'Nogal' }).tap(); await p.waitForTimeout(500)
  rec('35 puertas de abajo de otro color', (await lee()).tonos?.abajo?.n === 'Nogal', JSON.stringify((await lee()).tonos)); await lienzo.scrollIntoViewIfNeeded(); await h.shot('35-dos-colores'); await g.scrollIntoViewIfNeeded(); await h.shot('35-colores')
  // Un módulo y una pieza.
  await p.locator('.kitchen-row').first().getByRole('button', { name: /^(Puertas|Fregadero)/ }).first().tap(); await p.waitForTimeout(400); await p.getByText('Color de este módulo').tap(); await p.waitForTimeout(300); await h.shot('35-modulo')
  await p.locator('.design-tools').getByRole('button', { name: 'Gris', exact: false }).first().tap(); await p.waitForTimeout(400); const k1 = await lee(); rec('35 un módulo de su color', k1.modules?.filter((m) => m.tonos?.todo).length === 1, JSON.stringify(k1.modules?.filter((m) => m.tonos)))
  await lienzo.scrollIntoViewIfNeeded(); const c = await lienzo.boundingBox(); let pieza = 0
  for (const [x, y] of [[0.45, 0.62], [0.4, 0.6], [0.5, 0.62], [0.35, 0.6], [0.45, 0.4]]) { for (let i = 0; i < 2 && !pieza; i++) { await p.touchscreen.tap(c.x + c.width * x, c.y + c.height * y); await p.waitForTimeout(350) } pieza = await p.getByRole('group', { name: 'Color de esta pieza' }).count(); if (pieza) break }
  rec('35 tocar dos veces deja pintar solo esa pieza', pieza === 1); await h.shot('35-pieza-3d'); if (pieza) { const f = p.getByRole('group', { name: 'Color de esta pieza' }); await f.scrollIntoViewIfNeeded(); await f.getByRole('button', { name: 'Negro' }).tap(); await p.waitForTimeout(400); await h.shot('35-pieza'); rec('35 la pieza quedó pintada', JSON.stringify(await lee()).includes('"piezas":[{"p"')) }
  // Enseñar al cliente.
  await p.getByRole('button', { name: 'Enseñar al cliente' }).tap(); await V.locator('canvas').waitFor(); await p.waitForTimeout(1500); await h.shot('35-cliente'); rec('35 sin precios', !/\$/.test(await V.innerText()))
  const v = await V.locator('canvas').boundingBox(); for (const [x, y] of [[0.4, 0.56], [0.5, 0.56], [0.45, 0.6], [0.35, 0.55]]) { await p.touchscreen.tap(v.x + v.width * x, v.y + v.height * y); await p.waitForTimeout(900); if ((await ab()) === 'Cerrar todo') break }
  rec('35 al tocar una puerta se abre', (await ab()) === 'Cerrar todo'); await h.shot('35-cliente-una'); await V.getByRole('button', { name: 'Cerrar todo' }).tap(); await p.waitForTimeout(800); await V.getByRole('button', { name: 'Abrir todo' }).tap(); await p.waitForTimeout(1200); await h.shot('35-cliente-todo')
  await V.getByRole('button', { name: 'Colores' }).tap(); await V.getByRole('button', { name: 'Puertas de arriba' }).tap(); await V.getByRole('button', { name: 'Nogal' }).tap(); await p.waitForTimeout(500); await h.shot('35-cliente-color'); await V.getByRole('button', { name: 'Dejar estos colores' }).tap(); await p.waitForTimeout(500); rec('35 se quedan los colores que escogió', (await lee()).tonos?.arriba?.n === 'Nogal')
  await p.getByRole('button', { name: 'Pasar al Cotizador' }).tap(); await p.waitForTimeout(1500); rec('35 llega al Cotizador con sus colores', !!(await h.form())?.base?.kitchen?.tonos?.arriba && /[1-9]/.test(await h.price()), await h.price())
}, TACTIL)
// Modo taller sencillo: qué toca, «Ya está», qué sigue y deshacer; sin dinero a la vista.
await run('36-taller', async (h) => {
  const { p } = h, F = p.locator('.facil'), job = async (id) => (await quotes(h)).find((q) => q.id === id).job, marcas = async (id, n) => Object.values((await job(id)).pieceState ?? {}).filter((x) => x >= n).length, ids = []
  for (const kind of ['cocina-3d', 'disenar']) { await h.go(`/${kind}`, 2500); await p.getByLabel('Cliente', { exact: true }).fill('Ana'); await p.getByRole('button', { name: 'Guardar directo como cotización' }).tap(); await p.waitForURL(/cotizaciones\/./); await p.waitForTimeout(900); ids.push((await h.path()).split('/').pop()); await p.locator('summary').filter({ hasText: /^Más opciones$/ }).tap(); await p.getByRole('button', { name: /^Pasar a obra/ }).first().tap(); await p.waitForTimeout(1500) }
  await h.go('/modo-taller', 1500); await F.waitFor(); await h.shot('36-inicio'); rec('36 dice qué toca', /Ahora toca\s*Cortar/.test(await F.innerText()), (await F.innerText()).slice(0, 80)); rec('36 sin dinero', !/\$\d/.test(await p.locator('main').innerText()))
  const id = (await p.locator('.workmode a[href^="/obras?abrir="]').count()) ? '' : ids[(await quotes(h)).findIndex((q) => q.title === undefined) + 0] ?? ids[0], cual = (await p.locator('.wm-card h1').innerText()), q = (await quotes(h)).find((x) => ids.includes(x.id) && x.title === cual) ?? (await quotes(h)).find((x) => x.id === id), yo = q.id
  await F.getByRole('button', { name: 'Empezar a cortar' }).tap(); await p.locator('.guiado').waitFor(); await h.shot('36-corte'); await p.locator('.guiado').getByRole('button', { name: 'Cerrar' }).tap()
  await F.getByRole('button', { name: 'Ya está todo cortado' }).tap(); await h.shot('36-seguro'); await F.getByRole('button', { name: 'Sí, todas' }).tap(); await p.waitForTimeout(1200)
  const total = await marcas(yo, 1); rec('36 quedan cortadas todas y brinca a pegar canto', total > 5 && /Ahora toca\s*Pegar canto/.test(await F.innerText()), `${total}`); await h.shot('36-canto')
  await F.getByRole('button', { name: 'Deshacer' }).tap(); await p.waitForTimeout(1000); rec('36 deshacer las regresa', (await marcas(yo, 1)) === 0 && /Ahora toca\s*Cortar/.test(await F.innerText()))
  await F.getByRole('button', { name: 'Ya está todo cortado' }).tap(); await F.getByRole('button', { name: 'Sí, todas' }).tap(); await p.waitForTimeout(1000)
  await F.getByRole('button', { name: /^Ya tiene canto/ }).first().tap(); await p.waitForTimeout(800); rec('36 una palomita marca las iguales', (await marcas(yo, 2)) > 0, `${await marcas(yo, 2)}`); await h.shot('36-canto-una')
  await F.getByRole('button', { name: 'Ya está todo el canto' }).tap(); await F.getByRole('button', { name: 'Sí, todas' }).tap(); await p.waitForTimeout(1000); rec('36 sigue armar, paso por paso', /Ahora toca\s*Armar/.test(await F.innerText()) && /1\. Revisa/.test(await F.innerText())); await h.shot('36-armar')
  await F.getByRole('button', { name: 'Ya está', exact: true }).tap(); await p.waitForTimeout(800); rec('36 pasa al paso 2', /\n2\. /.test(await F.innerText()) && (await job(yo)).assemblyDone?.length === 1); await h.shot('36-armar-2')
  for (let i = 0; i < 15 && (await F.getByRole('button', { name: 'Ya está', exact: true }).count()); i++) { await F.getByRole('button', { name: 'Ya está', exact: true }).tap(); await p.waitForTimeout(450) }
  rec('36 al final toca entregar', /Ahora toca\s*Entregar/.test(await F.innerText())); await h.shot('36-fin')
  await p.getByRole('button', { name: 'Ver todo: tiempo, cortes y piezas' }).tap(); await p.waitForTimeout(900); rec('36 lo de siempre sigue a la mano', (await p.getByRole('tab', { name: 'Lista de cortes' }).count()) === 1 && (await p.getByLabel('Cronómetro de la obra').count()) === 1); await h.shot('36-todo')
  rec('36 lo armado pasa directo a «Listo para entregar»', /Listo para entregar/.test(await p.locator('.wm-next').innerText())); await p.locator('.wm-next').tap(); await p.waitForTimeout(1500); rec('36 la obra quedó en esa etapa', (await job(yo)).stage === 'listo', (await job(yo)).stage)
  await p.locator('.facil-obras button').first().tap(); await p.waitForTimeout(700); rec('36 se cambia a la otra obra', (await p.locator('.wm-card h1').innerText()) !== cual, await p.locator('.wm-card h1').innerText()); await h.shot('36-otra')
}, TACTIL)
// Un clóset de más de 2.44 guardado con las reglas de antes: se le pone fijo desde el editor, y la obra ya corta piezas que caben.
await run('37-fijo-viejo', async (h) => {
  const { p } = h; await h.go('/disenar', 2500); await p.getByLabel('Cliente', { exact: true }).fill('Ana'); await p.getByRole('button', { name: 'Guardar directo como cotización' }).tap(); await p.waitForURL(/cotizaciones\/./); await p.waitForTimeout(900)
  const id = (await h.path()).split('/').pop(), q0 = (await quotes(h)).find((q) => q.id === id), l = (fill, x) => ({ kind: 'leaf', id: Math.random().toString(36).slice(2), fill, n: 0, ...x }), sp = (dir, parts, sizes) => ({ kind: 'split', id: Math.random().toString(36).slice(2), dir, parts, sizes })
  const base = { ...q0.quoter.base, key: 'disenador', values: { ancho: 1600, alto: 2600, fondo: 570 }, opts: { ...q0.quoter.base.opts, tv: 3 }, design: { v: 2, zoclo: 0, fondo: false, sinBase: true, empotrado: { marco: 70, antes: { zoclo: 0, fondo: true } }, root: sp('col', [sp('row', [l('puerta'), l('cajones', { n: 4, interno: true })], [null, 813]), l('puertas', { dentro: l('tubo2') })], [470, null]) } }
  await cambiaQuote(h, id, { title: 'Closet', quoter: { ...q0.quoter, tv: 3, base } })
  await h.go(`/cotizaciones/${id}`); await p.locator('summary').filter({ hasText: /^Más opciones$/ }).tap(); await p.getByRole('button', { name: /^Pasar a obra/ }).first().tap(); await p.waitForTimeout(1500)
  const largas = async () => ((await quotes(h)).find((q) => q.id === id).job.pieces ?? []).filter((x) => Math.max(x.l, x.a) > 2440).map((x) => `${x.n} ${x.l}`)
  rec('37 de antes salía con piezas que no caben', (await largas()).some((x) => /^Puerta/.test(x)), (await largas()).join(', '))
  await p.goto(`${BASE}/disenar?q=${id}&pieza=main`); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(2000)
  const av = p.getByRole('status', { name: 'Puertas que no caben en la hoja' }); rec('37 avisa que las puertas no caben', /258\.5 cm y la hoja 244/.test(await av.innerText()), await av.innerText()); await av.scrollIntoViewIfNeeded(); await h.shot('37-avisa')
  await av.getByRole('button', { name: 'Ponerle fijo arriba' }).tap(); await p.waitForTimeout(1200); rec('37 con un toque ya no avisa', (await av.count()) === 0); const sel = p.locator('.d3-medidas').getByLabel('Arriba de las puertas'); rec('37 queda en «Con fijo»', (await sel.inputValue()) === 'fijo')
  await p.evaluate(() => document.querySelector('.d3-escena').scrollIntoView()); await p.waitForTimeout(600); await h.shot('37-fijo'); await sel.scrollIntoViewIfNeeded(); await h.shot('37-campo')
  await sel.selectOption('sin'); await p.waitForTimeout(500); rec('37 sin fijo dice por qué no', /la hoja mide 244 cm/.test(await p.locator('.d3-medidas').innerText())); await h.shot('37-sin')
  await sel.selectOption('aparte'); await p.waitForTimeout(900); rec('37 maletero aparte', (await sel.inputValue()) === 'aparte'); await sel.selectOption('fijo'); await p.waitForTimeout(900)
  await p.locator('.d3-barra').getByRole('button', { name: 'Guardar' }).tap(); const r = p.locator('.d3-revisar'); await r.waitFor(); await h.shot('37-revisar'); const ck = r.locator('input[type=checkbox]'); if (await ck.count()) await ck.first().check(); await r.getByRole('button', { name: 'Guardar el cambio' }).tap(); await p.waitForTimeout(2000)
  await h.go('/modo-taller', 1500); const pz = (await quotes(h)).find((q) => q.id === id); rec('37 la obra ya lleva fijo y todo cabe', (await largas()).length === 0 && pz.job.pieces.some((x) => x.n === 'Fijo de arriba'), (await largas()).join(', ')); await h.shot('37-taller')
}, TACTIL)
await run('38-fijo-medidas', async (h) => {
  const { p } = h; await h.go('/cotizador'); await elige(h, 'closet'); await p.waitForTimeout(700); const alto = p.getByRole('textbox', { name: /^Alto/ }).first()
  await alto.fill('260'); await alto.blur(); await p.waitForTimeout(900); const sel = p.getByLabel('Arriba de las puertas'); rec('38 pregunta qué va arriba', (await sel.inputValue()) === 'fijo'); await sel.scrollIntoViewIfNeeded(); await h.shot('38-fijo')
  await sel.selectOption('aparte'); await p.waitForTimeout(800); rec('38 maletero aparte', (await sel.inputValue()) === 'aparte'); await sel.selectOption('fijo'); await p.waitForTimeout(500)
  await alto.fill('245'); await alto.blur(); await p.waitForTimeout(900); await sel.selectOption('sin'); await p.waitForTimeout(800); rec('38 a 2.45 sí sale sin fijo', (await sel.inputValue()) === 'sin' && !/no caben? en la hoja/i.test(await p.locator('main').innerText())); await h.shot('38-sin')
}, TACTIL)
// La cajonera del ropero y del corredizo mide 50 por fuera; se puede quitar y el precio por metro no se mueve.
await run('39-cajonera-50', async (h) => {
  const { p } = h
  for (const k of ['ropero', 'closet_corredizo']) {
    await h.go('/cotizador'); await elige(h, `base:${k}`); await p.waitForTimeout(700)
    const ck = p.getByLabel('Cajonera de 50 cm de ancho'); rec(`39 ${k}: viene puesta`, await ck.isChecked()); await ck.scrollIntoViewIfNeeded(); await h.shot(`39-${k}`)
    const precio = async () => (await p.locator('main').innerText()).match(/\$[\d,]+\.\d\d/g)?.at(-1), a = await precio(); await ck.uncheck(); await p.waitForTimeout(500); rec(`39 ${k}: el precio no se mueve`, (await precio()) === a, a); await ck.check()
    await al3D(h); await h.shot(`39-${k}-3d`); await p.getByRole('button', { name: /^Abrir/ }).first().tap(); await p.waitForTimeout(1200); await h.shot(`39-${k}-abierto`)
  }
}, TACTIL)
// El bot de WhatsApp se prueba como cliente: precio, imagen de verdad (la del servidor) y lo que recibe el dueño, hasta el Cotizador.
await run('40-bot', async (h) => {
  const { p } = h, { cotizaBot } = await import('../api/_motor.js'), { png } = await import('../api/_png.ts')
  const c = cotizaBot({ muebles: [{ clave: 'closet', cantidad: 1, color: 'nogal', datos: [{ campo: 'ancho', valor: 2.4, unidad: 'm', dicho: '2.40' }] }] }, { id: 'x', name: 'x', currency: 'MXN', country: 'MX' })
  let falla = false, vio
  await p.route(/\/api\/furniture\?bot=1$/, async (r) => {
    vio = r.request().postDataJSON()
    if (falla) return r.fulfill({ status: 502, contentType: 'application/json', body: '{"message":"El bot no pudo contestar. Intenta de nuevo en un momento."}' })
    const fin = vio.hilo.length > 1
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fin ? { texto: '¡Gracias, Ana! El dueño te confirma el precio exacto por aquí.', imagenes: [], pasar: { motivo: 'Le gustó el clóset de 2.40 y quiere el precio exacto.', nombre: 'Ana' } } : { texto: 'Un clóset de 2.40 m con 5 puertas y 4 cajones sale aproximado de $12,800 a $17,300. ¿Así te gusta?', imagenes: [png(c.dibujos[0]).toString('base64')], para: c.para }) })
  })
  await h.go('/bot'); await p.getByText('Pruébalo como si fueras un cliente.').waitFor(); await h.shot('40-inicio')
  await p.getByRole('button', { name: '¿Cuánto cuesta un clóset de 2.40?' }).tap(); await p.getByAltText('Dibujo del mueble').waitFor(); await p.waitForTimeout(500); await h.shot('40-precio')
  rec('40 la imagen carga', await p.getByAltText('Dibujo del mueble').evaluate((i) => i.naturalWidth === 1000))
  falla = true; await p.getByLabel('Mensaje del cliente').fill('Sí, soy Ana'); await p.getByRole('button', { name: 'Enviar' }).tap(); await p.getByRole('alert').waitFor(); rec('40 si falla, el mensaje regresa a la caja', (await p.getByLabel('Mensaje del cliente').inputValue()) === 'Sí, soy Ana'); await h.shot('40-falla')
  h.S.errs.length = 0; falla = false; await p.getByRole('button', { name: 'Enviar' }).tap(); await p.getByText('Le gustó el clóset').waitFor(); await p.waitForTimeout(400); await h.shot('40-llega'); rec('40 manda la plática completa', vio.hilo.length === 3 && vio.hilo[1].de === 'bot')
  rec('40 no se sale de lado', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.getByRole('button', { name: 'Revisar y poner el precio exacto' }).tap(); await p.waitForTimeout(1800); const f = await h.form(); rec('40 llega al Cotizador con su precio', f?.type === 'closet' && cents(await h.price()) === c.para.precioVistoCents, String(await h.price())); await h.shot('40-cotizador')
}, TACTIL)
// Perfil gola: en todo el mueble desde el Cotizador y desde el 3D, o en un solo cajón o una sola puerta.
await run('41-gola', async (h) => {
  const { p } = h, a = await armar(h), { e } = a, d = async () => (await e.diseno()).design, golas = async () => (JSON.stringify(await d()).match(/"k":"gola"/g) ?? []).length
  p.on('dialog', (x) => x.accept().catch(() => {}))
  await a.cero(120, 90, 60); await a.toca('General', 'Pared vertical'); await a.en(0.5, 0.5); await a.listo()
  await a.toca('Cocina', '3 cajones'); await a.lista(/columna 1/); await a.listo(); await a.toca('General', '2 puertas'); await a.lista(/columna 2/); await a.listo(); await h.shot('41-antes')
  const p0 = await a.precio(); await a.toca('Jaladeras', 'Perfil gola'); await h.shot('41-hoja'); rec('41 gola en todo el mueble', (await d()).jala?.k === 'gola' && (await golas()) === 1); rec('41 se cobra', (await a.precio()) > p0, `${p0} → ${await a.precio()}`)
  rec('41 todo se alcanza con el dedo', !(await e.chicos()), await e.chicos()); await a.listo(); await h.shot('41-todo'); await p.getByRole('button', { name: /^Abrir/ }).first().tap(); await p.waitForTimeout(1300); await h.shot('41-todo-abierto'); await p.getByRole('button', { name: /^Cerrar puertas/ }).first().tap(); await p.waitForTimeout(900)
  await a.toca('Jaladeras', 'Barra'); await a.listo(); await a.lleva('Jaladeras', 'Perfil gola', /solo este cajón/, '41-lleva', [0.2, 0.45], [0.4, 0.8]); rec('41 solo en ese cajón', !(await d()).jala && (await golas()) === 1, `${await golas()}`); await a.listo(); await h.shot('41-un-cajon')
  await a.lleva('Jaladeras', 'Perfil gola', /solo esta puerta/, undefined, [0.55, 0.8], [0.4, 0.8]); rec('41 y solo en esa puerta', (await golas()) === 2); await p.getByRole('group', { name: 'Dónde va la gola en las puertas' }).getByRole('button', { name: 'Al lado' }).tap(); await p.waitForTimeout(500); await h.shot('41-puerta-lado'); rec('41 la puerta la lleva al lado', /"k":"gola","o":"v"/.test(JSON.stringify(await d()))); await a.listo(); await h.shot('41-puerta')
  for (const [k, al] of [['Cómoda'], ['base:ropero', 1]]) {
    await h.go('/cotizador'); await elige(h, k); await p.waitForTimeout(800); const v0 = await h.price()
    await p.locator('details.cot-opciones').evaluate((x) => { x.open = true }); const g = p.getByRole('group', { name: 'Cómo abre' }).getByRole('button', { name: 'Gola' }); await g.scrollIntoViewIfNeeded(); await g.tap(); await p.waitForTimeout(1000)
    const f = await h.form(); rec(`41 ${k}: gola desde el Cotizador`, f?.base?.design?.jala?.k === 'gola' && (await h.price()) >= v0 && (await g.getAttribute('aria-pressed')) === 'true', `${v0} → ${await h.price()}`); rec(`41 ${k}: dice cómo ponerla en uno solo`, (await p.getByText('Para ponerla solo en un cajón o una puerta').count()) === 1); await g.evaluate((x) => x.scrollIntoView({ block: 'center' })); await h.shot(`41-cotizador-${al ? 'ropero' : 'comoda'}`)
    await al3D(h); await p.waitForTimeout(600); await h.shot(`41-3d-${al ? 'ropero' : 'comoda'}`)
  }
  rec('41 no se sale de lado', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}, TACTIL)
// Cocina donde ya hay banco de material: toda, con uno que no, el mueble suelto y los bajos por medidas.
await run('42-banco', async (h) => {
  const { p } = h, BANCO = () => p.getByLabel('Ya hay banco de material: solo marco y puertas').filter({ visible: true }).first(), lee = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-cocina3d-')))).state.kitchen), lienzo = p.locator('.split-stage canvas')
  p.on('dialog', (x) => x.accept().catch(() => {}))
  await h.go('/cocina-3d', 2500); await lienzo.waitFor(); await p.waitForTimeout(1200)
  const total = async () => cents(await p.locator('.fixed-totals strong').first().innerText()), v0 = await total()
  await BANCO().tap(); await p.waitForTimeout(900); const v1 = await total(); rec('42 toda la cocina en su banco', (await lee()).banco === true && v1 < v0, `${v0} → ${v1}`); await BANCO().scrollIntoViewIfNeeded(); await h.shot('42-opcion')
  await lienzo.scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await h.shot('42-cerrada'); await p.getByRole('button', { name: 'Abrir puertas y cajones' }).tap(); await p.waitForTimeout(1300); await lienzo.scrollIntoViewIfNeeded(); await h.shot('42-abierta'); await p.getByRole('button', { name: 'Cerrar puertas' }).tap()
  await p.locator('.kitchen-row').first().getByRole('button', { name: /^(Puertas|Fregadero)/ }).first().tap(); await p.waitForTimeout(400); const g = p.getByRole('group', { name: 'Cómo se arma' }); rec('42 ese módulo dice que va solo con marco', (await g.getByRole('button', { name: 'Solo marco y puertas' }).getAttribute('aria-pressed')) === 'true')
  await g.getByRole('button', { name: 'Caja completa' }).tap(); await p.waitForTimeout(600); await g.scrollIntoViewIfNeeded(); await h.shot('42-modulo'); const v2 = await total(); rec('42 uno solo con su caja', (await lee()).modules.filter((m) => m.banco === false).length === 1 && v2 > v1 && v2 < v0, `${v2}`)
  await p.locator('.design-tools').getByRole('button', { name: 'Cajonera', exact: true }).tap(); await p.waitForTimeout(500); rec('42 la cajonera va completa, sin preguntar', (await g.count()) === 0)
  await p.getByRole('button', { name: 'Ver despiece' }).tap(); await p.waitForTimeout(300); const t = await p.locator('.cut-table').innerText(); rec('42 el despiece trae los marcos y la cajonera', /Marco de lado/.test(t) && /Tapa de cajón/.test(t)); await p.locator('.cut-table').scrollIntoViewIfNeeded(); await h.shot('42-despiece')
  await p.getByRole('button', { name: 'Pasar al Cotizador' }).tap(); await p.waitForTimeout(1800); const f = await h.form(); rec('42 llega al Cotizador igual', f?.base?.kitchen?.banco === true, await h.price()); await BANCO().scrollIntoViewIfNeeded(); await h.shot('42-cotizador'); rec('42 la descripción lo dice', /banco de material/.test(await p.locator('main').innerText()) || /banco de material/.test(JSON.stringify(await p.evaluate(() => Object.values(localStorage)))))
  await p.getByText(/^\d+ módulos/).filter({ visible: true }).first().tap(); await p.waitForTimeout(400); const s = p.getByRole('group', { name: 'Cuáles van solo con marco' }); await s.scrollIntoViewIfNeeded(); await h.shot('42-cuales'); const n = await s.locator('.on').count(); await s.locator('.on').first().tap(); await p.waitForTimeout(500); rec('42 desde ahí se quita uno', (await s.locator('.on').count()) === n - 1)
  await h.save(); const q = (await quotes(h)).at(-1); rec('42 se guarda', !!q.quoter?.base?.kitchen?.banco)
  // Suelto y por medidas.
  for (const [k, nom] of [['bajo con puertas', 'suelto'], ['muebles bajos', 'medidas']]) {
    await h.go('/cotizador?nueva=1', 1200); await p.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith('houselite-cotizador-')).forEach((x) => localStorage.removeItem(x))); await p.reload(); await p.waitForTimeout(1500); await elige(h, k)
    if (nom === 'medidas' && !(await BANCO().count())) { await p.getByRole('button', { name: /medidas/i }).filter({ visible: true }).first().tap().catch(() => {}); await p.waitForTimeout(500) }
    const a = cents(await h.price()); await BANCO().tap(); await p.waitForTimeout(900); const b = cents(await h.price()); rec(`42 ${nom}: baja el precio`, b > 0 && b < a, `${a} → ${b}`); await BANCO().scrollIntoViewIfNeeded(); await h.shot(`42-${nom}`)
  }
}, TACTIL)
await run('26-cocina', async (h) => {
  const { p } = h, a = await armar(h), { e, d } = a, ve = async () => cols(await e.diseno())
  await a.cero(120, 90, 60)
  await a.toca('General', 'Zoclo'); await a.toca('Cocina', 'Cubierta'); await h.shot('26-cubierta'); const g = (await e.diseno()).design; rec('26 cubierta y zoclo de un toque', !!g.cubierta && g.zoclo === 80, await e.hoja())
  await a.lleva('General', 'Pared vertical', /^Izquierda \d.*derecha \d/, '26-c-pared', [0.4, 0.6], [0.5, 0.6])
  await a.toca('Cocina', '3 cajones'); await a.lista(/columna 2/)
  await a.lleva('Cocina', 'Bote de basura', /columna 1/, '26-c-bote', [0.2, 0.5], [0.6, 0.9]); await h.shot('26-c-bote-puesto'); rec('26 el bote queda adentro con su lugar en cm', /bote/.test(await a.ks()) && /Bote/.test(await e.hoja() ?? '') && (await e.campo('Desde la izquierda').count()) === 1, `${await a.ks()} · ${await e.hoja()}`)
  await a.toca('Cocina', 'Cubiertero'); await a.lista(/3 de 3|Cajón 3/); rec('26 el cubiertero va adentro del cajón y queda elegido', /cubiertero/.test(await a.ks()) && /Cubiertero/.test(await e.hoja() ?? ''), `${await a.ks()} · ${await e.hoja()}`); await h.shot('26-c-cubiertero')
  await a.toca('General', 'Puerta'); await a.lista(/columna 1/); await h.shot('26-c-puerta'); rec('26 la puerta tapa el bote sin quitarlo', /bote/.test(await a.ks()) && /puerta/.test(await ve()), await ve())
  // Jaladeras: para todo y para una sola.
  const p1 = await a.precio().catch(() => 0); await a.listo(); await a.toca('Jaladeras', 'Arco'); await h.shot('26-jala-todas'); const j1 = (await e.diseno()).design; rec('26 jaladera de arco en todo el mueble', j1.jala?.k === 'arco' && !JSON.stringify(j1).includes('"jalas"'), `${JSON.stringify(j1.jala)} ${p1}`)
  await a.listo(); await e.pieza('Puerta'); await p.getByRole('button', { name: /^Jaladera: arco/ }).tap(); await p.waitForTimeout(400); rec('26 desde la puerta ofrece solo esa', (await p.getByRole('button', { name: 'Solo esta puerta' }).getAttribute('aria-pressed')) === 'true'); await a.carta('Perfil de canto').evaluate((x) => x.scrollIntoView({ block: 'center' })); await a.carta('Perfil de canto').tap(); await p.waitForTimeout(500); await h.shot('26-jala-una')
  const j2 = JSON.stringify((await e.diseno()).design); rec('26 la puerta lleva la suya y las demás siguen', /"jalas":\[\{"k":"perfil"\}/.test(j2) && /"jala":\{"k":"arco"/.test(j2))
  await a.carta('Arco').tap(); await p.waitForTimeout(300); await p.getByText('Medida y posición de la jaladera').tap(); await p.getByRole('button', { name: '12.8 cm' }).tap(); await p.waitForTimeout(300); await p.getByRole('group', { name: 'A qué altura en las puertas' }).getByRole('button', { name: 'Arriba' }).tap(); await p.waitForTimeout(300); await h.shot('26-jala-medida'); rec('26 medida y altura de su jaladera', /"k":"arco","c":128,"y":"arriba"/.test(JSON.stringify((await e.diseno()).design)), JSON.stringify((await e.diseno()).design).match(/"jalas":\[[^\]]*\]/)?.[0])
  await a.listo(); const lj = await a.lleva('Jaladeras', 'Botón', /solo este cajón/, '26-jala-lleva', [0.55, 0.8], [0.4, 0.8]); rec('26 llevar una jaladera a un solo cajón', (JSON.stringify((await e.diseno()).design).match(/"k":"boton"/g) ?? []).length === 1, lj)
  await a.listo(); await a.toca('Cocina', 'Tarja'); await a.lista(/cubierta/).catch(() => undefined); await h.shot('26-c-tarja'); rec('26 la tarja va en la cubierta o dice por qué no', /tarja/.test(await a.ks()) || (await p.locator('.pz-hoja .notice').count()) > 0, await a.ks()); await a.listo()
  await p.getByRole('button', { name: 'Abrir puertas y cajones' }).tap(); await p.waitForTimeout(900); await h.shot('26-c-abierta')
  // Un accesorio ya puesto se deja presionado y se lleva.
  await e.pieza('Bote'); await h.shot('26-c-hoja-bote'); await p.getByRole('button', { name: 'Quitar', exact: true }).tap(); await p.waitForTimeout(300); rec('26 se quita como cualquier pieza', !/bote/.test(await a.ks()), await a.ks()); await a.deshacer(); rec('26 y se regresa', /bote/.test(await a.ks())); await a.listo()
  // El precio se cambia en «Mis costos».
  const antes = await a.precio(); await a.abre('Cocina'); await p.locator('.pz-hoja').getByRole('link', { name: 'Mis costos' }).tap(); await p.waitForTimeout(1200); await p.getByLabel('Buscar un costo').fill('bote'); await p.waitForTimeout(400); const campo = p.getByLabel(/^Bote de basura extraíble/).filter({ visible: true }).first(); await campo.fill('3250'); await h.shot('26-costos'); await p.getByRole('button', { name: 'Guardar costos' }).filter({ visible: true }).first().tap(); await p.waitForTimeout(900)
  await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); const luego = await a.precio(); rec('26 el precio del bote sale de «Mis costos»', luego > antes, `${antes} → ${luego}`)
  // Al Cotizador.
  await p.getByRole('button', { name: 'Pasar al Cotizador' }).tap(); await p.waitForTimeout(1800); const f = await h.form(); rec('26 pasa al Cotizador con todo y su precio', /"bote"/.test(JSON.stringify(f?.base)) && cents(await h.price()) === luego, `${luego} / ${await h.price()}`); await h.shot('26-cotizador')
  await p.getByRole('link', { name: /en 3D$/ }).filter({ visible: true }).first().tap(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1500); await a.toca('Más', 'Pasacables'); await a.lista(/./); await h.shot('26-del-cotizador'); await a.listo(); await p.getByRole('button', { name: 'Pasar al Cotizador' }).filter({ visible: true }).first().tap(); await p.waitForTimeout(1800); rec('26 editado desde el Cotizador, regresa con lo nuevo', /"pasacables"/.test(JSON.stringify((await h.form())?.base)), await h.price()); void d
}, TACTIL)
await run('26-paredes', async (h) => {
  const { p } = h, a = await armar(h), { e } = a, L = () => p.evaluate(async () => { const b = await import('/src/data/bases.ts'), s = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-')))).state; return b.acomodoDe(s).boxes.map((x) => ({ part: x.ref?.part, x: x.x, y: x.y, w: x.w, h: x.h })) })
  const puertas = async () => (await L()).filter((x) => x.part === 'puerta')
  await a.cero(240, 240, 60); await a.toca('Clóset', 'Maletero'); await a.toca('General', 'Pared vertical'); await a.en(0.4, 0.55); await a.toca('General', 'Pared vertical'); await a.en(0.6, 0.55)
  const col = (await e.diseno()).design.root.parts?.[1]; rec('26 dos paredes hacen tres columnas del mismo grupo', col?.dir === 'col' && col.parts.length === 3, JSON.stringify(col?.sizes)); await h.shot('26-p-paredes')
  await a.toca('General', 'Puerta'); await h.shot('26-p-donde'); rec('26 al escoger dónde, lo de abajo no estorba', await p.locator('button', { hasText: 'Empezar de cero' }).evaluate((x) => getComputedStyle(x).visibility === 'hidden') && await p.locator('.d3-barra').evaluate((x) => getComputedStyle(x).visibility === 'hidden'))
  await a.en(0.5, 0.55); const una = await puertas(); rec('26 tocar la columna de en medio tapa solo esa', una.length === 1 && una[0].w < 1300 && una[0].h > 1500 && una[0].w < (await L()).find((x) => x.part === 'base').w * 0.6, JSON.stringify(una)); await h.shot('26-p-puerta')
  await a.deshacer(); await a.listo(); await a.toca('Clóset', 'Puertas corredizas'); await p.getByRole('button', { name: 'Tapar todo abajo del maletero' }).first().tap(); await p.waitForTimeout(700); const dos = await puertas(); rec('26 tapar todo se escoge con su botón', dos.length === 2 && dos[0].w > 1100, JSON.stringify(dos)); await h.shot('26-p-corredizas')
  // La tarja se ve también en la cubierta del mismo tablero, y la puerta que sube abre hacia arriba.
  await a.listo(); await a.cero(120, 80, 60); await a.toca('Cocina', 'Cubierta'); await a.toca('Cocina', 'Tarja'); await a.lista(/cubierta/); rec('26 la tarja se pone en la del mismo tablero', /tarja/.test(await a.ks()) && (await e.diseno()).design.cubierta.mat === 'tablero', await a.ks()); rec('26 ya no sale la pista de empezar encima de la tarja', !(await p.getByText(/Toca «Agregar» para poner/).count())); await h.shot('26-p-tarja')
  await a.cero(90, 45, 35); await a.toca('Cocina', 'Puerta que sube'); await a.lista(/./); await h.shot('26-p-sube-cerrada'); await a.listo(); await p.getByRole('button', { name: 'Abrir puertas y cajones' }).tap(); await p.waitForTimeout(900); await h.shot('26-p-sube')
  await p.getByRole('button', { name: 'Cerrar puertas y cajones' }).tap(); await a.abre('General'); await p.getByLabel('Buscar qué agregar').fill('lavabo'); await p.waitForTimeout(400); rec('26 el buscador entiende «lavabo»', (await a.carta('Tarja').count()) === 1); await h.shot('26-p-busca')
  await a.listo(); await p.setViewportSize({ width: 780, height: 360 }); await p.waitForTimeout(700); await h.shot('26-p-acostado'); await a.toca('General', 'Repisa'); await h.shot('26-p-acostado-donde')
}, TACTIL)
await run('34-fijo', async (h) => {
  const { p } = h; await h.go('/disenar'); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1200)
  const clave = () => Object.keys(localStorage).find((x) => x.startsWith('houselite-diseno-'))
  const L = () => p.evaluate(async (de) => { const b = await import('/src/data/bases.ts'), s = JSON.parse(localStorage.getItem((0, eval)(de)())).state; return b.acomodoDe(s).boxes.filter((x) => /puerta|fijo/.test(x.ref?.part ?? '')).map((x) => ({ part: x.ref.part, y: x.y, h: x.h, w: x.w })) }, `(${clave})`)
  for (const [m, alto] of [['Closet de 3 torres con puertas', 2500], ['Closet de 3 torres con puertas', 2700], ['Closet Houselite', 2600], ['Despensero', 2500]]) {
    await modelo(h, m); await p.evaluate(([de, a]) => { const k = (0, eval)(de)(), x = JSON.parse(localStorage.getItem(k)); x.state.values.alto = a; localStorage.setItem(k, JSON.stringify(x)) }, [`(${clave})`, alto]); await p.reload(); await p.locator('.d3-escena canvas').waitFor(); await p.waitForTimeout(1800)
    const x = await L(), f = x.filter((y) => y.part === 'fijo'), linea = Math.round(f[0]?.y), ar = x.filter((y) => y.part === 'puerta' && y.y + y.h > linea - 40)
    rec(`34 ${m} de ${alto / 10}: fijo arriba y puertas parejas`, f.length > 0 && ar.length > 0 && new Set(ar.map((y) => Math.round(y.y + y.h))).size === 1, JSON.stringify(x)); await h.shot(`34-${m.split(' ').pop()}-${alto}`)
  }
}, TACTIL)
await run('8', async (h) => {
  await h.ask('haz algo nuevo', { text: 'Listo', action: { type: 'magia' } })
  const t = await h.p.locator('main').innerText()
  rec('8 algo desconocido pide actualizar la app', /Actualiza la app/.test(t) && !/^Listo$/m.test(t))
  await h.ask('cotización en cero', { text: 'Revisa', action: { type: 'cotizacion', cliente: 'Luis', cliente_id: '', telefono: '', titulo: 'Clóset', lineas: [{ nombre: 'Clóset', producto_id: '', cantidad: 1, precio: 0 }], anticipo: 0, iva: false, vigencia_dias: 15 } })
  rec('8 una cotización en $0 no se puede confirmar', (await h.p.getByRole('button', { name: /Confirmar|Guardar/ }).filter({ visible: true }).count()) === 0)
})
await browser.close()
console.log(bad ? `\n${bad} con falla` : '\nTodo bien')
process.exit(bad ? 1 : 0)
