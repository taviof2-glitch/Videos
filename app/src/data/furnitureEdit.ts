// Cambiar un mueble ya cotizado o en obra (editor 3D). Cada mueble de la cotización tiene su lugar (`Slot`): de ahí se lee, se
// ve qué pasaría y se guarda. La cotización, el 3D y el despiece salen siempre del mismo mueble, y un precio ya acordado no se mueve.
import type { SobraAviso } from './avisoSobrantes'
import { acomodoDe, baseTitle, calcBaseOnce, defaultValues, fieldIssues, faltaPatas, LISTA_NOTE, medidas, nombreBase, STD_NOTE, templateOf, type BaseState, type Taller } from './bases'
import { sellarBase, sinTvBase } from './carpentry'
import { crearGuardado } from './crear3D'
import { db } from './db'
import { conMuros, conRuedas, DESIGN_KEY, jaladeraDe } from './design'
import { movidos } from './designMove'
import { firmaMuebles, stamped } from './edits'
import { mutateJob } from './jobs'
import { DEFAULT_KITCHEN, KIND_NAME, kitchenTitle, modDoors, modDrawers, modHeight, modulesOf, walls, type KitchenState, type KModule } from './kitchen'
import { layoutKitchen } from './kitchen3d'
import { cmTexto } from './medida'
import { abrirGuardada, calcQuote, costsFor, lineOf, partidoDe, quoterSettings, saveQuoterQuote, savedPrice, todayBase, todayParts, type QLine, type QuoterForm } from './quoter'
import { getQuoteItems, quoteLock, quoteTotals } from './quotes'
import { descDe } from './resumenMueble'
import { conSobrantes } from './sobrantes'
import { stableKey } from './stableKey'
import { toDesign } from './toDesign'
import type { Business, Quote, QuoteItem, QuoteJob, QuoterSnapshot, View3D } from './types'
import { makeView } from './view3d'
import { cambiosDe, cambiosHerrajes, conOtroMueble, shopData, stateOf, tallerNuevo, type ShopData } from './workshop'

/** El lugar de un mueble en su cotización: el de pantalla, una de sus partes, un producto de la lista o una parte de ese producto. */
export type Slot = 'main' | `part:${number}` | `line:${number}` | `line:${number}:part:${number}`

const formMain = (s: QuoterSnapshot) => s as unknown as QuoterForm
function lugar(slot: Slot): { line?: number; part?: number } | undefined {
  const m = /^(?:main|line:(\d+)(?::part:(\d+))?|part:(\d+))$/.exec(slot)
  if (!m) return undefined
  const part = m[2] ?? m[3]
  return { ...(m[1] !== undefined && { line: Number(m[1]) }), ...(part !== undefined && { part: Number(part) }) }
}
function baseEn(s: QuoterSnapshot | undefined, slot: Slot): BaseState | undefined {
  const l = lugar(slot)
  if (!s || !l || (l.line === undefined && s.soloLineas)) return undefined
  const f = l.line === undefined ? formMain(s) : s.lines?.[l.line]?.form
  return l.part === undefined ? f?.base : f?.parts?.[l.part]?.base
}

export const huellaMueble = (b: BaseState): string => stableKey(b)
/** Lo que hay en ese lugar: su mueble o, si se cotizó sin piezas, el que se le arma (`creado`). */
type Hoy = { base: BaseState; huella: string; creado?: { form: QuoterForm; avisos: string[]; antes: QuoterForm } }
function hoyEn(s: QuoterSnapshot | undefined, slot: Slot, business?: Business): Hoy | undefined {
  const base = baseEn(s, slot), l = lugar(slot)
  if (base) return { base, huella: huellaMueble(base) }
  const c = business && l && l.part === undefined ? crearGuardado(s, l.line, business) : undefined
  // Su 3D se arma de nuevo cada vez: la huella es la de lo que está guardado.
  return !c || 'no' in c ? undefined : { base: c.base, huella: stableKey([c.antes.type, c.antes.q, c.antes.med, c.antes.simple, c.antes.desk, c.antes.nido, c.antes.recep, c.antes.cub, c.antes.pint, c.antes.mat, c.antes.sinFondo, c.antes.suave, ...(slot === 'main' ? [s?.cut?.spec, s?.cut?.girar] : [])]), creado: c }
}

