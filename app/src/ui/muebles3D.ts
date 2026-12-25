// Qué muebles se pueden abrir en el editor 3D y, si uno todavía no, por qué. Solo mira: no guarda nada.
import type { BaseState } from '../data/bases'
import { DESIGN_KEY } from '../data/design'
import { mueblesDe, type Slot } from '../data/furnitureEdit'
import type { QuoteInbox } from '../data/quoteInbox'
import type { QuoterForm } from '../data/quoter'
import { toDesign } from '../data/toDesign'
import type { Quote } from '../data/types'

type Cfg = { holgCajon: number }
export type Mueble3D = { nombre: string; /** Su lugar en la cotización: con él se abre el editor. */ slot: Slot; /** La pantalla que lo edita, si no es la de muebles (`/disenar`). */ ruta?: '/cocina-3d' } | { nombre: string; no: string }

const POR_MEDIDAS = 'está cotizado por medidas; ese todavía no se edita en 3D.', CREALO = 'está cotizado por medidas, sin piezas. Ábrela en el Cotizador y toca «Crear su 3D».'
/** Los muebles de una cotización, cada uno con su lugar o con la razón. Da igual si ya es obra: al guardar, el precio acordado no se mueve. `abierta`: todavía es cotización, así que a lo cotizado por medidas se le puede crear su 3D. */
export function muebles3D(q: Pick<Quote, 'quoter' | 'title'>, cfg: Cfg, abierta?: boolean): Mueble3D[] {
  const s = q.quoter
  if (!s) return []
  const f = s as unknown as QuoterForm, medido = (x: QuoterForm) => !x.base && !x.parts?.length && !!(x.med || x.simple)
  return [
    ...mueblesDe(q).map(({ slot, nombre, base }): Mueble3D => {
      if (base.key === 'cocina') return { nombre, slot, ruta: '/cocina-3d' }
      const x = toDesign(base, cfg)
      return 'no' in x ? { nombre, no: razon(x.no) } : { nombre, slot }
    }),
    ...(!s.soloLineas && (medido(f) || (!f.base && !f.parts?.length && s.cut)) ? [{ nombre: q.title || 'Este mueble', no: abierta && medido(f) ? CREALO : POR_MEDIDAS }] : []),
    ...(s.lines ?? []).filter((l) => medido(l.form)).map((l) => ({ nombre: l.name, no: abierta ? CREALO : POR_MEDIDAS })),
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

/** Regresa del 3D un mueble del catálogo que se abrió desde el Cotizador: es el mismo, y se dice qué cambió al pasarlo. */
export function vuelveDe3D(x: QuoteInbox, form: QuoterForm, cfg: Cfg): { form: QuoterForm; avisos: NonNullable<QuoteInbox['avisos']> } | undefined {
  const i = x.items[0], b = form.base
  if (x.origen !== 'disenador' || i?.kind !== 'form' || !b || b.key === DESIGN_KEY || i.form.base?.design?.origen?.key !== b.key) return undefined
  const d = toDesign(b, cfg)
  return 'no' in d ? undefined : { form: { ...form, base: d.base }, avisos: d.perdidas.map((t) => ({ mueble: 0, nivel: 'info', texto: t })) }
}
