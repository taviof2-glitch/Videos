import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef, useState } from 'react'
import { mergeNote, noteSign } from '../../data/noteMerge'
import { dropDraft, getNote, keepDraft, noteEmpty, refreshSheet, rescueDrafts, saveNote, type Note } from '../../data/notes'

type State = 'cargando' | 'lista' | 'borrada' | 'no-esta'

/**
 * Una nota abierta. Se guarda sola: cada cambio queda al instante en el teléfono y, al dejar de escribir un momento, en la base
 * (de ahí viaja a la nube). Lo que cambie en otro teléfono u otra pestaña se junta con lo que se está escribiendo aquí.
 * `start`: con qué empieza si todavía no existe; sin él, una que no existe «ya no está».
 */
export function useNote(businessId: string, id: string, start?: Note) {
  const [note, setNote] = useState<Note>()
  const [state, setState] = useState<State>('cargando')
  const [saved, setSaved] = useState<'si' | 'no' | 'error'>()
  /** Lo que en otro teléfono decía distinto y quedó anotado aparte. */
  const [lost, setLost] = useState<string[]>([])
  // `base`: lo último que se sabe que está en la base; de ahí salen los cambios de aquí.
  const cur = useRef<Note | undefined>(undefined), base = useRef<Note | undefined>(undefined), dirty = useRef(false), exists = useRef(false), gone = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), queue = useRef<Promise<void>>(Promise.resolve())
  const first = useRef(start)
  const show = (n: Note) => { cur.current = n; setNote(n) }
  const tell = (x: string[]) => { if (x.length) setLost((y) => [...new Set([...y, ...x])]) }

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      const n = cur.current
      if (!n || !dirty.current || gone.current) return
      const r = await saveNote(businessId, n, base.current), now = cur.current!
      exists.current = true; base.current = r.note
      if (r.note.id !== n.id) dropDraft(businessId, n.id)
      tell(r.lost)
      if (now === n) { dirty.current = false; dropDraft(businessId, r.note.id); setSaved('si'); if (r.note !== n) show(r.note); return }
      // Mientras guardaba se escribió más: eso se guarda en su turno, encima de lo que quedó.
      if (noteSign(r.note) !== noteSign(n)) show(mergeNote(n, now, r.note).note)
      keepDraft(businessId, cur.current!, base.current)
    }).catch(() => setSaved('error'))
  }, [businessId])

  useEffect(() => {
    let on = true
    void rescueDrafts(businessId).catch(() => 0).then(() => getNote(businessId, id)).then((n) => {
      if (!on || cur.current) return
      if (n === 'borrada') return setState('borrada')
      exists.current = !!n; base.current = n
      const x = n ?? first.current
      if (!x) return setState('no-esta')
      show(x); setState('lista')
    })
    return () => { on = false }
  }, [businessId, id])

  // Al bloquear el teléfono, cambiar de app o salir de la pantalla se guarda en ese momento, y la hoja de su cotización se pone al día.
  useEffect(() => {
    const out = () => { flush(); queue.current = queue.current.then(() => (gone.current || !cur.current?.quoteId ? undefined : refreshSheet(businessId, cur.current.id))).catch(() => undefined) }
    const hide = () => { if (document.visibilityState === 'hidden') out() }
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', out)
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', out); out() }
  }, [businessId, flush])

  const row = useLiveQuery(() => getNote(businessId, id), [businessId, id])
  useEffect(() => {
    if (!row || row === 'borrada') return
    // En fila con lo que se guarda aquí, y leyendo lo último: así lo propio no se toma como cambio de otro.
    queue.current = queue.current.then(async () => {
      const r = await getNote(businessId, id), now = cur.current
      if (!r || r === 'borrada' || !now || gone.current || (base.current && noteSign(r) === noteSign(base.current))) return
      const m = dirty.current ? mergeNote(base.current, now, r) : { note: r, lost: [] }
      base.current = r; exists.current = true
      tell(m.lost)
      if (noteSign(m.note) !== noteSign(now)) show(m.note)
    }).catch(() => undefined)
  }, [row, businessId, id])

  const edit = useCallback((fn: (n: Note) => Note) => {
    if (!cur.current) return
    const n = fn(cur.current)
    if (n === cur.current) return
    show(n)
    // Abrir y salir sin escribir nada no deja una nota vacía.
    if (!exists.current && noteEmpty(n)) { dirty.current = false; clearTimeout(timer.current); dropDraft(businessId, n.id); return }
    dirty.current = true; setSaved('no'); keepDraft(businessId, n, base.current)
    clearTimeout(timer.current); timer.current = setTimeout(flush, 400)
  }, [businessId, flush])
  /** Ya se borró: lo que quede pendiente no la revive. */
  const stop = useCallback(async () => { gone.current = true; clearTimeout(timer.current); await queue.current }, [])
  /** Espera a que termine de guardarse (antes de pasarla a otro lado) y regresa cómo quedó. */
  const settle = useCallback(async () => { flush(); await queue.current; return cur.current! }, [flush])
  return { note, state, saved, lost, seenLost: () => setLost([]), edit, stop, settle, exists }
}