/** Todos los muebles de la cotización que se pueden cambiar en 3D, con su nombre. */
export function mueblesDe(q: Pick<Quote, 'quoter'>): { slot: Slot; nombre: string; base: BaseState }[] {
  const s = q.quoter
  if (!s) return []
  const de = (f: QuoterForm, pre: '' | `line:${number}`, nombre?: string) => [
    ...(f.base ? [{ slot: (pre || 'main') as Slot, nombre: nombre ?? nombreBase(f.base), base: f.base }] : []),
    ...(f.parts ?? []).flatMap((p, i) => (p.base ? [{ slot: `${pre ? `${pre}:` : ''}part:${i}` as Slot, nombre: p.name || nombreBase(p.base), base: p.base }] : [])),
  ]
  return [...(s.soloLineas ? [] : de(formMain(s), '')), ...(s.lines ?? []).flatMap((l, i) => de(l.form, `line:${i}`, l.name))]
}

/** El mueble guardado en ese lugar, con su huella para saber al guardar si nadie lo cambió mientras tanto. No escribe nada. */
export function leerMueble(q: Pick<Quote, 'quoter'>, slot: Slot, business?: Business): { base: BaseState; huella: string; /** Se cotizó sin piezas y este 3D se le acaba de armar: lo que hay que saber. */ nuevo?: string[] } | undefined {
  const h = hoyEn(q.quoter, slot, business)
  return h && { base: structuredClone(h.base), huella: h.huella, ...(h.creado && { nuevo: h.creado.avisos }) }
}

// ── El mueble nuevo en su lugar ─────────────────────────────────────────────────────────────────────────────────────

/** Se cambia el mueble, no con qué reglas se armó: sigue con el candado que tenía el de antes. */
function conSuSello(antes: BaseState, b: BaseState): BaseState {
  const tv = antes.opts.tv ?? antes.kitchen?.tv
  return tv ? sellarBase(b, tv) : sinTvBase(b)
}
/** Lo que no deja guardar el mueble: una medida mal, algo que no cabe o las patas sin su alto. */
function problema(b: BaseState, { cfg }: Pick<Conf, 'cfg'>): string | undefined {
  const mal = Object.values(fieldIssues(b, {}, cfg)).find((x) => x.level === 'error')
  if (mal) return mal.text
  if (faltaPatas(b)) return 'Di de qué alto son las patas de madera.'
  if (b.key !== DESIGN_KEY) return undefined
  const l = dibujaDiseno(b, cfg)
  return l.ok ? undefined : l.faltas[0]?.texto ?? l.notes.at(-1) ?? 'Lo que lleva el mueble no cabe con esas medidas.'
}

type Conf = ReturnType<typeof quoterSettings>
type ConBase = Pick<QuoterForm, 'base' | 'parts' | 'xmat' | 'xhrs'> & { std?: { mat: number; hrs: number } }
/** El trabajo al costo de hoy, con los extras que ya traía (igual que al abrirlo en el Cotizador). */
function alDia<T extends ConBase>(f: T, { cfg, over }: Conf): T {
  if (f.base) return { ...f, ...todayBase(cfg, { ...f, base: f.base }, over) }
  return f.parts?.length ? { ...f, ...todayParts(cfg, { ...f, parts: f.parts }, over) } : f
}
/** El trabajo con otro mueble: el material y las horas del mueble cambian, los extras del dueño se quedan. */
function conBase<T extends ConBase>(f0: T, part: number | undefined, base: BaseState, k: Conf): T {
  const f = alDia(f0, k), cfg = costsFor(k.cfg, k.over, 'otro'), r = calcBaseOnce(base, cfg)
  const mueve = (a: { material: number; hours: number }) => ({ xmat: Math.max(0, f.xmat - a.material) + r.material, xhrs: Math.max(0, f.xhrs - a.hours) + r.hours })
  if (part === undefined) return { ...f, base, ...mueve(calcBaseOnce(f.base!, cfg)), suave: base.opts.suave }
  const p = f.parts![part], name = descDe(p.base, base, p.name) || baseTitle(base)
  return { ...f, parts: f.parts!.map((x, i) => (i === part ? { ...x, base, material: r.material, hours: r.hours, name } : x)), ...mueve(p) }
}

