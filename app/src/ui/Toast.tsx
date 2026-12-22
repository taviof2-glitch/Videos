import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type Say = { text: string; undo?: () => void; n: number }

/**
 * Aviso corto que sale abajo, encima de la barra, y se quita solo. Sirve para lo que pasa lejos de donde está el dedo
 * («Se agregaron 3 piezas») y para dar chance de arrepentirse («Se quitó el plano · Deshacer»).
 * Uso: `const { toast, say } = useToast()`, pintar `{toast}` y llamar `say('Guardado.')`.
 */
export function useToast(): { toast: ReactNode; say: (text: string, undo?: () => void) => void } {
  const [cur, setCur] = useState<Say>()
  const say = useCallback((text: string, undo?: () => void) => setCur(text ? { text, undo, n: Date.now() } : undefined), [])
  // Con «Deshacer» dura más, para que dé tiempo de leerlo y tocarlo.
  useEffect(() => { if (!cur) return; const t = setTimeout(() => setCur(undefined), cur.undo ? 7000 : 4000); return () => clearTimeout(t) }, [cur])
  const toast = cur ? createPortal(
    <div className="toast" role="status" key={cur.n}>
      <span>{cur.text}</span>
      {cur.undo && <button type="button" className="link" onClick={() => { cur.undo?.(); setCur(undefined) }}>Deshacer</button>}
    </div>, document.body) : null
  return { toast, say }
}
