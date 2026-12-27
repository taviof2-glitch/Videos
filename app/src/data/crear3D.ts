// «Crear su 3D» de lo que se cotizó sin piezas (por medidas o por metro). Solo lo arma y dice qué cambia: nada se pone hasta que él diga.
import { acomodoDe, conTablero, defaultOpts, fieldIssues, TABLERO_LABEL, templateOf, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { cutList, DEFAULT_SPECS, KIND_LABEL, type CutSpec } from './cutlist'
import { DESIGN_KEY } from './design'
import { CUBIERTA_ESP } from './designEdit'
import { calcQuote, DEFAULT_FORM, DESK_KEY, MEASURED_KIND, NIDO_KEY, opcionesQueCuentan, quoterSettings, receptionState, RECEPTION_KEY, SIMPLE_KEY, type QuoterForm } from './quoter'
import { armaDiseno, toDesign } from './toDesign'
import { closetPorMedidas, closetPorMetro, sencilloPorMedidas, type Creado3D } from './toDesign/closetsCotizados'
import { armando } from './toDesign/comun'
import { muebleMedido } from './toDesign/medidos'
import { baseCamaMedida, escritorioMedido } from './toDesign/mesas'
import { cmTexto } from './medida'
import type { Business, QuoterSnapshot } from './types'
import { formDeBase } from './ficha'

export type OtroCalculo = { form: QuoterForm; cents: number; exacto: boolean; /** Grosor y veta, cuando van en el despiece y no en el mueble. */ prefs?: { grosor: number; girar: boolean }; /** Lo elegido que el otro cálculo no puede llevar. */ falta: string[] }
/** Lo que se le agregó encima al mueble: material y horas que no son suyas. */
export const extrasDeForm = (f: QuoterForm, business: Business) => { const suyo = f.base && formDeBase(f.base, business); return { mat: Math.max(0, f.xmat - (suyo?.xmat ?? 0)), hrs: Math.max(0, f.xhrs - (suyo?.xhrs ?? 0)) } }
/** Pone en el otro cálculo lo que ya se había escogido: extras, tablero, grosor, veta y cierre. */
export function conLoMismo(de: QuoterForm, a: QuoterForm, business: Business, prefs?: { grosor: number; girar: boolean }): Pick<OtroCalculo, 'form' | 'prefs' | 'falta'> {
  const { cfg, types, mats } = quoterSettings(business), extra = extrasDeForm(de, business), falta: string[] = [], con = (f: QuoterForm): QuoterForm => ({ ...f, km: de.km, xmat: f.xmat + extra.mat, xhrs: f.xhrs + extra.hrs })
  if (a.base) {
    const tablero = de.pint || /mdf|pintar|laca/i.test(de.mat ?? '') ? 'mdf' as const : /madera/i.test(de.mat ?? '') ? 'madera' as const : undefined
    if (de.mat && !tablero) falta.push(de.mat)
    const o = { ...(tablero ? conTablero(a.base.opts, tablero) : a.base.opts), suave: de.suave }
    return { form: con({ ...a, ...formDeBase({ ...a.base, opts: { ...o, ...(prefs && prefs.grosor > 15 && { esp: Math.max(o.esp, prefs.grosor) }), ...(prefs && !prefs.girar && { veta: true }) } }, business, de.km) }), falta }
  }
  const o = de.base?.opts, que = o?.tablero && o.tablero !== 'melamina' ? o.tablero : undefined, mat = que && mats.find((m) => m.n.toLowerCase().includes(que)), form: QuoterForm = { ...a, suave: de.suave, ...(mat && { mat: mat.n }), ...(que === 'mdf' && { pint: true }) }
  if (que && !(mat && opcionesQueCuentan(cfg, types, form).mat)) falta.push(TABLERO_LABEL[que])
  return { form: con(form), falta, ...(o && (o.esp !== 15 || o.veta) && { prefs: { grosor: o.esp, girar: !o.veta } }) }
}

export type Para3D = { form: QuoterForm; avisos: string[]; /** Lo que vale hoy así y lo que valdría en 3D (centavos). */ antesCents: number; ahoraCents: number }
/** Ese trabajo se cotiza sin piezas pero sí es un mueble: se le puede ofrecer su 3D. */
export const sinPiezas = (form: QuoterForm): boolean => !form.base && !form.serv && !form.parts?.length && !!(form.med || form.simple || form.desk || form.nido || (form.type === RECEPTION_KEY && form.recep) || form.type in MEASURED_KIND)
const nuevo = (por: 'medidas' | 'metro') => `Se cotizó por ${por}, así que este 3D se armó nuevo con sus mismas medidas. Revisa dónde quedó cada cosa antes de cortar.`

/** Lo ya guardado con el precio por metro de antes conserva sus reglas: abrir su 3D no le mueve el precio. */
const tvDe3D = (form: QuoterForm): 3 | 4 | 5 => (form.tv === 3 || form.tv === 4 ? form.tv : 5)
function arma(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Creado3D {
  const { cfg, types } = quoterSettings(business), suave = form.suave
  if (form.type === SIMPLE_KEY && form.simple) return sencilloPorMedidas(form.simple, cfg)
  if (form.type === 'closet') return form.med && cut ? closetPorMedidas(cut, cfg, { suave, tv: tvDe3D(form) }) : closetPorMetro(form.q, cfg, { suave, tv: tvDe3D(form), sinFondo: form.sinFondo, paredes: form.paredes })
  // La barra de recepción ya sale con sus piezas: se pasa tal cual.
  if (form.type === RECEPTION_KEY && form.recep) { const d = toDesign(receptionState(form.recep, cfg, form.q, suave, tvDe3D(form)), cfg); return 'no' in d ? d : { base: d.base, avisos: d.perdidas } }
  const suelto = form.type === DESK_KEY && form.desk ? { a: escritorioMedido(form.desk, cfg.esp), key: 'cot_escritorio', nombre: 'Escritorio' } : form.type === NIDO_KEY && form.nido ? { a: baseCamaMedida(form.nido, cfg.esp), key: 'cot_base_nido', nombre: 'Base de cama' } : undefined
  if (suelto) {
    if ('no' in suelto.a) return suelto.a
    const base = armaDiseno(suelto.a, { key: suelto.key, nombre: suelto.nombre, values: {}, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), suave, tv: tvDe3D(form) }, mide: suelto.a.mide! }), L = acomodoDe(base, cfg)
    return L.ok && !L.faltas.length ? { base, avisos: [nuevo('medidas')] } : { no: `Con estas medidas no se puede armar pieza por pieza. ${L.faltas.map((f) => f.texto).join(' ')}`.trim() }
  }
  // Los demás por medidas (cocina, TV, librero, baño, barra): sus mismos módulos, puertas, cajones y repisas. Por metro solo se sabe el largo.
  const kind = MEASURED_KIND[form.type], esp = Math.max(form.med?.grosor || cfg.esp, prefs?.grosor ?? 0)
  if (!kind) return { no: 'Está cotizado por medidas; ese todavía no se edita en 3D.' }
  if (!form.med && !(form.q >= 0.3)) return { no: 'Para armar su 3D dile primero cuántos metros mide (de 30 cm en adelante).' }
  const s: CutSpec = { ...(form.med ? cut ?? form.med : { ...DEFAULT_SPECS[kind], largo: Math.round(form.q * 1000) / 10 }), kind, tv: tvDe3D(form) }
  const cub = form.cub && (types[form.type]?.cub ?? (kind === 'bajo' ? 1 : 0)) > 0 ? { mat: 'post' as const, esp: CUBIERTA_ESP.post, vuelo: { f: 20, i: 0, d: 0 } } : undefined
  const a = armando(tvDe3D(form) >= 5, () => muebleMedido(s, esp, { cubierta: cub, sinFondo: form.sinFondo })), base = armaDiseno(a, { key: `cot_${kind}`, nombre: types[form.type]?.n ?? KIND_LABEL[kind], values: { ancho: a.mide!.ancho }, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), suave, esp, ...((form.sinFondo || s.sinFondo) && { fondo: 'ninguno' as const }), tv: tvDe3D(form) }, mide: a.mide! })
  const L = acomodoDe(base, cfg), mal = [...new Set([...L.faltas.map((f) => f.texto), ...Object.values(fieldIssues(base, {}, cfg)).filter((i) => i.level === 'error').map((i) => i.text)])]
  if (!L.ok || mal.length) return { no: `Con estas medidas no se puede armar pieza por pieza. ${mal.join(' ')}`.trim() }
  const van = (re: RegExp) => cutList({ ...s, tv: 4 }).filter((p) => re.test(p.name)).reduce((n, p) => n + p.qty, 0), puertas = van(/^Puerta/), cajones = van(/^Frente de cajón/), repisas = van(/^Repisa|^Entrepaño/), divisiones = van(/^División/), cuantas = (...partes: string[]) => L.boxes.filter((b) => partes.includes(b.ref?.part ?? '')).length, tiene = cuantas('repisa', 'repisa_fija'), parte = cuantas('division')
  if (L.puertas !== puertas || L.cajones !== cajones) return { no: `Con estas medidas no caben sus ${puertas} puertas y ${cajones} cajones: corrige las medidas y vuelve a intentar.` }
  return { base, avisos: [nuevo(form.med ? 'medidas' : 'metro'), ...(form.med ? [] : [`Solo se sabían sus metros: se puso de ${cmTexto(s.alto * 10)} cm de alto y ${cmTexto(s.fondo * 10)} de fondo. Cámbialo a sus medidas de verdad.`]), ...(tiene !== repisas ? [`Repisas: por medidas llevaba ${repisas}, en 3D lleva ${tiene}.`] : []), ...(parte !== divisiones ? [`Divisiones: por medidas llevaba ${divisiones}, en 3D lleva ${parte}.`] : [])] }
}
/** El mueble en pantalla armado en 3D con lo que ya se le había escogido, qué hay que saber y su precio de antes y de ahora. */
export function crear3D(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Para3D | { no: string } | undefined {
  if (!sinPiezas(form)) return undefined
  if (form.partido) return { no: 'Va en dos cuerpos: todavía no se puede editar en 3D.' }
  const d = arma(form, cut, business, prefs)
  if ('no' in d) return d
  const { cfg, types, mats, over } = quoterSettings(business), iguales = !form.med && form.type in MEASURED_KIND ? 1 : Math.max(1, Math.round(form.q))
  const tv = tvDe3D(form), base = sellarBase({ ...d.base, opts: { ...d.base.opts, iguales } }, tv), x = conLoMismo(form, { ...DEFAULT_FORM, type: 'otro', q: 1, tv, base }, business, prefs)
  const cents = (f: QuoterForm) => calcQuote(cfg, types, f, mats, over).priceCents
  return { form: x.form, avisos: [...d.avisos, ...(x.falta.length ? [`No lleva: ${x.falta.join(', ')}.`] : [])], antesCents: cents(form), ahoraCents: cents(x.form) }
}

/** Un mueble guardado sin piezas (por medidas o por metro) con su 3D recién armado, para editarlo desde su cotización o su obra. `line`: el producto de la lista. No escribe nada. */
export function crearGuardado(s: QuoterSnapshot | undefined, line: number | undefined, business: Business): { form: QuoterForm; base: BaseState; avisos: string[]; /** Como está guardado hoy. */ antes: QuoterForm } | { no: string } | undefined {
  if (!s || (line === undefined && s.soloLineas)) return undefined
  const f = line === undefined ? (s as unknown as QuoterForm) : s.lines?.[line]?.form, cut = line === undefined ? s.cut : undefined
  if (!f) return undefined
  const antes: QuoterForm = !f.med && cut && f.type in MEASURED_KIND ? { ...f, med: cut.spec } : f
  if (!sinPiezas(antes)) return undefined
  if (cut?.more?.length) return { no: 'Va junto con otros muebles por medidas en el mismo despiece. Ábrela en el Cotizador y cotízalos aparte para editarlos en 3D.' }
  // El despiece guardado manda: si se corrigieron ahí sus medidas, `med` se quedó con las de antes. El precio sigue siendo el de lo guardado.
  const x = crear3D(cut && f.type in MEASURED_KIND ? { ...antes, med: cut.spec } : antes, cut?.spec ?? antes.med, business, cut && { grosor: cut.spec.grosor, girar: cut.girar })
  return !x || 'no' in x ? x : { form: x.form, base: x.form.base!, avisos: x.avisos, antes }
}
