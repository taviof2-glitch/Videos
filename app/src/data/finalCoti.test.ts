// De punta a punta con los costos del dueño: lo que dice el asistente, lo que enseña el Cotizador, lo que se guarda y lo que lee el
// cliente es el mismo precio; y las hojas son las mismas en el Cotizador, la Lista de cortes, la cotización guardada y la obra.
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { gruposDe, materialesDeMueble, slotsDeGrupos, type Lista } from '../ui/cortes/materiales'
import { lectorDe } from '../ui/cortes/Hojas'
import { useCotizador, type Cot } from '../ui/cotizador/useCotizador'
import { draftDeGuardada, entrar, F0, hojasDe, mejorAcomodo, saveQuoterDraft, type QuoterDraft } from '../ui/quoterDraft'
import { prepararCotizacion } from './assistant'
import { createBusiness, getCurrentBusiness } from './business'
import { newMaterial, newProject } from './cutProject'
import { db } from './db'
import { formatMoney } from './money'
import { DEFAULT_FORM, quoterSettings, saveQuoterQuote, type QuoterForm } from './quoter'
import { getQuote, getQuoteItems } from './quotes'
import { soloSlot, type SavedPlan } from './sheetPlan'
import type { Business, QuoteJob } from './types'
import { cutPlan } from './workshop'

const cajon = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => cajon.get(k) ?? null, setItem: (k: string, v: string) => void cajon.set(k, v), removeItem: (k: string) => void cajon.delete(k), clear: () => cajon.clear() } as unknown as Storage

const DUENO = { hoja: 500, fondo: 172.73, hojaL: 2440, hojaA: 1220, esp: 15, sierra: 2, refile: 0, m2Precio: 700, desp: 15, cubML: 950, sueldo: 20000, dias: 24, hDia: 10, gastos: 3000, margen: 30, corr: 50, bisN: 17, bisS: 32, jal: 12, sop: 25, tcD: 5, tcG: 18, pata: 15, push: 45, piston: 180, rueda: 35, rielML: 500, tuboML: 150 }
let biz: Business
beforeEach(async () => {
  cajon.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
  const b = await createBusiness({ name: 'House Lite' })
  await db.business.update(b.id, { quoter: { ...b.quoter, cfg: { ...quoterSettings(b).cfg, ...DUENO } } })
  biz = (await getCurrentBusiness())!
})

function abre(d: QuoterDraft): Cot {
  saveQuoterDraft(biz.id, d)
  let c: Cot | undefined
  const Ver = () => { c = useCotizador(biz); return null }
  renderToString(createElement(MemoryRouter, { initialEntries: ['/cotizador'] }, createElement(Ver)))
  return c!
}
type Hoja = { x: number; y: number; w: number; h: number }[]
/** Las hojas como se cortan: dónde va cada pieza. */
const firma = (hojas: Hoja[]) => hojas.map((s) => s.map((p) => [p.x, p.y, p.w, p.h].map((n) => Math.round(n * 10) / 10).join(',')).sort().join(' ')).sort()
const vista = (c: Cot, plan?: SavedPlan) => { const h = hojasDe(c.acomodo, plan); return [firma(h.board.sheets.map((s) => s.placed)), firma(h.mdf.sheets.map((s) => s.placed))] }
/** Lo que arma la Lista de cortes con lo que le manda el Cotizador. */
function enCortes(c: Cot, plan: SavedPlan) {
  const { cfg } = c, veta = c.acomodo.tableros.length > 1 ? undefined : c.acomodo.veta
  const x = materialesDeMueble(c.acomodo.rows, { mats: [newMaterial(cfg)], pieces: [] }, cfg, { nueva: true, veta, plan })
  const g = gruposDe({ ...newProject(cfg), materials: x.mats, pieces: x.pieces } as Lista, cfg.sierra, cfg.refile), de = slotsDeGrupos(g, plan)
  const hojas = (fondo: boolean) => firma(g.filter((y) => y.mat.esp <= 6 === fondo).flatMap((y) => lectorDe(y)(soloSlot(de[y.id])).sheets.map((s) => s.placed)))
  return [hojas(false), hojas(true)]
}

