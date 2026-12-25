// Qué muebles se pueden abrir en el editor 3D y, si uno todavía no, por qué. Solo mira: no guarda nada.
import type { BaseState } from '../data/bases'
import { DESIGN_KEY } from '../data/design'
import { mueblesDe, type Slot } from '../data/furnitureEdit'
import type { QuoteInbox } from '../data/quoteInbox'
import { crearGuardado } from '../data/crear3D'
import { quoterSettings, type QuoterForm } from '../data/quoter'
import { toDesign } from '../data/toDesign'
import type { Business, Quote } from '../data/types'

type Cfg = { holgCajon: number }
export type Mueble3D = { nombre: string; /** Su lugar en la cotización: con él se abre el editor. */ slot: Slot; /** La pantalla que lo edita, si no es la de muebles (`/disenar`). */ ruta?: '/cocina-3d' } | { nombre: string; no: string }

/** Los muebles de una cotización, cada uno con su lugar o con la razón. Da igual si ya es obra: al guardar, el precio acordado no se mueve. A lo cotizado sin piezas se le arma su 3D al abrirlo. */
export function muebles3D(q: Pick<Quote, 'quoter' | 'title'>, business: Business): Mueble3D[] {
  const s = q.quoter, { cfg } = quoterSettings(business)
  if (!s) return []
  const sin = (slot: Slot, nombre: string, line?: number): Mueble3D[] => { const x = crearGuardado(s, line, business); return !x ? [] : 'no' in x ? [{ nombre, no: razon(x.no) }] : [{ nombre, slot }] }
  return [
    ...mueblesDe(q).map(({ slot, nombre, base }): Mueble3D => {
      if (base.key === 'cocina') return { nombre, slot, ruta: '/cocina-3d' }
      const x = toDesign(base, cfg)
      return 'no' in x ? { nombre, no: razon(x.no) } : { nombre, slot }
    }),
    ...sin('main', q.title || 'Este mueble'), ...(s.lines ?? []).flatMap((l, i) => sin(`line:${i}`, l.name, i)),
  ]
}
/** «Este mueble todavía no…» dicho después del nombre. */
const razon = (t: string) => t.replace(/^Este mueble /, '').replace(/^./, (x) => x.toLowerCase())

/** El mueble en pantalla del Cotizador, ya editable, o por qué no. La cocina y el que ya es de 3D tienen su botón junto a sus medidas. */
export function deCotizador3D(form: Pick<QuoterForm, 'base' | 'partido'>, cfg: Cfg): { base: BaseState } | { no: string } | undefined {
  const b = form.base
  if (!b || b.key === 'cocina' || b.key === DESIGN_KEY) return undefined
  if (form.partido) return { no: 'Va en dos cuerpos: todavía no se puede editar en 3D.' }
  const x = toDesign(b, cfg)
  return 'no' in x ? x : { base: x.base }
}

/** Lo que valía antes de pasar por el 3D y lo que vale ahora, si cambió. */
export const avisoPrecio = (antes: number, ahora: number, money: (c: number) => string): NonNullable<QuoteInbox['avisos']> => (antes === ahora ? [] : [{ mueble: 0, nivel: 'info', texto: `Precio: antes ${money(antes)}, en 3D ${money(ahora)}.` }])

/** Regresa del 3D un mueble del catálogo que se abrió desde el Cotizador: es el mismo, y se dice qué cambió al pasarlo. */
export function vuelveDe3D(x: QuoteInbox, form: QuoterForm, cfg: Cfg): { form: QuoterForm; avisos: NonNullable<QuoteInbox['avisos']> } | undefined {
  const i = x.items[0], b = form.base
  if (x.origen !== 'disenador' || i?.kind !== 'form' || !b || b.key === DESIGN_KEY || i.form.base?.design?.origen?.key !== b.key) return undefined
  const d = toDesign(b, cfg)
  return 'no' in d ? undefined : { form: { ...form, base: d.base }, avisos: d.perdidas.map((t) => ({ mueble: 0, nivel: 'info', texto: t })) }
}