/** Un precio puesto por el dueño se mueve en la misma proporción que el sugerido ($50 cerrados), como en el Cotizador. */
const enProporcion = (cents: number, antes: number, ahora: number): number =>
  cents === antes ? ahora : cents <= 0 || antes === ahora ? cents : Math.max(5000, Math.round((cents * ahora) / Math.max(1, antes) / 5000) * 5000)

/** Un producto de la lista con su mueble cambiado. `fijo`: su precio y su texto ya se acordaron, solo cambia lo que cuesta hacerlo. */
function lineaCon(l: QLine, part: number | undefined, base: BaseState, k: Conf, fijo: boolean, creado?: QuoterForm): QLine {
  const { cfg, types, mats, over } = k, form = conBase(creado ?? l.form, part, base, k)
  const antes = lineOf(cfg, types, l.form, mats, over), otra = lineOf(cfg, types, form, mats, over), err = calcQuote(cfg, types, form, mats, over).error
  if (err) throw new Error(err)
  if (fijo) return { ...l, form, costCents: otra.costCents, materialCents: otra.materialCents, hours: otra.hours }
  // El texto que se le puso a mano al artículo traía las medidas de antes: se queda su nombre y lo demás se vuelve a escribir.
  const { mano, ...resto } = l, suyo = mano?.name?.split(' · ')[0].trim()
  return { ...resto, ...otra, name: suyo || (l.name === antes.name ? otra.name : l.name), priceCents: enProporcion(l.priceCents, antes.priceCents, otra.priceCents) }
}

/** La cotización guardada con el mueble cambiado y el mismo precio, título y artículos. */
function quoterFijo(s: QuoterSnapshot, slot: Slot, base: BaseState, k: Conf, creado?: Hoy['creado']): QuoterSnapshot {
  const { line, part } = lugar(slot)!, { sheetPlan: _s, ...q } = s
  if (line !== undefined) {
    const lines = s.lines!.map((l, i) => (i === line ? lineaCon(l, part, base, k, true, creado?.form) : l))
    return { ...q, lines, costCents: Math.max(0, s.costCents + lines[line].costCents - s.lines![line].costCents) }
  }
  const f = creado?.antes ?? formMain(s), n = conBase(creado?.form ?? { ...f, std: s.std }, part, base, k), costo = (x: QuoterForm) => calcQuote(k.cfg, k.types, x, k.mats, k.over)
  const r = costo(n)
  if (r.error) throw new Error(r.error)
  const b = part === undefined ? calcBaseOnce(base, costsFor(k.cfg, k.over, 'otro')) : undefined
  if (creado) {
    // Ya no va por medidas: se quita lo de antes para que el taller corte solo las piezas del mueble.
    const { med: _m, simple: _i, desk: _d, nido: _n, recep: _r, cut: _c, mat: _t, sinFondo: _f, sketch: _k, ...r0 } = q
    return { ...r0, type: n.type, q: n.q, suave: n.suave, pint: n.pint, cub: n.cub, xmat: n.xmat, xhrs: n.xhrs, tv: n.tv, base, std: { mat: b!.material, hrs: b!.hours }, costCents: Math.max(0, s.costCents + r.costCents - costo(f).costCents) }
  }
  return {
    ...q, xmat: n.xmat, xhrs: n.xhrs, suave: n.suave, ...(n.parts && { parts: n.parts }), ...(b && { base, std: { mat: b.material, hrs: b.hours }, desc: descDe(s.base, base, s.desc) }),
    costCents: Math.max(0, s.costCents + r.costCents - costo(f).costCents),
  }
}

