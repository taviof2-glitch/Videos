import { useNavigate } from 'react-router-dom'
import type { BPiece } from '../data/bases'

const KEY = 'houselite-cut-inbox'
export type CutInbox = { pieces: BPiece[]; title: string; color?: string }

/** Lo que un mueble le manda a la Lista de cortes; se lee una sola vez al abrirla. */
export function takeCutInbox(): CutInbox | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    localStorage.removeItem(KEY)
    const d = JSON.parse(raw) as CutInbox
    return Array.isArray(d?.pieces) && d.pieces.length ? d : null
  } catch { return null }
}

/** Botón que pasa el despiece de un mueble (con sus medidas y cantos) a la Lista de cortes, donde están todas las opciones de acomodo. */
export default function ToCutsButton({ pieces, title, color, className = 'btn ghost' }: CutInbox & { className?: string }) {
  const navigate = useNavigate()
  if (!pieces.some((p) => p.q > 0)) return null
  return (
    <button type="button" className={`${className} wrap`} onClick={() => {
      try { localStorage.setItem(KEY, JSON.stringify({ pieces, title, color })) } catch { return }
      navigate('/cortes')
    }}>Pasar al despiece (acomodo y opciones)</button>
  )
}
