// «Crear su 3D» de lo que se cotizó sin piezas (por medidas o por metro). Solo lo arma y dice qué cambia: nada se pone hasta que él diga.
import { acomodoDe, defaultOpts, fieldIssues, templateOf } from '../../data/bases'
import { sellarBase } from '../../data/carpentry'
import { cutList, DEFAULT_SPECS, KIND_LABEL, type CutSpec } from '../../data/cutlist'
import { DESIGN_KEY } from '../../data/design'
import { CUBIERTA_ESP } from '../../data/designEdit'
import { calcQuote, DEFAULT_FORM, DESK_KEY, MEASURED_KIND, NIDO_KEY, quoterSettings, SIMPLE_KEY, type QuoterForm } from '../../data/quoter'
import { armaDiseno } from '../../data/toDesign'
import { closetPorMedidas, closetPorMetro, sencilloPorMedidas, type Creado3D } from '../../data/toDesign/closetsCotizados'
import { muebleMedido } from '../../data/toDesign/medidos'
import { baseCamaMedida, escritorioMedido } from '../../data/toDesign/mesas'
import { cmTexto } from '../../data/medida'
import type { Business } from '../../data/types'
import { conLoMismo } from './catalogo'

export type Para3D = { form: QuoterForm; avisos: string[]; /** Lo que vale hoy así y lo que valdría en 3D (centavos). */ antesCents: number; ahoraCents: number }
/** Ese trabajo se cotiza sin piezas pero sí es un mueble: se le puede ofrecer su 3D. */
export const sinPiezas = (form: QuoterForm): boolean => !form.base && !form.serv && !form.parts?.length && !!(form.med || form.simple || form.desk || form.nido || form.type in MEASURED_KIND)
const NUEVO = 'Se cotizó sin piezas, así que este 3D se armó nuevo con sus mismas medidas. Revisa dónde quedó cada cosa antes de cortar.'

function arma(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Creado3D {
  const { cfg, types } = quoterSettings(business), suave = form.suave
  if (form.type === SIMPLE_KEY && form.simple) return sencilloPorMedidas(form.simple, cfg)
  if (form.type === 'closet') return form.med && cut ? closetPorMedidas(cut, cfg, { suave }) : closetPorMetro(form.q, cfg, { suave })
  const suelto = form.type === DESK_KEY && form.desk ? { a: escritorioMedido(form.desk, cfg.esp), key: 'cot_escritorio', nombre: 'Escritorio' } : form.type === NIDO_KEY && form.nido ? { a: baseCamaMedida(form.nido, cfg.esp), key: 'cot_base_nido', nombre: 'Base de cama' } : undefined
  if (suelto) {
    if ('no' in suelto.a) return suelto.a
    const base = armaDiseno(suelto.a, { key: suelto.key, nombre: suelto.nombre, values: {}, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), suave }, mide: suelto.a.mide! }), L = acomodoDe(base, cfg)
    return L.ok && !L.faltas.length ? { base, avisos: [NUEVO] } : { no: `Con estas medidas no se puede armar pieza por pieza. ${L.faltas.map((f) => f.texto).join(' ')}`.trim() }
  }
  // Los demás por medidas (cocina, TV, librero, baño, barra): sus mismos módulos, puertas, cajones y repisas. Por metro solo se sabe el largo.
  const kind = MEASURED_KIND[form.type], esp = Math.max(form.med?.grosor || cfg.esp, prefs?.grosor ?? 0)
  if (!kind) return { no: 'Está cotizado por medidas; ese todavía no se edita en 3D.' }
  if (!form.med && !(form.q >= 0.3)) return { no: 'Para armar su 3D dile primero cuántos metros mide (de 30 cm en adelante).' }
  const s: CutSpec = { ...(form.med ? cut ?? form.med : { ...DEFAULT_SPECS[kind], largo: Math.round(form.q * 1000) / 10 }), kind, tv: 3 }
  const cub = form.cub && (types[form.type]?.cub ?? (kind === 'bajo' ? 1 : 0)) > 0 ? { mat: 'post' as const, esp: CUBIERTA_ESP.post, vuelo: { f: 20, i: 0, d: 0 } } : undefined
  const a = muebleMedido(s, esp, { cubierta: cub, sinFondo: form.sinFondo }), base = armaDiseno(a, { key: `cot_${kind}`, nombre: types[form.type]?.n ?? KIND_LABEL[kind], values: {}, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), suave, esp, ...((form.sinFondo || s.sinFondo) && { fondo: 'ninguno' as const }) }, mide: a.mide! })
  const L = acomodoDe(base, cfg), mal = [...new Set([...L.faltas.map((f) => f.texto), ...Object.values(fieldIssues(base)).filter((i) => i.level === 'error').map((i) => i.text)])]
  if (!L.ok || mal.length) return { no: `Con estas medidas no se puede armar pieza por pieza. ${mal.join(' ')}`.trim() }
  const van = (re: RegExp) => cutList(s).filter((p) => re.test(p.name)).reduce((n, p) => n + p.qty, 0), puertas = van(/^Puerta/), cajones = van(/^Frente de cajón/), repisas = van(/^Repisa|^Entrepaño/), tiene = L.boxes.filter((b) => b.ref?.part === 'repisa' || b.ref?.part === 'repisa_fija').length
  if (L.puertas !== puertas || L.cajones !== cajones) return { no: `Con estas medidas no caben sus ${puertas} puertas y ${cajones} cajones: corrige las medidas y vuelve a intentar.` }
  return { base, avisos: [NUEVO, ...(form.med ? [] : [`Solo se sabían sus metros: se puso de ${cmTexto(s.alto * 10)} cm de alto y ${cmTexto(s.fondo * 10)} de fondo. Cámbialo a sus medidas de verdad.`]), ...(tiene !== repisas ? [`Repisas: por medidas llevaba ${repisas}, en 3D lleva ${tiene}.`] : [])] }
}
/** El mueble en pantalla armado en 3D con lo que ya se le había escogido, qué hay que saber y su precio de antes y de ahora. */
export function crear3D(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Para3D | { no: string } | undefined {
  if (!sinPiezas(form)) return undefined
  if (form.partido) return { no: 'Va en dos cuerpos: todavía no se puede editar en 3D.' }
  const d = arma(form, cut, business, prefs)
  if ('no' in d) return d
  const { cfg, types, mats, over } = quoterSettings(business), iguales = !form.med && form.type in MEASURED_KIND ? 1 : Math.max(1, Math.round(form.q))
  const base = sellarBase({ ...d.base, opts: { ...d.base.opts, iguales } }, 3), x = conLoMismo(form, { ...DEFAULT_FORM, type: 'otro', q: 1, tv: 3, base }, business, prefs)
  const cents = (f: QuoterForm) => calcQuote(cfg, types, f, mats, over).priceCents
  return { form: x.form, avisos: [...d.avisos, ...(x.falta.length ? [`No lleva: ${x.falta.join(', ')}.`] : [])], antesCents: cents(form), ahoraCents: cents(x.form) }
}