type Abierta = { form: QuoterForm; x: Parameters<typeof saveQuoterQuote>[2]; totalCents: number; avisos: string[] }
/** Lo mismo que abrirla en el Cotizador, cambiarle ese mueble y guardarla: con su precio de hoy, y los demás productos con el que ya tenían. */
function abierta(q: Quote, items: QuoteItem[], business: Business, slot: Slot, base: BaseState, k: Conf, creado?: Hoy['creado']): Abierta {
  const s = q.quoter!, { line, part } = lugar(slot)!, g = abrirGuardada(business, q, items), avisos: string[] = [], { cfg, types, mats, over } = k
  // Lo armado nuevo es del mueble principal solo si ese es el que se edita.
  const nuevo = line === undefined ? creado : undefined, antes = nuevo?.antes ?? formMain(s), hoy = alDia({ ...antes, std: s.std }, k), was = g.sinPantalla ? undefined : savedPrice(business, q, g.lines, g.more)
  const precio = (f: QuoterForm) => calcQuote(cfg, types, f, mats, over)
  let form: QuoterForm = hoy, lines = g.lines, desc = s.desc, held = s.mine ? s.mine.sugCents || undefined : was?.mainCents, mio = s.mine && (was?.mainCents ?? s.mine.cents)
  if (line !== undefined) {
    const suya = s.lines![line], i = lines.findIndex((l) => l.form === suya.form)
    if (i < 0) throw new Error('Ese mueble se quitó de la cotización.')
    const l = lineaCon(lines[i], part, base, k, false, creado?.form), p = partidoDe(suya.form)
    if (p) avisos.push(DOS_CUERPOS)
    if (lines[i].priceCents !== lineOf(cfg, types, suya.form, mats, over).priceCents) avisos.push(PRECIO_SUYO)
    lines = lines.map((x, j) => (j === i ? l : x))
  } else {
    if (g.sinPantalla) throw new Error('Ese mueble se quitó de la cotización.')
    if (partidoDe(antes)) avisos.push(DOS_CUERPOS)
    form = conBase(nuevo?.form ?? { ...antes, std: s.std }, part, base, k)
    if (part === undefined) desc = descDe(s.base, base, s.desc)
    const r = precio(form)
    if (r.error) throw new Error(r.error)
    if (mio !== undefined) { mio = enProporcion(mio, held ?? precio(hoy).priceCents, r.priceCents); avisos.push(PRECIO_SUYO) }
    if (g.descuentoCents > 0) avisos.push('Tenía un descuento puesto a mano: con el cambio sale con su precio completo.')
    held = undefined
  }
  const pantalla = g.sinPantalla ? 0 : (mio ?? held ?? precio(form).priceCents) + (was?.projectCents ?? 0)
  const { totalCents } = quoteTotals([{ quantity: 1, unitPriceCents: pantalla + lines.reduce((a, l) => a + l.priceCents, 0) }], q.taxRate)
  return {
    form, totalCents, avisos,
    x: {
      quoteId: q.id, customer: '', phone: '', sinNombre: true, description: desc, delivery: s.delivery, iva: q.taxRate > 0, ivaRate: q.taxRate, lines, soloLineas: g.sinPantalla, sumMore: s.sumMore !== false, sketch: !!s.sketch,
      ...(s.cut && !nuevo && { cutPrefs: { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: g.more } }), ...(s.kmAntes !== undefined && { kmAntes: s.kmAntes }), ...(s.serv && s.std && { propio: s.std }),
      ...(held !== undefined && { heldCents: held }), ...(mio !== undefined && { myPriceCents: mio, myExtras: s.mine?.extras }),
      ...(s.deliveryAuto && s.deliveryFrom && s.deliveryTo && { deliveryWin: { from: s.deliveryFrom, to: s.deliveryTo } }),
    },
  }
}
const PRECIO_SUYO = 'Tenías tu propio precio: se mueve en la misma proporción que el mueble.'
const DOS_CUERPOS = 'Este mueble va en dos cuerpos: revisa que el otro siga quedando bien.'

// ── Ver qué pasa antes de guardar ───────────────────────────────────────────────────────────────────────────────────

type Obra = { id: string; job: QuoteJob }
/** La obra de esa cotización: vive en ella o, en las de antes, en su venta. */
async function obraDe(q: Quote): Promise<Obra | undefined> {
  if (q.job) return { id: q.id, job: q.job }
  const t = q.transactionId ? await db.txn.get(q.transactionId) : undefined
  return t?.job && !t.deletedAt ? { id: t.id, job: t.job } : undefined
}

