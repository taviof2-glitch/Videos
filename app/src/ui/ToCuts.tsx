import { useNavigate } from 'react-router-dom'
import type { BPiece } from '../data/bases'
import type { SavedPlan } from '../data/sheetPlan'
import type { HojaEmpezada } from '../data/workshop'

const KEY = 'houselite-cut-inbox'
const BACK = 'houselite-cut-vuelta'
export type CutInbox = {
  pieces: BPiece[]; title: string; color?: string
  /** El acomodo que ya se vio: si las piezas son las mismas, la Lista de cortes no busca otro. */ plan?: SavedPlan
  /** A dónde regresar (`/cotizador…`): allá dice «Regresar a la cotización» y devuelve el acomodo. */ volver?: string
  /** Las piezas no se giran (el material va con veta). */ veta?: boolean
  /** Algo de la cotización que no trae piezas: allá se dice. */ falta?: string
  /** La obra de donde salen, para guardar ahí lo corregido. */ obra?: { id: string; title: string }
  /** Las hojas que la obra ya empezó a cortar: allá salen quietas. */ empezadas?: HojaEmpezada[]
}
/** Lo que la Lista de cortes devuelve a la cotización: el acomodo, con la huella de las piezas que mandó. */
export type CutReturn = { volver: string; plan: SavedPlan }

/** Lee algo una sola vez. Si `es` dice que no es lo que se busca, se queda ahí para quien sí. */
function take<T>(key: string, es?: (d: T) => boolean): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const d = JSON.parse(raw) as T
    if (es && !es(d)) return null
    localStorage.removeItem(key)
    return d
  } catch { localStorage.removeItem(key); return null }
}

/** Lo que un mueble le manda a la Lista de cortes; se lee una sola vez al abrirla. */
export function takeCutInbox(): CutInbox | null {
  const d = take<CutInbox>(KEY)
  return Array.isArray(d?.pieces) && d.pieces.length ? d : null
}
/** Deja el acomodo listo para la pantalla que mandó las piezas. */
export function putCutReturn(x: CutReturn): void {
  try { localStorage.setItem(BACK, JSON.stringify(x)) } catch { /* sin espacio: la cotización vuelve a acomodar sola */ }
}
/** A dónde regresa la Lista de cortes. Una guardada sin cambios no se abre sola en el Cotizador: hay que decir cuál es. Con cambios sigue ahí tal como estaba. */
export const volverACotizar = (quoteId?: string, sucio = false): string => (quoteId && !sucio ? `/cotizador?q=${quoteId}` : '/cotizador')
/** El acomodo que regresó de la Lista de cortes para esa pantalla; se lee una sola vez. */
export function takeCutReturn(volver: string): SavedPlan | null {
  const d = take<CutReturn>(BACK, (x) => x?.volver === volver)
  return d && (d.plan?.tablero || d.plan?.fondo) ? d.plan : null
}

/** Botón que pasa el despiece de un mueble (con sus medidas, cantos y acomodo) a la Lista de cortes. */
export default function ToCutsButton({ className = 'btn ghost', ...box }: CutInbox & { className?: string }) {
  const navigate = useNavigate()
  if (!box.pieces.some((p) => p.q > 0)) return null
  return (
    <button type="button" className={`${className} wrap`} onClick={() => {
      try { localStorage.setItem(KEY, JSON.stringify(box)) } catch { return }
      navigate('/cortes')
    }}>Pasar al despiece (acomodo y opciones)</button>
  )
}
