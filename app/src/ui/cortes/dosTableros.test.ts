// Dos tableros con las mismas piezas: lo que se mueve a mano en uno es solo de ese, en el Cotizador, la Lista de cortes y la obra.
import { beforeEach, expect, it } from 'vitest'
import { conTabla, type BPiece } from '../../data/bases'
import { createBusiness } from '../../data/business'
import { lectorPlan, planGuardado } from '../../data/cutlist'
import { newMaterial, newPiece } from '../../data/cutProject'
import { db } from '../../data/db'
import { listOffcuts, removeOffcut, saveOffcuts } from '../../data/offcuts'
import { pieceCodes, planSheets, soloSlot, type SavedPlan, type SheetPlan } from '../../data/sheetPlan'
import type { Business, QuoteJob } from '../../data/types'
import { cutPlan } from '../../data/workshop'
import { hojasDe, mejorAcomodo, type Acomodo } from '../quoterDraft'
import type { Grupo } from './Hojas'
import { slotsDeGrupos } from './materiales'

const base: BPiece[] = [{ n: 'Lateral', l: 700, a: 400, q: 4, e: '----', fiel: true }, { n: 'Repisa', l: 600, a: 300, q: 3, e: '----', fiel: true }]
const rows = [...conTabla(base, 'melamina', 15), ...conTabla(base, 'madera', 18)], hoja = { l: 2440, a: 1220, sierra: 2, refile: 0 }
const A = 'melamina|15', B = 'madera|18'
const movido = (p: SheetPlan): SheetPlan => ({ ...p, aMano: true, terminado: true, sheets: p.sheets.map((s) => ({ ...s, placed: s.placed.map((q) => ({ ...q, y: q.y + 7 })) })) })
const lectores = () => [lectorPlan(rows, [0, 1], hoja), lectorPlan(rows, [2, 3], hoja)]
const conMano = (cual: 0 | 1): SavedPlan => {
  const l = lectores(), [a, b] = l.map((x, i) => ({ ...x.paraGuardar(i === cual ? movido(x()) : x()), mat: [A, B][i] }))
  return JSON.parse(JSON.stringify({ at: '', tablero: a, otros: [b] }))
}

it.each([0, 1] as const)('en el Cotizador cada tablero lee el suyo (a mano el %i)', (cual) => {
  const g = conMano(cual), l = lectores()
  expect(l.map((x) => !!x(g).aMano)).toEqual([cual === 0, cual === 1])
  // Y se guarda igual otra vez.
  const otra = planGuardado({ tableros: [{ key: A, lector: l[0] }, { key: B, lector: l[1] }] }, g)
  expect([otra.tablero, ...otra.otros!].map((s) => !!s!.plan.aMano)).toEqual([cual === 0, cual === 1])
})
it('uno guardado sin decir de qué tablero es del primero, no de los dos', () => {
  const l = lectores(), g = { at: '', tablero: l[0].paraGuardar(movido(l[0]())) }
  expect(l.map((x) => !!x(g).aMano)).toEqual([true, false])
})
it('buscar uno mejor no toca lo movido a mano ni se lo pasa al otro', async () => {
  const l = lectores(), vacio = lectorPlan(rows, [], hoja)
  const a = { rows, veta: false, planes: { board: l[0], mdf: vacio, boardIdx: [], mdfIdx: [] }, tableros: l.map((lector, i) => ({ key: [A, B][i], nombre: '', veta: false, idx: i ? [2, 3] : [0, 1], lector })) } as unknown as Acomodo
  const g = conMano(1), m = (await mejorAcomodo(a, g))!
  expect(m.otros![0].plan).toEqual(g.otros![0].plan)
  expect(hojasDe(a, m).tableros.map((t) => !!t.plan.aMano)).toEqual([false, true])
  // Al soltarlo, la app regresa al suyo.
  expect(hojasDe(a, { at: '', tablero: m.tablero }).tableros.map((t) => !!t.plan.aMano)).toEqual([false, false])
})
it.each([0, 1] as const)('en la Lista de cortes cada material recibe el suyo (a mano el %i)', (cual) => {
  const cfg = { esp: 15, hojaL: 2440, hojaA: 1220, hoja: 500 }
  const grupos = [{ ...newMaterial(cfg), tabla: 'melamina' }, { ...newMaterial(cfg, 'Madera'), esp: 18, tabla: 'madera' }].map((mat, i) => ({ id: mat.id, mat, nombre: '', pieces: base, idx: [0, 1], spec: hoja, opts: {}, cods: pieceCodes(base), n: i, x: newPiece(mat.id) })) as unknown as (Grupo & { mat: ReturnType<typeof newMaterial> })[]
  const ven = (g: typeof grupos) => { const s = slotsDeGrupos(g, conMano(cual)); return g.map((x) => !!lectorPlan(base, [0, 1], hoja)(soloSlot(s[x.id])).aMano) }
  expect(ven(grupos)).toEqual([cual === 0, cual === 1])
  // El orden de los materiales no importa.
  expect(ven([...grupos].reverse())).toEqual([cual === 1, cual === 0])
})

let biz: Business
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'House Lite' }) })
it.each([0, 1] as const)('en la obra cada tablero corta las suyas (a mano el %i)', (cual) => {
  const g = conMano(cual), job = { stage: 'taller', pieces: rows, sheetPlan: g } as unknown as QuoteJob
  const min = (t: string) => Math.min(...cutPlan(undefined, biz, job, 'x').sheets.filter((s) => s.mat?.t === t).flatMap((s) => s.steps.map((p) => p.y)))
  expect([min('melamina'), min('madera')]).toEqual([cual === 0 ? 7 : 0, cual === 1 ? 7 : 0])
})
it('guardar otra vez los retazos de una lista cambia los de antes, sin tocar los demás', async () => {
  const d = (l: number) => ({ l, a: 300, esp: 15, color: 'Blanca', kind: 'tablero' as const, from: 'Lista' }), son = async () => listOffcuts((await db.business.get(biz.id))!).map((o) => o.l).sort()
  await saveOffcuts(biz.id, [d(999)])
  const una = await saveOffcuts(biz.id, [d(500), d(600)])
  await removeOffcut(biz.id, una[0].id)
  await saveOffcuts(biz.id, [d(700)], una.map((o) => o.id))
  expect(await son()).toEqual([700, 999])
})
it('el acomodo rápido no trae marcas de a mano', () => expect(planSheets(base, [0, 1], hoja).aMano).toBeUndefined())