export type VistaPrevia = {
  /** Qué piezas y herrajes cambian, en palabras del taller. Vacío: nada que cortar cambia. */
  cambios: string[]
  /** Lo mismo pero solo por lo que él movió, si además el mueble se acaba de pasar a piezas. */
  suyos?: string[]
  /** Qué medidas del mueble completo movió: «Ancho: 130 cm (antes 150)». */
  mide: string[]
  /** Qué cambió de lugar: «Cajón: pasó de la columna 1 a la columna 3». */
  movio?: string[]
  /** El total de hoy y el que quedaría al guardar (con IVA). Con el precio ya acordado son iguales. */
  antesCents: number; ahoraCents: number
  /** Por qué el precio no se mueve. */
  precioFijo?: string
  /** Con el precio fijo: cuánto más (o menos) valdría hoy por lo que él le cambió, sin IVA, por si se cobra aparte. Lo que sube o baja solo por pasarlo a piezas no cuenta. */
  diferenciaCents: number
  avisos: string[]
  /** Consejos del taller (puertas anchas, piezas que no caben en la hoja): van aparte para que no tapen lo importante. */
  normas: string[]
  /** Tiene obra: ahí se puede anotar la diferencia como cambio pedido. */
  obra?: true
  /** No se puede guardar así, y por qué. */
  error?: string
  /** No cambió nada: no hay qué guardar. */
  igual?: true
}

const FORMA = { lineal: 'recta', L: 'en L', U: 'en U', paralela: 'paralela' }
/** «Cajonera de 60 cm con 3 cajones»: como se le dice al cliente. */
function nombreModulo(m: KModule): string {
  const c = modDrawers(m), p = modDoors(m), alto = m.kind === 'alacena' || m.kind === 'torre' ? ` × ${cmTexto(modHeight(m))} de alto` : ''
  return `${KIND_NAME[m.kind]} de ${cmTexto(m.ancho)} cm${alto}${m.kind === 'bajo' || m.kind === 'alacena' ? (p ? ` (${p} ${p === 1 ? 'puerta' : 'puertas'})` : ' (abierto)') : c ? ` (${c} ${c === 1 ? 'cajón' : 'cajones'})` : ''}`
}
/** Qué cambia de una cocina: su forma, sus paredes y sus módulos. */
function cambiaLaCocina(a: KitchenState, b: KitchenState): string[] {
  const out: string[] = a.forma === b.forma ? [] : [`Forma: ${FORMA[b.forma]} (antes ${FORMA[a.forma]})`], wa = walls(a), wb = walls(b)
  for (const w of ['A', 'B', 'C'] as const) {
    if (wa.includes(w) && wb.includes(w)) { if (a.paredes[w] !== b.paredes[w]) out.push(`Pared ${w}: ${cmTexto(b.paredes[w])} cm (antes ${cmTexto(a.paredes[w])})`) } else if (wb.includes(w)) out.push(`Pared ${w}: ${cmTexto(b.paredes[w])} cm (antes no llevaba)`)
  }
  const cuenta = (k: KitchenState) => modulesOf(k).reduce((r, m) => { const n = nombreModulo(m); return r.set(n, (r.get(n) ?? 0) + 1) }, new Map<string, number>()), x = cuenta(a), y = cuenta(b)
  const dif = (p: Map<string, number>, q: Map<string, number>) => [...p].flatMap(([n, c]) => { const d = c - (q.get(n) ?? 0); return d > 0 ? [d > 1 ? `${d} × ${n}` : n] : [] }), entra = dif(y, x), sale = dif(x, y)
  return [...out, ...(entra.length ? [`Módulos que entran: ${entra.join(', ')}`] : []), ...(sale.length ? [`Módulos que salen: ${sale.join(', ')}`] : [])]
}
/** Las medidas de afuera que cambian, del piso hasta arriba, en centímetros. */
export function cambiaDeMedida(antes: BaseState, ahora: BaseState): string[] {
  if (antes.key === 'cocina' && ahora.key === 'cocina') return cambiaLaCocina(antes.kitchen ?? DEFAULT_KITCHEN, ahora.kitchen ?? DEFAULT_KITCHEN)
  const a = medidas(antes), b = medidas(ahora)
  return ([['Ancho', a.W, b.W], ['Alto', a.total, b.total], ['Fondo', a.D, b.D]] as const).flatMap(([n, x, y]) => (x === y ? [] : [`${n}: ${cmTexto(y)} cm (antes ${cmTexto(x)})`]))
}

/** Cómo se anota el cambio en la obra, que es lo que el cliente acepta: primero las medidas; si no cambian, lo que pasó de un lado a otro y luego las piezas. */
export const textoCambio = (nombre: string, v: Pick<VistaPrevia, 'mide' | 'movio' | 'cambios' | 'suyos'>): string => `${nombre}: ${v.mide.join('. ') || v.movio?.join('. ') || (v.suyos ?? v.cambios)[0] || 'cambio en el mueble'}`

