import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Box } from 'lucide-react'
import { deCotizador3D } from '../muebles3D'
import type { Cot } from './useCotizador'

/** «Editar en 3D» del mueble que se está cotizando: al regresar cambia ese mismo. `callado`: si no se puede, no dice nada. */
export default function BotonEn3D({ c, callado, className = 'btn ghost' }: { c: Cot; callado?: boolean; className?: string }) {
  const { solo, form, cfg } = c, { base, partido } = form
  const x = useMemo(() => (solo ? undefined : deCotizador3D({ base, partido }, cfg)), [solo, base, partido, cfg])
  if (!x) return null
  if ('no' in x) return callado ? null : <small className="muted">{x.no}</small>
  return <Link className={className} to="/disenar" onClick={(ev) => { if (!c.abrirEn3D(x.base)) ev.preventDefault() }}><Box size={18} aria-hidden /> Editar en 3D</Link>
}
