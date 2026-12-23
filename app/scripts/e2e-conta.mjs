// La app en un solo archivo (la que se abre en claude.ai): abre, cotiza, mejora las hojas y guarda sin errores en la consola.
// Uso: npm run build:artifact && node scripts/e2e-conta.mjs [carpeta de capturas]. Necesita `playwright` (NODE_PATH=$(npm root -g)).
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const html = readFileSync(new URL('../dist-artifact/conta.html', import.meta.url)), dir = process.argv[2]
const server = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html))
await new Promise((ok) => server.listen(0, ok))
const url = `http://localhost:${server.address().port}/`
let failed = 0
const check = (ok, text) => { console.log(`${ok ? '✓' : '✗'} ${text}`); if (!ok) failed++ }
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 360, height: 780 } }), p = await context.newPage(), errs = []
p.setDefaultTimeout(8000)
// Todo va adentro del archivo: nada se pide a otro lado.
const fuera = []
await context.route('**/*', (r) => (r.request().url().startsWith(url) || /^(data|blob):/.test(r.request().url()) ? r.continue() : (fuera.push(r.request().url()), r.abort())))
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errs.push(m.text()))
const shot = (n) => dir && p.screenshot({ path: `${dir}/conta-${n}.png` })
try {
  await p.goto(url)
  await p.getByLabel('Nombre del negocio *').fill('Carpintería López'); await p.getByRole('button', { name: 'Empezar' }).click()
  await p.getByRole('link', { name: 'Cotizador' }).first().click()
  await p.locator('.pick-open').click()
  await p.locator('.pick-card').filter({ hasText: 'Isla de cocina' }).first().click()
  await p.locator('.cot-hojas').getByText(/hojas? de tablero/).waitFor()
  const cuantas = async () => Number((await p.locator('.cot-hojas').innerText()).match(/(\d+) hojas?/)[1]), antes = await cuantas(), precio = await p.locator('.quoter-big').first().innerText()
  check(/[1-9]/.test(precio), `cotiza una isla: ${precio}, ${antes} hojas`)
  const plan = () => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^houselite-cotizador-/.test(x) && !/buzon|apartado/.test(x)), s = JSON.parse(localStorage.getItem(k) ?? '{}').plan?.tablero?.plan; return s && (s.terminado || s.optimo) })
  let buscó; for (let i = 0; i < 60 && !(buscó = await plan()); i++) await p.waitForTimeout(500)
  check(buscó && (await cuantas()) < antes, `mejora las hojas en segundo plano: ${await cuantas()}`)
  await shot('cotizador')
  await p.getByRole('button', { name: 'Ver hojas' }).click(); await p.locator('.hojas svg').first().waitFor(); await shot('hojas')
  check(true, 'enseña las hojas')
  await p.locator('.hojas').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await p.getByRole('button', { name: 'Guardar cotización' }).filter({ visible: true }).first().click(); await p.waitForTimeout(1500)
  await p.locator('.cot-cabeza').getByText('Guardadas').click(); await p.waitForTimeout(800)
  check((await p.locator('main').innerText()).includes(precio), 'la guardada tiene el mismo precio')
} catch (e) { check(false, e.message.slice(0, 300)); await shot('error') }
check(!errs.length, `sin errores en la consola ${errs.join(' | ').slice(0, 300)}`)
check(!fuera.length, `no pide nada a otro lado ${fuera.slice(0, 3).join(' ')}`)
await browser.close(); server.close()
console.log(failed ? `${failed} con falla` : 'Todo bien')
process.exit(failed ? 1 : 0)