/** Las notas del mueble que hay que leer antes de guardar y, aparte, los consejos del taller. Lo que dicen dos se dice una vez. */
export function separaNotas(notas: string[]): { avisos: string[]; normas: string[] } {
  const hay = (re: RegExp) => notas.some((n) => re.test(n)), puerta = /^Una puerta queda de/, hoja = /^El mueble mide más que una hoja/, deNorma = (n: string) => n.startsWith(STD_NOTE)
  const sin = notas.filter((n) => !(deNorma(n) && n.startsWith(`${STD_NOTE}Puerta de`) && hay(puerta)) && !(hoja.test(n) && notas.some((x) => deNorma(x) && x.includes('no cabe en una hoja'))))
  const norma = (n: string) => deNorma(n) || puerta.test(n) || hoja.test(n)
  return { avisos: sin.filter((n) => !norma(n)), normas: sin.filter(norma).map((n) => (deNorma(n) ? n.slice(STD_NOTE.length) : n)) }
}

/** Qué pasaría al guardar ese mueble: piezas, precio y lo que hay que saber antes. No escribe nada. */
export async function vistaPrevia(q: Quote, business: Business, slot: Slot, nuevo: BaseState): Promise<VistaPrevia> {
  const out: VistaPrevia = { cambios: [], mide: [], antesCents: q.totalCents, ahoraCents: q.totalCents, diferenciaCents: 0, avisos: [], normas: [] }
  const h = hoyEn(q.quoter, slot, business)
  if (!h) return { ...out, error: YA_NO }
  const viejo = h.base, creado = h.creado, base = conSuSello(viejo, nuevo)
  if (!creado && stableKey(base) === stableKey(viejo)) return { ...out, igual: true }
  // Contra el mueble recién pasado a piezas, sin moverle nada: así lo que él cambió no se revuelve con lo que cambia por pasarlo.
  const k = quoterSettings(business), d = !creado && viejo.key !== DESIGN_KEY && base.key === DESIGN_KEY ? toDesign(viejo, k.cfg) : undefined, pasado = d && !('no' in d) ? conSuSello(viejo, d.base) : creado && viejo
  out.mide = cambiaDeMedida(pasado ?? viejo, base)
  const movio = movidos(pasado ?? viejo, base, k.cfg)
  if (movio.length) out.movio = movio
  const mal = problema(base, k)
  if (mal) return { ...out, error: mal }
  try {
    const obra = await obraDe(q), pago = await quoteLock(q)
    const quoter = quoterFijo(q.quoter!, slot, base, k, creado), despues: Quote = { ...q, quoter }
    const antes = shopData(q, business, obra?.job), taller = tallerNuevo(despues, business, obra?.job)
    out.cambios = [...cambiosHerrajes(antes, taller), ...cambiosDe(antes.pieces, taller.pieces, true)]
    if (pasado) { const t = tallerNuevo({ ...q, quoter: quoterFijo(q.quoter!, slot, pasado, k, creado) }, business, obra?.job); out.suyos = [...cambiosHerrajes(t, taller), ...cambiosDe(t.pieces, taller.pieces, true)] }
    const cfg = costsFor(k.cfg, k.over, 'otro'), ya = creado ? [] : calcBaseOnce(viejo, cfg).built.notes
    // Con el precio ya acordado, el de lista no viene al caso.
    const notas = separaNotas(calcBaseOnce(base, cfg).built.notes.filter((n) => !ya.includes(n) && !((obra || pago) && n.startsWith(LISTA_NOTE))))
    out.avisos.push(...notas.avisos); out.normas = notas.normas
    if (obra || pago) {
      out.precioFijo = pago ? 'Ya tiene pagos o venta: el precio no cambia.' : 'Ya es una obra: el precio no cambia.'
      const { line, part } = lugar(slot)!, precio = (f: QuoterForm) => calcQuote(k.cfg, k.types, f, k.mats, k.over).priceCents
      const f = creado?.antes ?? (line === undefined ? formMain(q.quoter!) : q.quoter!.lines![line].form)
      const hoy = line === undefined ? { ...f, std: q.quoter!.std } as QuoterForm : f, con = (b: BaseState) => precio(conBase(creado?.form ?? hoy, part, b, k))
      out.diferenciaCents = con(base) - (pasado ? con(pasado) : precio(alDia(hoy, k)))
    } else {
      const a = abierta(q, await getQuoteItems(q.id), business, slot, base, k, creado)
      out.ahoraCents = a.totalCents
      out.avisos.push(...a.avisos)
      if (q.options?.length) out.avisos.push('Tiene opciones para el cliente con su precio: revísalas.')
    }
    if (obra) { out.obra = true; out.avisos.push(...avisosObra(obra.job, antes, taller)) }
    if (q.contract?.signature) out.avisos.push('El cliente ya firmó el contrato con el mueble de antes: avísale del cambio.')
    else if (q.acceptedOnline || q.status === 'accepted' || q.status === 'converted') out.avisos.push('El cliente ya la aceptó con el mueble de antes: avísale del cambio.')
    if (q.view3d && vistaCon(despues, q.quoter)?.de !== firmaMuebles(quoter)) out.avisos.push('El 3D del cliente es de todo el cuarto: puede estar atrasado.')
    return out
  } catch (e) {
    return { ...out, error: e instanceof Error ? e.message : 'No se pudo calcular el mueble con esas medidas.' }
  }
}