type Dato = [campo: string, cm: number]
const CASOS: [string, Dato[], number?][] = [
  ['buro', [['ancho', 50]]], ['comoda', []], ['librero', [['ancho', 80], ['alto', 180]]], ['cot_closet', [['ancho', 240]]], ['ropero', [['ancho', 240]]],
  ['closet_corredizo', [['ancho', 240]]], ['cocina', [['paredA', 300]]], ['cocina', [['paredA', 300], ['paredB', 180]]], ['alacena', [['ancho', 80]]], ['coc_bajo', [['ancho', 90]]],
  ['tv_modular', [['ancho', 200]]], ['escritorio', [['ancho', 120]]], ['credenza', []], ['isla', []], ['zapatera', []],
  ['cama', []], ['mesa_centro', [], 2], ['lavabo', [['ancho', 60]]], ['juguetero', []], ['carrito', []],
]
it('son 20 muebles', () => expect(CASOS).toHaveLength(20))

it.each(CASOS)('%s %j: un solo precio y las mismas hojas en todas partes', async (clave, datos, cantidad = 1) => {
  const ficha = { accion: 'nuevo', muebles: [{ clave, cantidad, datos: datos.map(([campo, valor]) => ({ campo, valor, unidad: 'cm', dicho: `${valor} cm`, origen: 'dicho' })), color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: { nombre: 'Lupita', telefono: '', direccion: '', km: null, entrega: '', cierre: '', notas: '' } }
  const dijo = (await prepararCotizacion(biz, ficha, 'cotízame esto'))!
  expect([dijo.abrir, dijo.precioCents > 0]).toEqual([true, true])
  const { draft } = entrar({ v: 1, id: 'x', at: new Date().toISOString(), ...dijo.inbox! }, { draft: {}, form: { ...DEFAULT_FORM, ...F0, q: 1, km: 0, xmat: 0, xhrs: 0 } as QuoterForm, todo: [], vacio: true, solo: false }, biz, [])
  const c = abre(draft), { e } = c
  expect(c.precio.cents).toBe(dijo.precioCents)
  expect(c.text).toContain(formatMoney(dijo.precioCents, biz.currency))
  expect(c.text).not.toMatch(/\d ?mm\b/)
  // Se guarda como lo guarda la pantalla, con el mejor acomodo.
  const plan = (await mejorAcomodo(c.acomodo, e.plan))!, pantalla = vista(c, plan)
  const q0 = await saveQuoterQuote(biz, c.form, { customer: 'Lupita', phone: '', description: e.desc, delivery: e.delivery, iva: e.iva, ivaRate: 16, project: c.project, lines: c.lines, soloLineas: c.solo, sumMore: e.sumMore, propio: e.propio, cutPrefs: e.cutPrefs, sheetPlan: plan })
  const q = (await getQuote(q0.id))!, items = await getQuoteItems(q.id)
  expect(q.totalCents).toBe(dijo.precioCents)
  // Y abierta otra vez.
  const g = abre(draftDeGuardada(biz, q, items, { name: 'Lupita', phone: '' })!.draft)
  expect([g.precio.cents, g.text.includes(formatMoney(dijo.precioCents, biz.currency))]).toEqual([dijo.precioCents, true])
  expect(pantalla[0].length).toBeGreaterThan(0)
  expect(vista(g, g.plan)).toEqual(pantalla)
  expect(enCortes(c, plan)).toEqual(pantalla)
  const obra = cutPlan(q, biz, {} as QuoteJob, 'Mueble').sheets, de = (tablero: boolean) => firma(obra.filter((s) => (s.kind === 'Tablero') === tablero).map((s) => s.steps))
  expect([de(true), de(false)]).toEqual(pantalla)
}, 60000)
