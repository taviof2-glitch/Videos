// Recorrido de Notas y «Lo que yo apunté» en Chromium real, con la app compilada: 360x640 y 390x844, claro y oscuro, y sin señal.
// Uso: npm run build:web && node scripts/e2e-notas.mjs [carpeta-de-capturas]   (APP_URL=… usa un servidor ya abierto)
// Cuenta los toques desde Inicio: debe costar menos que abrir el blog de notas. El dictado se simula.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:net'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const PORT = await new Promise((ok, no) => { const s = createServer().once('error', no).listen(0, () => { const { port } = s.address(); s.close(() => ok(port)) }) })
const BASE = process.env.APP_URL || `http://localhost:${PORT}`
if (!process.env.APP_URL) {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url) })
  process.on('exit', () => server.kill())
}
for (let i = 0; i < 60; i++) { if (await fetch(BASE).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)) }

let bad = 0
const check = (ok, text, note = '') => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${text}${note !== '' ? ` — ${note}` : ''}`) }
const browser = await chromium.launch()

async function run({ width, height, scheme }) {
  const tag = `${width}-${scheme === 'dark' ? 'oscuro' : 'claro'}`
  console.log(`\n── ${width}x${height}, ${scheme === 'dark' ? 'oscuro' : 'claro'} ──`)
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, hasTouch: true, isMobile: true, timezoneId: 'America/Mexico_City', locale: 'es-MX' })
  await context.route(/supabase\.co|open-meteo/, (r) => r.abort('connectionfailed'))
  await context.addInitScript(() => {
    window.__abiertas = []; window.open = (u) => { window.__abiertas.push(String(u)); return null }
    class Voz { start() { window.__voz = this; setTimeout(() => this.onstart?.(), 0) } stop() { setTimeout(() => this.onend?.(), 0) } abort() { this.stop() } }
    window.SpeechRecognition = window.webkitSpeechRecognition = Voz
  })
  const p = await context.newPage(), errs = []
  p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => errs.push(e.message))
  const path = () => p.evaluate(() => location.pathname)
  const go = async (u) => { await p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, u); await p.waitForTimeout(500) }
  const focus = () => p.evaluate(() => { const e = document.activeElement; return e?.getAttribute('aria-label') || e?.closest('label')?.innerText.split('\n')[0] || e?.tagName })
  const docs = (kind) => p.evaluate(async (k) => {
    const [d] = await indexedDB.databases(), db = await new Promise((r) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result) })
    const all = await new Promise((r) => { const q = db.transaction('doc').objectStore('doc').getAll(); q.onsuccess = () => r(q.result) })
    db.close(); return all.filter((x) => x.kind === k && !x.deletedAt).map((x) => x.data)
  }, kind)
  const look = async (name) => {
    await p.waitForTimeout(450)
    const r = await p.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('main button, main a.btn, main a.act, main .chip, main input:not([type=checkbox]), main select, main textarea')].filter((e) => e.checkVisibility?.() !== false && !e.closest('.nota-prestado')).map((e) => [e.getBoundingClientRect(), e]).filter(([b]) => b.width > 0 && b.height > 0 && (b.height < 43.5 || b.width < 43.5)).map(([b, e]) => `${(e.getAttribute('aria-label') || e.innerText || e.tagName).slice(0, 24)} ${Math.round(b.width)}x${Math.round(b.height)}`),
    }))
    check(r.over <= 0, `${name}: nada se sale de lado`, r.over > 0 ? r.over : '')
    if (/nota|lista/.test(name)) check(!r.small.length, `${name}: todo se puede tocar (44 px)`, r.small.slice(0, 4).join(' | '))
    if (shots) await p.screenshot({ path: `${shots}/${tag}-${name}.png`, fullPage: false })
  }

  await p.goto(BASE)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).tap()
  await p.getByText('Tu negocio hoy').waitFor()
  await look('01-inicio')
  const medir = p.getByRole('link', { name: 'Voy a medir' }), comprar = p.getByRole('link', { name: 'Por comprar', exact: true })
  for (const [l, n] of [[medir, 'Voy a medir'], [comprar, 'Por comprar']]) { const b = await l.boundingBox(); check(!!b && b.y + b.height <= height, `Inicio: «${n}» se ve sin deslizar`, b && Math.round(b.y + b.height)) }

  // Lo de registrar se ve completo arriba de la barra, también con letra grande.
  const registrar = async (como) => {
    const barra = (await p.locator('nav').last().boundingBox()).y
    for (const n of ['Registrar venta', 'Registrar gasto']) { const b = await p.locator('.acts').getByRole('link', { name: n }).boundingBox(); check(!!b && b.y + b.height <= barra, `Inicio${como}: «${n}» no queda bajo la barra`, b && `${Math.round(b.y + b.height)} de ${Math.round(barra)}`) }
  }
  const letra = (px) => p.evaluate((x) => { document.documentElement.style.fontSize = x; if (x) document.documentElement.dataset.big = '1'; else delete document.documentElement.dataset.big }, px)
  await registrar(''); await letra('18.5px'); await p.waitForTimeout(300); await registrar(' con letra grande'); await letra('')
  check(!(await p.locator('main a[href="/material-necesario"]').count()), 'Inicio: la lista de compras sale una sola vez')

  // ── Medir: un toque y a escribir ──
  await medir.tap()
  await p.getByLabel('Escribe o dicta las medidas').waitFor()
  await p.waitForTimeout(300)
  check((await focus()) === 'Escribe o dicta las medidas', '1 toque desde Inicio: cursor listo', await focus())
  await look('02-nota-nueva')
  // Con el teclado arriba queda más o menos la mitad: los tipos deben caber encima.
  const chips = await p.locator('.nota-que-corto').boundingBox()
  check(chips.y + chips.height <= height - 260, 'los tipos caben encima del teclado', Math.round(chips.y + chips.height))
  await p.keyboard.type('puerta 80 por 2.10, muro 15')
  await look('03-nota-entendi')
  // Se cierra a media frase, sin tocar nada.
  await p.reload(); await p.getByLabel('Escribe o dicta las medidas').waitFor()
  check((await p.getByLabel('Escribe o dicta las medidas').inputValue()) === 'puerta 80 por 2.10, muro 15', 'cerrar a media frase no pierde nada')
  await p.getByLabel('Escribe o dicta las medidas').press('Enter')
  await p.getByLabel(/^Ancho(?! del)/).first().waitFor()
  await p.waitForTimeout(700)
  let [n] = await docs('note')
  check(n?.pieces[0]?.mm.ancho === 800 && n.pieces[0].mm.alto === 2100 && n.pieces[0].mm.grueso === 150, 'la frase llena los campos', JSON.stringify(n?.pieces[0]?.mm))
  check(n?.text === 'puerta 80 por 2.10, muro 15', 'la frase original se queda')
  await look('04-nota-puerta')
  await p.getByRole('button', { name: /^Duplicar/ }).tap(); await p.waitForTimeout(700)
  check(/^Ancho/.test(await focus()), 'al duplicar, el cursor va a la primera medida', await focus())
  ;[n] = await docs('note'); check(n.pieces.length === 2, 'duplicar la puerta')
  await p.getByLabel('Cliente', { exact: true }).fill('Lupita Pérez'); await p.waitForTimeout(700)
  await look('05-nota-cliente')
  const id = n.id

  // ── Elegir puerta con un toque y llenar con Enter ──
  await go('/')
  await medir.tap(); await p.getByRole('button', { name: 'Puerta', exact: true }).tap()
  check(/^Ancho/.test(await focus()), '2 toques: puerta con el cursor en el ancho', await focus())
  await p.keyboard.type('90'); await p.keyboard.press('Enter'); await p.keyboard.type('2.10'); await p.keyboard.press('Enter'); await p.keyboard.type('12'); await p.waitForTimeout(700)
  const mia = (await docs('note')).find((x) => x.id !== id)
  check(mia?.pieces[0].mm.ancho === 900 && mia.pieces[0].mm.alto === 2100 && mia.pieces[0].mm.grueso === 120, 'ancho, Enter, alto, Enter, muro', JSON.stringify(mia?.pieces[0].mm))
  await look('06-nota-campos')

  // ── Nota libre desde la nota nueva ──
  await go('/notas/nueva')
  await p.keyboard.type('Preguntar por la chapa')
  await p.getByRole('button', { name: 'Nota libre' }).tap()
  check((await focus()) === 'Nota', 'cambiar a nota libre deja el cursor listo', await focus())
  await p.keyboard.type(' dorada'); await p.waitForTimeout(700)
  check((await docs('note')).some((x) => x.type === 'libre' && x.text === 'Preguntar por la chapa dorada'), 'lo escrito pasa a la nota libre')
  await look('07-nota-libre')

  // ── Deshacer una frase, lo que no es un número, las fotos y dos pestañas ──
  await go('/notas/nueva')
  const caja = p.getByLabel('Escribe o dicta las medidas'); await caja.waitFor(); await p.waitForTimeout(300)
  await caja.fill('puerta 80 por 210'); await caja.press('Enter')
  await p.getByLabel('Cliente', { exact: true }).fill('Beto'); await p.getByLabel('Grueso del muro').fill('12')
  await p.getByRole('button', { name: 'Deshacer' }).tap(); await p.waitForTimeout(700)
  const mide = async () => (await docs('note')).find((x) => x.customer === 'Beto')
  let b = await mide()
  check(b?.pieces[0]?.mm.grueso === 120 && !b.pieces[0].mm.ancho, 'deshacer la frase no borra lo escrito después', JSON.stringify(b?.pieces[0]?.mm))
  await caja.fill(''); await p.getByLabel(/^Ancho(?! del)/).first().fill('80 libre 78'); await p.getByLabel('Cliente', { exact: true }).tap(); await p.waitForTimeout(700)
  b = await mide(); check(b.pieces[0].texts.ancho === '80 libre 78', 'lo que no es un número se guarda como se escribió', JSON.stringify(b.pieces[0].texts))
  check(await p.getByText('No la entendí como medida').isVisible(), 'y lo dice')
  await p.getByLabel('Cliente', { exact: true }).scrollIntoViewIfNeeded(); await look('07b-nota-texto')
  await p.getByRole('button', { name: 'Foto con medidas' }).tap()
  await p.locator('.photo-add input').setInputFiles({ name: 'f.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
  const lienzo = p.locator('.measure-stage canvas'); await lienzo.waitFor(); await p.waitForTimeout(900)
  check((await docs('notePhoto')).length === 1 && (await mide()).photos?.length === 1, 'la foto se guarda sola al tomarla')
  const uri = async () => (await docs('notePhoto'))[0].uri, limpia = await uri()
  await lienzo.scrollIntoViewIfNeeded()
  const z = await lienzo.boundingBox()
  await p.mouse.move(z.x + z.width * .2, z.y + z.height * .5); await p.mouse.down(); await p.mouse.move(z.x + z.width * .8, z.y + z.height * .5, { steps: 4 }); await p.mouse.up()
  await p.getByLabel('Medida', { exact: true }).fill('2.40'); await look('07c-nota-foto')
  await go('/notas'); await p.waitForTimeout(700)
  check((await uri()) !== limpia, 'la medida sin tocar «Poner» también queda en la foto')
  const otra = await context.newPage(); await otra.goto(`${BASE}/notas/${b.id}`); await otra.getByLabel('Dirección').waitFor()
  await go(`/notas/${b.id}`); await p.getByLabel('Dirección').waitFor(); await p.waitForTimeout(500)
  await p.getByRole('button', { name: 'Quitar', exact: true }).tap(); await p.waitForTimeout(500)
  check(!(await docs('notePhoto')).length, 'quitar la foto no deja nada suelto')
  await p.getByRole('button', { name: 'Deshacer' }).tap(); await p.waitForTimeout(500)
  check((await docs('notePhoto')).length === 1 && await p.locator('.job-photos img').count() === 1, 'quitar la foto se puede deshacer')
  await otra.getByLabel('Dirección').fill('Reforma 10'); await p.getByLabel('Lo que platicaron').fill('Color nogal'); await p.waitForTimeout(1500)
  b = await mide(); check(b.address === 'Reforma 10' && /nogal/.test(b.text), 'dos pestañas a la vez: queda lo de las dos', `${b.address} / ${b.text}`)
  check((await p.getByLabel('Dirección').inputValue()) === 'Reforma 10', 'y se ve aquí')
  await otra.close()

  // ── La lista, buscar, borrar y deshacer ──
  await go('/notas'); await look('08-notas-lista')
  await p.getByLabel('Buscar en las notas').fill('lupita'); await p.waitForTimeout(200)
  check((await p.locator('.nota-lista li').count()) === 1, 'buscar en las notas')
  await p.getByRole('button', { name: /^Borrar «Lupita/ }).tap(); await p.waitForTimeout(300)
  check(!(await docs('note')).some((x) => x.customer === 'Lupita Pérez'), 'borrar la nota')
  await p.getByRole('button', { name: 'Deshacer' }).tap(); await p.waitForTimeout(400)
  const back = (await docs('note')).find((x) => x.customer === 'Lupita Pérez')
  check(!!back, 'deshacer la regresa')
  await go('/buscar?q=lupita'); await p.waitForTimeout(600)
  check(await p.locator('.search-hits').getByText('Nota', { exact: true }).count() > 0, 'sale en el buscador de la app')

  // ── A la cotización ──
  await go(`/notas/${back.id}`)
  await p.getByRole('button', { name: 'Cotizar con estas medidas' }).tap()
  await p.waitForFunction(() => location.pathname === '/cotizador'); await p.waitForTimeout(1800)
  check((await p.locator('input[list=quoter-customers]').first().inputValue()) === 'Lupita Pérez', 'el Cotizador recibe el cliente')
  const quoter = await p.locator('main').innerText()
  check(/puerta/i.test(quoter), 'el Cotizador recibe la puerta')
  await look('09-cotizador')

  // Con esa a medias, otra nota no la borra: queda apartada.
  await go(`/notas/${mia.id}`)
  await p.getByRole('button', { name: 'Cotizar con estas medidas' }).tap()
  await p.waitForFunction(() => location.pathname === '/cotizador'); await p.waitForTimeout(1500)
  const apart = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes('cotizador-apartado')).map(([, v]) => v).join(''))
  check(apart.includes('Lupita P'), 'la cotización a medias queda apartada, no se pierde')
  await look('09b-cotizador-apartada')
  // Al guardarla, la nota queda ligada sola; también se puede juntar a otra a mano.
  await p.getByLabel('Cliente').filter({ visible: true }).first().fill('Doña Mary').catch(() => undefined)
  await p.getByRole('button', { name: /^Guardar cotización/ }).filter({ visible: true }).first().tap(); await p.waitForTimeout(6000)
  check(!!(await docs('note')).find((x) => x.id === mia.id)?.quoteId, 'guardar en el Cotizador liga la nota sola')
  await go(`/notas/${mia.id}`)
  const cual = p.getByLabel('Guardar en una cotización u obra')
  await cual.waitFor(); await cual.selectOption({ index: 1 })
  await p.locator('.nota-junta').getByRole('button', { name: 'Guardar' }).tap(); await p.getByText('Guardada ahí.').waitFor()
  const q = (await docs('note')).find((x) => x.id === mia.id)?.quoteId ?? (await p.waitForTimeout(700), (await docs('note')).find((x) => x.id === mia.id)?.quoteId)
  await go(`/cotizaciones/${q}`)
  await p.getByRole('heading', { name: 'Hoja de visita' }).waitFor()
  const abre = await p.getByRole('link', { name: 'Abrir la nota de medidas' }).boundingBox(), quita = await p.locator('section', { has: p.getByRole('heading', { name: 'Hoja de visita' }) }).getByRole('button', { name: 'Quitar' }).boundingBox()
  check(quita.x - (abre.x + abre.width) >= 8 || quita.y - (abre.y + abre.height) >= 8, '«Quitar» no está pegado a «Abrir la nota de medidas»')
  await look('visita')
  await p.getByRole('link', { name: 'Abrir la nota de medidas' }).tap(); await p.waitForTimeout(400)
  check((await path()) === `/notas/${mia.id}`, 'la nota se ve en la cotización y se abre desde ahí')

  // Lo de la caja sin «Anotar» también se usa, y corregir la nota pone al día la hoja de la cotización.
  await p.getByLabel('Escribe o dicta las medidas').fill('muro 14'); await p.getByRole('button', { name: 'Cotizar con estas medidas' }).tap(); await p.waitForTimeout(900)
  check((await docs('note')).find((x) => x.id === mia.id).pieces[0].mm.grueso === 140, 'lo escrito en la caja se anota antes de cotizar')
  check((await path()) === `/notas/${mia.id}` && await p.getByText('Anoté lo que faltaba de la caja').isVisible(), 'si cambió algo que ya estaba, primero lo enseña')
  await go(`/cotizaciones/${q}`); await p.waitForTimeout(600)
  check(/Grueso del muro: 14 cm/.test(await p.locator('main').textContent()), 'corregir la nota pone al día la hoja de la cotización')

  // ── Desde la cita ──
  await go('/agenda?nueva=1')
  await p.locator('.agenda-form').getByLabel(/^Qué se va a hacer/).fill('Clóset de recámara'); await p.locator('.agenda-form').getByLabel('Dirección').fill('Reforma 10')
  await p.getByRole('button', { name: 'Guardar cita' }).tap()
  const anotar = p.getByRole('link', { name: 'Anotar medidas' }); await anotar.waitFor()
  await look('10-agenda')
  await anotar.tap(); await p.locator('.nota-campos').first().waitFor(); await p.waitForTimeout(300)
  check((await p.locator('.nota').getByLabel('Dirección').inputValue()) === 'Reforma 10', 'la cita pasa su dirección')
  check(/Ancho/.test(await focus()), 'y abre el clóset con el cursor en la primera medida', await focus())
  await p.keyboard.type('240'); await p.waitForTimeout(700); await look('11-nota-cita')
  await p.getByRole('link', { name: 'Volver' }).tap(); await p.waitForTimeout(400)
  check((await path()) === '/agenda', 'la flecha regresa a la agenda')
  await p.getByRole('link', { name: 'Anotar medidas' }).tap(); await p.locator('.nota-campos').first().waitFor()
  check((await docs('note')).filter((x) => x.citaId).length === 1, 'otra vez abre la misma nota')

  // ── Por comprar ──
  await go('/'); await comprar.tap()
  const box = p.getByLabel('Apuntar algo por comprar'); await box.waitFor(); await p.waitForTimeout(300)
  check((await focus()) === 'Apuntar algo por comprar', '1 toque desde Inicio: cursor listo en la lista', await focus())
  await letra('18.5px'); await p.waitForTimeout(200)
  check(await box.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'con letra grande el ejemplo de la caja se lee completo'); await letra('')
  for (const t of ['10 pijas 2 pulgadas', '2 hojas blanco 15', 'resistol']) { await p.keyboard.type(t); await p.keyboard.press('Enter') }
  await p.waitForTimeout(500)
  check((await docs('compra')).length === 3, 'tres renglones con puro Enter')
  await box.evaluate((e) => { const d = new DataTransfer(); d.setData('text/plain', '- Bisagras 35 mm\n- Lija 120'); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })) })
  await box.fill('- Bisagras 35 mm\n- Lija 120'); await p.waitForTimeout(500)
  check((await docs('compra')).length === 5, 'pegar varios renglones', (await docs('compra')).length)
  await look('12-lista')
  const lija = p.getByLabel('Ya compré: Lija 120'), antes = await lija.boundingBox()
  await p.getByLabel('Ya compré: resistol').tap(); await p.waitForTimeout(400)
  check(Math.abs((await lija.boundingBox()).y - antes.y) < 1, 'al palomear, los demás renglones no se mueven')
  check(/^Comprado: resistol/.test(await focus()), 'al palomear, el cursor se queda en su renglón', await focus())
  check((await docs('compra')).filter((x) => x.done).length === 1, 'palomear')
  await look('13-lista-comprado')
  await p.getByLabel(/^Comprado: resistol/).tap(); await p.waitForTimeout(400)
  check((await docs('compra')).filter((x) => x.done).length === 0, 'deshacer la paloma')
  await p.getByRole('button', { name: /^resistol/ }).tap(); await p.getByRole('button', { name: 'Otro', exact: true }).tap()
  await p.keyboard.type('Ferretería Lupe'); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
  check((await p.evaluate(() => document.activeElement.textContent)) === 'Ferretería Lupe', 'al guardar un proveedor nuevo, el cursor queda en él', await focus())
  await p.getByRole('button', { name: 'Listo' }).tap(); await p.waitForTimeout(200)
  await p.getByRole('button', { name: 'Pedir por WhatsApp' }).tap(); await p.waitForTimeout(700); await look('14-lista-pedido')
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)

  // ── Un empleado sin permisos ──
  if (width === 360 && scheme === 'light') {
    await go('/empleados')
    await p.getByLabel('PIN', { exact: true }).fill('9999'); await p.getByRole('button', { name: 'Activar PINs' }).tap(); await p.getByRole('button', { name: 'Sí, activar' }).tap()
    await p.getByText('ya puedes agregar empleados').waitFor()
    await p.locator('main').getByLabel('Nombre', { exact: true }).fill('Beto'); await p.getByLabel('PIN del empleado').fill('1234')
    await p.getByRole('button', { name: 'Agregar', exact: true }).tap(); await p.getByText('Empleado agregado').waitFor()
    await p.getByRole('button', { name: 'Cambiar de usuario' }).tap(); await p.getByRole('button', { name: /Beto/ }).tap()
    await p.getByLabel('PIN').fill('1234'); await p.getByRole('button', { name: 'Entrar' }).tap(); await p.getByText('Hola, Beto').waitFor()
    await look('15-empleado')
    await medir.tap(); await p.getByLabel('Escribe o dicta las medidas').waitFor(); check(true, 'empleado: puede medir')
    await go('/material-necesario'); await box.waitFor(); await p.waitForTimeout(600)
    const t = await p.locator('main').innerText()
    check(!t.includes('$') && !t.includes('según las obras') && !t.includes('Anotar el gasto'), 'empleado: usa la lista y no ve dinero')
    check(!errs.length, 'sin errores en la pantalla', errs.slice(0, 2).join(' | '))
    return context.close()
  }

  // ── Sin señal ──
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await p.waitForTimeout(2500)
  await context.setOffline(true)
  await p.goto(`${BASE}/`); await p.getByText('Tu negocio hoy').waitFor()
  await medir.tap(); await p.getByLabel('Escribe o dicta las medidas').waitFor(); await p.waitForTimeout(200)
  await p.keyboard.type('ventana 150 por 120'); await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  check((await docs('note')).some((x) => x.pieces?.[0]?.kind === 'ventana' && x.pieces[0].mm.ancho === 1500), 'sin señal: se anota y se guarda')
  await p.goto(`${BASE}/material-necesario?apuntar=1`); await box.waitFor(); await p.waitForTimeout(300)
  await p.keyboard.type('silicón'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  await p.reload(); await p.getByText('silicón').waitFor()
  check(true, 'sin señal: lo apuntado sigue al volver a abrir')
  await context.setOffline(false)
  check(!errs.length, 'sin errores en la pantalla', errs.slice(0, 2).join(' | '))
  await context.close()
}

try { for (const c of [{ width: 360, height: 640, scheme: 'light' }, { width: 390, height: 844, scheme: 'dark' }, { width: 360, height: 640, scheme: 'dark' }, { width: 390, height: 844, scheme: 'light' }]) await run(c) }
catch (e) { bad++; console.log(`✗ se detuvo: ${e.message}`) }
await browser.close()
console.log(bad ? `\n${bad} fallas` : '\nTodo bien')
process.exit(bad ? 1 : 0)