/** Lo que ya se hizo en la obra y que el cambio puede echar a perder. */
function avisosObra(job: QuoteJob, antes: ShopData, taller: ShopData): string[] {
  const out: string[] = [], cortadas = (j: QuoteJob) => Object.keys(j.pieceState ?? {}).filter((no) => stateOf(j, Number(no)) >= 1).length
  const n = cortadas(job) - cortadas(conOtroMueble(job, antes, taller))
  if (n > 0) out.push(n === 1 ? 'Ya cortaste 1 pieza que no sirve para el mueble nuevo.' : `Ya cortaste ${n} piezas que no sirven para el mueble nuevo.`)
  if (job.pieces?.length && !job.piecesAuto) out.push('Corregiste las piezas a mano: se cambian por las del mueble nuevo.')
  if (job.materialList) out.push('Corregiste a mano la lista de material: revísala, no cambia sola.')
  if (job.materialUse) out.push('Ya se descontó el material de esta obra: revisa si falta o sobra.')
  if (job.signature) out.push('El cliente ya firmó de recibido.')
  return out
}

// ── Guardar ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const YA_NO = 'Ese mueble ya no está en la cotización.'
/** El mueble cambió por otro lado (otra pantalla u otro teléfono) desde que se abrió: hay que volver a abrirlo. */
export class MuebleCambiado extends Error {
  constructor() { super('El mueble cambió mientras lo editabas. Ábrelo otra vez para no perder ese cambio.'); this.name = 'MuebleCambiado' }
}

/**
 * Guarda el mueble cambiado. `huella`: la de `leerMueble` al abrirlo; si ya es otro, no se guarda (`MuebleCambiado`).
 * Una cotización abierta pasa por el Cotizador y toma su precio nuevo. Con pagos, factura u obra no se tocan el precio, los
 * artículos ni la venta; y en una obra la cotización y sus piezas cambian juntas o no cambia nada: las marcas siguen en las
 * piezas que no cambian y las hojas empezadas se quedan. `data`: lo que el taller está enseñando, si se tiene.
 */
