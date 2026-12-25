// «Crear su 3D» de lo que se cotizó sin piezas (por medidas o por metro). Solo lo arma y dice qué cambia: nada se pone hasta que él diga.
import { acomodoDe, defaultOpts, templateOf } from '../../data/bases'
import { sellarBase } from '../../data/carpentry'
import type { CutSpec } from '../../data/cutlist'
import { DESIGN_KEY } from '../../data/design'
import { calcQuote, DEFAULT_FORM, DESK_KEY, NIDO_KEY, quoterSettings, SIMPLE_KEY, type QuoterForm } from '../../data/quoter'
import { armaDiseno, toDesign } from '../../data/toDesign'
import { closetPorMedidas, closetPorMetro, sencilloPorMedidas, type Creado3D } from '../../data/toDesign/closetsCotizados'
import { baseCamaMedida, escritorioMedido } from '../../data/toDesign/mesas'
import type { Business } from '../../data/types'
import { conLoMismo, otroCalculo } from './catalogo'

export type Para3D = { form: QuoterForm; avisos: string[]; /** Lo que vale hoy así y lo que valdría en 3D (centavos). */ antesCents: number; ahoraCents: number }
/** Ese trabajo se cotiza sin piezas pero sí es un mueble: se le puede ofrecer su 3D. */
export const sinPiezas = (form: QuoterForm): boolean => !form.base && !form.serv && !form.parts?.length && !!(form.med || form.simple || form.desk || form.nido || form.type === 'closet')
const NUEVO = 'Se cotizó sin piezas, así que este 3D se armó nuevo con sus mismas medidas. Revisa dónde quedó cada cosa antes de cortar.'

function arma(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Creado3D {
  const { cfg } = quoterSettings(business), suave = form.suave
  if (form.type === SIMPLE_KEY && form.simple) return sencilloPorMedidas(form.simple, cfg)
  if (form.type === 'closet') return form.med && cut ? closetPorMedidas(cut, cfg, { suave }) : closetPorMetro(form.q, cfg, { suave })
  const suelto = form.type === DESK_KEY && form.desk ? { a: escritorioMedido(form.desk, cfg.esp), key: 'cot_escritorio', nombre: 'Escritorio' } : form.type === NIDO_KEY && form.nido ? { a: baseCamaMedida(form.nido, cfg.esp), key: 'cot_base_nido', nombre: 'Base de cama' } : undefined
  if (suelto) {
    if ('no' in suelto.a) return suelto.a
    const base = armaDiseno(suelto.a, { key: suelto.key, nombre: suelto.nombre, values: {}, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), suave }, mide: suelto.a.mide! }), L = acomodoDe(base, cfg)
    return L.ok && !L.faltas.length ? { base, avisos: [NUEVO] } : { no: `Con estas medidas no se puede armar pieza por pieza. ${L.faltas.map((f) => f.texto).join(' ')}`.trim() }
  }
  // Los demás por medidas: el mismo mueble del catálogo con esas medidas y, de ahí, a piezas libres.
  const x = otroCalculo(form, business, prefs)
  if (!x?.form.base) return { no: 'Está cotizado por medidas; ese todavía no se edita en 3D.' }
  const d = toDesign(x.form.base, cfg)
  return 'no' in d ? d : { base: d.base, avisos: [NUEVO, ...(x.falta.length ? [`No lleva: ${x.falta.join(', ')}.`] : [])] }
}
/** El mueble en pantalla armado en 3D con lo que ya se le había escogido, qué hay que saber y su precio de antes y de ahora. */
export function crear3D(form: QuoterForm, cut: CutSpec | undefined, business: Business, prefs?: { grosor: number; girar: boolean }): Para3D | { no: string } | undefined {
  if (!sinPiezas(form)) return undefined
  if (form.partido) return { no: 'Va en dos cuerpos: todavía no se puede editar en 3D.' }
  const d = arma(form, cut, business, prefs)
  if ('no' in d) return d
  const { cfg, types, mats, over } = quoterSettings(business), iguales = form.type === 'closet' ? 1 : Math.max(1, Math.round(form.q))
  const base = sellarBase({ ...d.base, opts: { ...d.base.opts, iguales } }, 3), x = conLoMismo(form, { ...DEFAULT_FORM, type: 'otro', q: 1, tv: 3, base }, business, prefs)
  const cents = (f: QuoterForm) => calcQuote(cfg, types, f, mats, over).priceCents
  return { form: x.form, avisos: [...d.avisos, ...(x.falta.length ? [`No lleva: ${x.falta.join(', ')}.`] : [])], antesCents: cents(form), ahoraCents: cents(x.form) }
}
