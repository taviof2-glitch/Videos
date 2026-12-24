// Un hilo del banco de pruebas (lo lanza `correr.mjs`).
import { improvePlan, planSheets, type SheetPlan } from '../../src/data/sheetPlan'
import { casos } from './casos'
import { revisa } from './revisa'
// Solo el hilo que busca: lo que compila o limpia memoria en otros hilos no lo espera nadie.
const cpu = () => { const u = (process as unknown as { threadCpuUsage(): NodeJS.CpuUsage }).threadCpuUsage(); return (u.user + u.system) / 1000 }
// El tope de seguridad tampoco cuenta lo que espera la máquina. Con LENTO=8 se porta como un teléfono 8 veces más lento.
const lento = Number(process.env.LENTO) || 1
performance.now = () => cpu() * lento
const [hilo, de, grupo, cada] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4], Number(process.argv[5] || 1)]
const solo = process.env.SOLO ? new Set<number>(process.env.SOLO.split(',').map(Number)) : null
const lista = casos().map((c, k) => ({ c, k })).filter((x) => (!solo || solo.has(x.k)) && (!grupo || grupo.split(',').includes(x.c.grupo)) && x.k % cada === 0)
for (const [n, { c, k }] of lista.entries()) {
  if (n % de !== hilo) continue
  const o = { veta: c.veta, ...(c.stock && { stock: c.stock }) }
  const cuenta = (p: SheetPlan, ms: number) => {
    const de0 = p.sheets.filter((s) => !s.size), libres = (de0.length ? de0 : p.sheets).flatMap((s) => s.free).filter((f) => Math.max(f.w, f.h) >= 300 && Math.min(f.w, f.h) >= 100)
    return { h: de0.length, ret: p.sheets.filter((s) => s.size).reduce((a, s) => a + s.size!.l * s.size!.a, 0), sobra: de0.length ? Math.max(0, ...libres.map((f) => f.w * f.h)) : 0, enRet: p.sheets.filter((s) => s.size).reduce((a, s) => a + s.placed.reduce((q, x) => q + x.w * x.h, 0), 0), cortes: p.cutCount, guia: p.ajustes, m: p.cutM, ms, modo: p.mode, optimo: p.optimo, fin: p.terminado }
  }
  const t0 = cpu(), a = planSheets(c.pieces, c.idx, c.sheet, o), t1 = cpu(), b = await improvePlan(c.pieces, c.idx, c.sheet, a, o), t2 = cpu()
  process.send!({ k, n: c.n, grupo: c.grupo, piezas: c.idx.reduce((s, i) => s + c.pieces[i].q, 0), hoja: c.sheet.l * c.sheet.a, area: b.sheets.reduce((s, x) => s + x.placed.reduce((q, p) => q + p.w * p.h, 0), 0), cota: b.bound, opt: c.opt, r: cuenta(a, t1 - t0), m: cuenta(b, t2 - t1), errs: [...revisa(c, a), ...revisa(c, b)] })
}
process.disconnect?.()
