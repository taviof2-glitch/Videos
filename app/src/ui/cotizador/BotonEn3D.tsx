import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Box } from 'lucide-react'
import type { BaseState } from '../../data/bases'
import { deCotizador3D } from '../muebles3D'
import { DEL_COTIZADOR, id3D, pendiente3D } from '../quoterDraft'
import type { Cot } from './useCotizador'

/** «Editar en 3D» del mueble que se está cotizando: al regresar cambia ese mismo. `callado`: si no se puede, no dice nada. */
export default function BotonEn3D({ c, callado, className = 'btn ghost' }: { c: Cot; callado?: boolean; className?: string }) {
  const { solo, form, cfg } = c, { base, partido } = form
  const x = useMemo(() => (solo ? undefined : deCotizador3D({ base, partido }, cfg)), [solo, base, partido, cfg])
  if (!x) return null
  if ('no' in x) return callado ? null : <small className="muted">{x.no}</small>
  return <Ir3D c={c} base={x.base} className={className} />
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
