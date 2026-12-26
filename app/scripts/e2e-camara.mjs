// Cámara o galería en Android: node scripts/e2e-camara.mjs (servidor de desarrollo en BASE)
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const BASE = process.env.BASE ?? 'http://localhost:5199'
const b = await chromium.launch(); let mal = 0
const check = (ok, t) => { console.log(ok ? '✓' : '✗', t); if (!ok) mal++ }
const UA = { android: 'Mozilla/5.0 (Linux; Android 15; SM-G998B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }
for (const tel of ['android', 'iphone']) {
  const c = await b.newContext({ viewport: { width: 384, height: 824 }, userAgent: UA[tel], hasTouch: true, serviceWorkers: 'block' })
  const p = await c.newPage(); p.on('pageerror', (e) => check(false, String(e)))
  p.setDefaultTimeout(9000)
  await c.route(/supabase\.co|open-meteo/, (r) => r.abort('connectionfailed'))
  await p.goto(BASE); await p.getByLabel('Nombre del negocio *').fill('Carpintería López')
  await p.getByRole('button', { name: 'Empezar' }).click(); await p.getByText('Tu negocio hoy').waitFor()
  // Campos de prueba como los de la app: escondidos, uno dentro de su etiqueta y otro abierto por código.
  await p.evaluate(() => {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;z-index:55;background:#fff'
    d.innerHTML = '<label id="et">Etiqueta<input id="a" type="file" accept="image/*" multiple hidden></label><button id="bt">Botón</button><input id="b" type="file" accept="image/*,application/pdf" hidden><label id="ot">Otro<input id="c" type="file" accept="application/json" hidden></label>'
    document.body.append(d); document.getElementById('bt').onclick = () => document.getElementById('b').click()
    window.__abre = []; document.addEventListener('click', (e) => { if (e.target.type === 'file' && !e.defaultPrevented) window.__abre.push([e.target.id, e.target.getAttribute('capture'), e.target.accept, e.target.multiple]) })
  })
  const abre = () => p.evaluate(() => { const x = JSON.stringify(window.__abre); window.__abre = []; return x })
  const hoja = p.getByRole('dialog', { name: 'Agregar foto' })
  const elige = async (toca, boton) => { await p.locator(toca).click(); if (boton) { await hoja.waitFor(); await p.waitForTimeout(400) } const f = p.waitForEvent('filechooser', { timeout: 5000 }); if (boton) await hoja.getByRole('button', { name: boton }).click(); return f }
  if (tel === 'iphone') { const f = p.waitForEvent('filechooser'); await p.locator('#et').click(); await f; check(!(await hoja.count()), 'iPhone: abre directo, el teléfono ya da a escoger'); await c.close(); continue }
  let f = await elige('#et', 'Tomar foto')
  check(await abre() === '[["a","environment","image/*",false]]', 'Tomar foto abre la cámara')
  await f.setFiles({ name: 'f.png', mimeType: 'image/png', buffer: Buffer.from('x') })
  check(await p.evaluate(() => { const a = document.getElementById('a'); return a.files.length === 1 && a.multiple && !a.hasAttribute('capture') }), 'la foto llega y el campo queda como estaba')
  await p.waitForTimeout(400); check(!(await hoja.count()), 'la hoja se cierra')
  await elige('#et', 'Escoger de la galería'); check(await abre() === '[["a",null,"image/*",true]]', 'Galería: sin cámara y con varias')
  await p.waitForTimeout(400)
  await elige('#bt', 'Tomar foto'); check(await abre() === '[["b","environment","image/*",false]]', 'también desde un botón y con PDF permitido')
  await p.waitForTimeout(400)
  await p.locator('#bt').click(); await hoja.waitFor(); check(await hoja.getByRole('button', { name: 'Escoger foto o archivo' }).isVisible(), 'con PDF dice «foto o archivo»')
  await p.waitForTimeout(500); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT })
  const url = p.url(); await p.goBack(); await p.waitForTimeout(500); check(!(await hoja.count()) && p.url() === url, '«Atrás» solo cierra la hoja')
  f = p.waitForEvent('filechooser'); await p.locator('#ot').click(); await f; check(!(await hoja.count()), 'los que no son de fotos abren directo')
  await p.waitForTimeout(400)
  await abre(); await p.evaluate(() => { document.querySelector('div[style*="z-index: 55"]').remove(); history.pushState({}, '', '/asistente'); dispatchEvent(new PopStateEvent('popstate')) })
  f = await elige('button[aria-label^="Mandar una foto"]', 'Tomar foto'); const x = JSON.parse(await abre()); check(x.length === 1 && x[0][1] === 'environment', 'Asistente: «Tomar foto» abre la cámara')
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-2.png') })
  await c.close()
}
await b.close(); console.log(mal ? `${mal} mal` : 'Todo bien'); process.exit(mal ? 1 : 0)
