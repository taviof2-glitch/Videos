import type { CSSProperties } from 'react'
import type { Edge } from '../../data/cutProject'

export type Cantos = { c1: Edge; c2: Edge; l1: Edge; l2: Edge }
export const SIN_CANTO: Cantos = { c1: '', c2: '', l1: '', l2: '' }
const SIGUE: Record<Edge, Edge> = { '': 'D', D: 'G', G: '' }
const DICE: Record<Edge, string> = { '': 'sin canto', D: 'delgado', G: 'grueso' }
const LADOS = [['c1', 'Largo de arriba'], ['c2', 'Largo de abajo'], ['l1', 'Ancho izquierdo'], ['l2', 'Ancho derecho']] as const
const ATAJOS: [string, Cantos][] = [['Un largo', { ...SIN_CANTO, c1: 'D' }], ['4 lados', { c1: 'G', c2: 'G', l1: 'G', l2: 'G' }], ['Ninguno', SIN_CANTO]]
const same = (a: Cantos, b: Cantos) => LADOS.every(([k]) => a[k] === b[k])

/**
 * La pieza dibujada: se toca la orilla que lleva canto (sin canto, delgado, grueso). El largo va siempre de lado a lado, que
 * es como corre la veta. `quieto`: los toques no le quitan el cursor al campo que se está escribiendo.
 */
export default function PiezaDibujo({ cantos, onCantos, largo, ancho, veta, ranura, cazoletas = 0, quieto }: { cantos: Cantos; onCantos: (c: Cantos) => void; largo?: string; ancho?: string; veta?: boolean; ranura?: boolean; cazoletas?: number; quieto?: boolean }) {
  const hold = quieto ? { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault(), tabIndex: -1 } : {}
  const l = parseFloat((largo ?? '').replace(',', '.')) || 0, a = parseFloat((ancho ?? '').replace(',', '.')) || 0
  // La forma va parecida a la de verdad, sin volverse una raya.
  const alto = l && a ? Math.min(7.5, Math.max(2.9, (a / l) * 9)) : 4
  return (
    <div className="pieza-caja">
      <div className="pieza" style={{ '--pieza-alto': `${alto}rem` } as CSSProperties} role="group" aria-label="Cantos: toca la orilla que lleva canto">
        {LADOS.map(([k, nombre]) => (
          <button key={k} type="button" className={`orilla ${k} ${cantos[k] === 'G' ? 'grueso' : cantos[k] === 'D' ? 'delgado' : ''}`} aria-label={`${nombre}: ${DICE[cantos[k]]}. Toca para cambiar`} onClick={() => onCantos({ ...cantos, [k]: SIGUE[cantos[k]] })} {...hold}><i aria-hidden /></button>
        ))}
        <div className="pieza-centro" aria-hidden>
          <span className="num">{largo || 'largo'} × {ancho || 'ancho'}</span>
          <small>{veta ? '⟷ veta' : 'largo ⟷'}</small>
          {ranura && <hr />}
          {cazoletas > 0 && <span className="caz">{Array.from({ length: Math.min(6, cazoletas) }, (_, i) => <b key={i} />)}</span>}
        </div>
      </div>
      <div className="chips wrap">
        {ATAJOS.map(([n, c]) => <button key={n} type="button" className={`chip ${same(c, cantos) ? 'on' : ''}`} aria-pressed={same(c, cantos)} onClick={() => onCantos(c)} {...hold}>{n}</button>)}
      </div>
    </div>
  )
}