export async function cambiarMueble(business: Business, quoteId: string, slot: Slot, nuevo: BaseState, x: { huella: string; data?: ShopData }): Promise<SobraAviso | undefined> {
  const lee = async () => {
    const q = await db.quote.get(quoteId), b = (q && (await db.business.get(q.businessId))) ?? business, h = q && !q.deletedAt ? hoyEn(q.quoter, slot, b) : undefined
    if (!q || !h) throw new Error(YA_NO)
    if (h.huella !== x.huella) throw new MuebleCambiado()
    return { q, viejo: h.base, creado: h.creado, base: conSuSello(h.base, nuevo), b }
  }
  const { q, viejo, creado, base, b } = await lee()
  if (!creado && stableKey(base) === stableKey(viejo)) return undefined
  const mal = problema(base, quoterSettings(b))
  if (mal) throw new Error(mal)
  const obra = await obraDe(q)
  if (!obra && !(await quoteLock(q))) {
    const a = abierta(q, await getQuoteItems(q.id), b, slot, base, quoterSettings(b), creado)
    // El 3D lo rehace `updateQuote`.
    await saveQuoterQuote(b, a.form, a.x)
    return undefined
  }
  return conSobrantes(obra?.id ?? q.id, async () => {
    const { q, viejo, creado, base, b } = await lee(), o = await obraDe(q)
    const quoter = quoterFijo(q.quoter!, slot, base, quoterSettings(b), creado), luego: Quote = { ...q, quoter }, view3d = vistaCon(luego, q.quoter)
    let job: QuoteJob | undefined
    if (o) {
      const hoy = shopData(q, b, o.job), vista = x.data && x.data.de === hoy.de && x.data.acomodoDe === hoy.acomodoDe && stableKey(x.data.pieces) === stableKey(hoy.pieces) ? x.data : hoy
      job = conOtroMueble(o.job, vista, tallerNuevo(luego, b, o.job))
      // La veta que se apuntó del mueble de antes ya no manda si el nuevo lleva otra; una que puso el dueño distinta, sí.
      if (slot === 'main' && job.rotate === !viejo.opts.veta && !viejo.opts.veta !== !base.opts.veta) { const { rotate: _r, ...j } = job; job = j }
    }
    await db.quote.update(q.id, { quoter, edits: stamped(q.edits), ...(view3d && { view3d }), updatedAt: new Date().toISOString() })
    if (o && job && job !== o.job) await mutateJob(o.id, () => job)
  })
}

// ── El 3D guardado ──────────────────────────────────────────────────────────────────────────────────────────────────

const dibujaDiseno = (b: BaseState, cfg?: Taller) => { const { W, total, D } = medidas(b); return { ...acomodoDe({ ...b, values: { ...defaultValues(templateOf(b.key)), ...b.values } }, cfg), W, H: total, D } }
/**
 * El 3D de la cotización con el mueble de ahora: mismo link y mismo color. Solo si la cotización es de un único mueble hecho en
 * el diseñador; el de un cuarto o una casa se queda como está, con la huella de los muebles de los que salió.
 */
export function vistaCon(q: Pick<Quote, 'view3d' | 'quoter'>, antes: QuoterSnapshot | undefined): View3D | undefined {
  const v = q.view3d, s = q.quoter
  if (!v || !s) return v
  const viejo: View3D = { ...v, de: v.de ?? firmaMuebles(antes) }, todos = mueblesDe(q), b = todos[0]?.base
  if (todos.length !== 1 || (s.lines?.length ?? 0) + (s.soloLineas ? 0 : 1) !== 1 || (s.parts?.length ?? 0) > 1 || v.wallColor || v.floorColor) return viejo
  const look = { color: v.color, ...(v.counterColor && { counterColor: v.counterColor }), handle: jaladeraDe(b), ...(b.design?.jala && !b.opts.pushOpen && !b.opts.gola && { jala: b.design.jala }), shaker: b.opts.frente === 'shaker' }
  const con = (n: View3D): View3D => ({ ...n, ...(v.token && { token: v.token }), de: firmaMuebles(s) })
  if (b.key === DESIGN_KEY && v.view === 'frente') { const d = dibujaDiseno(b); return con(makeView(`Mueble ${d.W}×${d.H}×${d.D}`, conMuros(conRuedas(d.boxes, b.opts.apoyo, d.W, d.D), b.design, d.W, d.H, d.D), d, look)) }
  // El de un cuarto o una casa también se ve como cocina: el de la cocina sola lleva su nombre.
  if (b.key === 'cocina' && v.view === 'cocina' && /^Cocina (lineal|paralela|en \S+) \d/.test(v.title)) { const n = b.kitchen ?? DEFAULT_KITCHEN, l = layoutKitchen(n, b.opts.esp); return con(makeView(kitchenTitle(n), l.boxes, l, { ...look, view: 'cocina' })) }
  return viejo
}
/** Vuelve a dibujar el 3D guardado si los muebles cambiaron. Un 3D al día (o sin huella) no se toca. */
export async function refrescaVista(quoteId: string): Promise<void> {
  await db.transaction('rw', db.quote, async () => {
    const q = await db.quote.get(quoteId), v = q?.view3d
    if (!q || q.deletedAt || v?.de === undefined || v.de === firmaMuebles(q.quoter)) return
    const n = vistaCon(q, q.quoter)
    if (n && n.de !== v.de) await db.quote.update(quoteId, { view3d: n, updatedAt: new Date().toISOString() })
  })
}
