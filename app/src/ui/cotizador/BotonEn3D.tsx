import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Box, Eye } from 'lucide-react'
import type { BaseState } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { baseTitle, nombreBase } from '../../data/bases'
import { deCotizador3D } from '../muebles3D'
import { colorDe, enPiezas, paraCliente } from '../cliente3D'
import { dudasDe } from '../piezas'
import VistaCliente from '../VistaCliente'
import { DEL_COTIZADOR, id3D, pendiente3D } from '../quoterDraft'
import { crear3D, sinPiezas } from '../../data/crear3D'
import type { Cot } from './useCotizador'

/** «Editar en 3D» del mueble que se está cotizando: al regresar cambia ese mismo. `callado`: si no se puede, no dice nada. */
export default function BotonEn3D({ c, callado, className = 'btn ghost' }: { c: Cot; callado?: boolean; className?: string }) {
  const { solo, form, cfg } = c, { base, partido } = form
  const x = useMemo(() => (solo ? undefined : deCotizador3D({ base, partido }, cfg)), [solo, base, partido, cfg])
  if (!x) return null
  if ('no' in x) return callado ? null : <small className="muted">{x.no}</small>
  return <Ir3D c={c} base={x.base} className={className} />
}
/** «Enseñar al cliente» el mueble que se está cotizando: en pantalla completa, sin precios. */
export function Ensena({ c }: { c: Cot }) {
  const { solo, form, cfg, business } = c, [ve, setVe] = useState(false), { base, partido } = form
  const suyo = useMemo(() => (solo || partido ? undefined : enPiezas(base, cfg)), [solo, base, partido, cfg])
  if (!suyo || !base) return null
  return (
    <>
      <button type="button" className="btn ghost" onClick={() => setVe(true)}><Eye size={18} aria-hidden /> Enseñar al cliente</button>
      {ve && <VistaCliente business={business} muebles={[{ id: 'este', nombre: paraCliente(nombreBase(base)), base: suyo }]} look={colorDe(undefined, business)} onClose={() => setVe(false)} />}
    </>
  )
}
/** Lo que falta confirmar de cada mueble de la cotización que salió de una foto. */
export const dudasDeCot = (c: Pick<Cot, 'solo' | 'form' | 'lines'>): string[] =>
  [...(c.solo ? [] : [c.form.base]), ...c.lines.map((l) => l.form.base)].flatMap((b) => (b ? [...new Set(dudasDe(b).map((d) => d.que))].map((q) => `${baseTitle(b)}: ${q}`) : []))

/** El mueble de la foto (o el recién armado) se abre de una vez en 3D; si ya está en piezas, es lo primero que se ofrece. */
export function AbreEn3D({ c }: { c: Cot }) {
  const b = c.form.base
  return b?.key === DESIGN_KEY ? <Ir3D c={c} base={b} className="btn primary small" /> : <BotonEn3D c={c} callado className="btn ghost small" />
}

/** «Crear su 3D» de lo cotizado por medidas o por metro: primero dice qué cambia y cuánto valdría; al ponerlo se puede deshacer. */
export function CrearEn3D({ c }: { c: Cot }) {
  const [ve, setVe] = useState<string>(), { solo, form, cutSpec, business, e } = c
  // Abierto solo mientras el trabajo sea el mismo: con otra medida se vuelve a armar.
  const huella = JSON.stringify([form, cutSpec]), abierto = ve === huella, x = useMemo(() => (abierto && !solo ? crear3D(form, cutSpec, business, e.cutPrefs) : undefined), [abierto, solo, huella, business, e.cutPrefs]) // eslint-disable-line react-hooks/exhaustive-deps
  if (solo || !sinPiezas(form) || c.pristine) return null
  if (!abierto || !x) return <button type="button" className="btn ghost" onClick={() => setVe(huella)}><Box size={18} aria-hidden /> Crear su 3D</button>
  if ('no' in x) return <small className="muted" role="status">{x.no}</small>
  const pon = () => {
    c.cargarAqui({ accion: 'cambiar', origen: 'disenador', items: [{ kind: 'form', form: x.form, label: c.shownName }], entendi: c.shownName, cambio: ['Ya tiene su 3D'], avisos: x.avisos.map((texto) => ({ mueble: 0, nivel: 'info', texto })) })
    setVe(undefined)
  }
  return (
    <div className="note-box d3-crear" role="group" aria-label="Crear su 3D">
      {x.avisos.map((t) => <span key={t}>{t}</span>)}
      <strong>{x.antesCents === x.ahoraCents ? `Vale lo mismo: ${c.money(x.ahoraCents)}` : `Precio: antes ${c.money(x.antesCents)}, en 3D ${c.money(x.ahoraCents)}`}</strong>
      <span className="quick">
        <button type="button" className="btn primary small" onClick={pon}>Ponerlo en 3D</button>
        <button type="button" className="btn ghost small" onClick={() => setVe(undefined)}>Dejarlo así</button>
      </span>
    </div>
  )
}
/** Lleva ese mueble al editor 3D. Si ahí quedaron cambios suyos sin pasar, sigue con ellos y lo dice. */
export function Ir3D({ c, base, className = 'btn ghost' }: { c: Cot; base: BaseState; className?: string }) {
  // El Cotizador se queda montado mientras se está en el 3D: `useLocation` lo vuelve a revisar al regresar.
  const { key } = useLocation(), id = id3D(c.e)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sigue = useMemo(() => pendiente3D(c.business.id, base, id), [c.business.id, base, id, key])
  return (
    <>
      <Link className={className} to="/disenar" state={DEL_COTIZADOR} onClick={(ev) => { if (!c.abrirEn3D(base)) ev.preventDefault() }}><Box size={18} aria-hidden /> {sigue ? 'Seguir en 3D' : 'Editar en 3D'}</Link>
      {sigue && <small className="muted">Tienes cambios en 3D que no has pasado aquí.</small>}
    </>
  )
}
