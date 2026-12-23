// Banco de pruebas de acomodos: `npm run bench:cortes` (o `node scripts/acomodos/correr.mjs salida.json [grupo] [cada N]`).
// Mide el acomodo rápido y el mejorado de la app en más de 1,000 casos y revisa que todos se puedan cortar.
// Con ANTES=archivo.json compara contra una corrida guardada y dice si algo quedó peor.
import { build } from 'vite'
import { fork } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir, availableParallelism } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const aqui = dirname(fileURLToPath(import.meta.url))
const [salida, grupo = '', cada = '1'] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'acomodos-'))
await build({ configFile: false, logLevel: 'error', ssr: { noExternal: true }, build: { ssr: process.env.MIDE ?? join(aqui, 'mide.ts'), outDir: dir, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'mide.mjs' } } } })
const N = Number(process.env.HILOS) || Math.min(4, availableParallelism())
const filas = (await Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => { const p = fork(join(dir, 'mide.mjs'), [String(k), String(N), grupo, cada]); const f = []; p.on('message', (m) => f.push(m)); p.on('exit', (c) => (c ? no(new Error(`hilo ${k}: ${c}`)) : ok(f))) })))).flat().sort((a, b) => a.k - b.k)
if (salida) writeFileSync(salida, JSON.stringify(filas))
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0), pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`
const mejor = (r) => (r.opt ? Math.max(r.opt, 0) : r.cota)
const linea = (n, l) => { const ms = l.map((r) => r.m.ms).sort((a, b) => a - b); return { grupo: n, casos: l.length, 'hojas rápido': sum(l, (r) => r.r.h), 'hojas mejorado': sum(l, (r) => r.m.h), 'mínimo': sum(l, mejor), 'en el mínimo': pct(l.filter((r) => r.m.h <= mejor(r)).length, l.length), 'uso': pct(sum(l, (r) => r.area), sum(l, (r) => r.m.h * r.hoja + r.m.ret)), 'uso sin el retazo': pct(sum(l, (r) => r.area), sum(l, (r) => r.m.h * r.hoja + r.m.ret - r.m.sobra)), 'equiv.': sum(l, (r) => r.m.h - r.m.sobra / r.hoja).toFixed(1), cortes: sum(l, (r) => r.m.cortes), 'ms mitad': Math.round(ms[ms.length >> 1]), 'ms máx': Math.round(ms.at(-1)), fallas: l.filter((r) => r.errs.length).length } }
console.table([...new Set(filas.map((r) => r.grupo))].map((g) => linea(g, filas.filter((r) => r.grupo === g))).concat(linea('TODO', filas)))
for (const r of filas.filter((x) => x.errs.length).slice(0, 10)) console.log('FALLA', r.n, r.errs.slice(0, 3))
if (process.env.ANTES) {
  const a = new Map(JSON.parse(readFileSync(process.env.ANTES, 'utf8')).map((r) => [r.k, r]))
  const par = filas.filter((r) => a.has(r.k)), d = (f) => par.filter((r) => f(r.m, a.get(r.k).m, r))
  const eq = (m, r) => m.h - m.sobra / r.hoja
  console.log(`Contra ${process.env.ANTES}: ${par.length} casos · menos hojas ${d((x, y) => x.h < y.h).length} · más hojas ${d((x, y) => x.h > y.h).length} · mismas hojas con retazo más grande ${d((x, y, r) => x.h === y.h && eq(x, r) < eq(y, r) - 1e-3).length} · con retazo más chico ${d((x, y, r) => x.h === y.h && eq(x, r) > eq(y, r) + 1e-3).length} · hojas ${sum(par, (r) => a.get(r.k).m.h)} → ${sum(par, (r) => r.m.h)} · equiv. ${sum(par, (r) => eq(a.get(r.k).m, r)).toFixed(1)} → ${sum(par, (r) => eq(r.m, r)).toFixed(1)}`)
  for (const r of d((x, y) => x.h > y.h).slice(0, 10)) console.log('PEOR', r.n, a.get(r.k).m.h, '→', r.m.h)
}
