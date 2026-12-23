import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { Camera, Undo2 } from 'lucide-react'
import { loadImage } from './logo'

type Line = { x1: number; y1: number; x2: number; y2: number; text: string }

/**
 * Foto con las medidas marcadas encima: se arrastra de un punto a otro y se escribe cuánto mide. Con `ref` se saca
 * la foto ya marcada y reducida (JPEG chico, para guardarla); `send` la manda o la baja en grande. `children` sale cuando ya hay foto.
 */
export type PhotoApi = { small: () => string }
/** Reducida hasta que quepa: con mucho detalle a 900 px todavía puede pesar de más. */
function shrink(c: HTMLCanvasElement): string {
  const out = document.createElement('canvas')
  let uri = ''
  for (const [side, q] of [[900, 0.7], [900, 0.5], [640, 0.5]] as const) {
    const k = Math.min(1, side / Math.max(c.width, c.height))
    out.width = Math.round(c.width * k); out.height = Math.round(c.height * k)
    out.getContext('2d')!.drawImage(c, 0, 0, out.width, out.height)
    uri = out.toDataURL('image/jpeg', q)
    if (uri.length <= 260_000) break
  }
  return uri
}
/** `onDraw`: la foto como va, para guardarla sola: al tomarla, y al terminar cada raya o medida (también si se sale a medias). */
export default function PhotoMarker({ ref, children, send, onNew, onDraw }: { ref?: Ref<PhotoApi>; children: ReactNode; send?: (blob: () => Promise<Blob | null>) => void; onNew?: () => void; onDraw?: (uri: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement>()
  const [lines, setLines] = useState<Line[]>([])
  const [draft, setDraft] = useState<Line>()
  const [ask, setAsk] = useState<Line>()
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)

  const later = useRef<{ save: () => void; timer: ReturnType<typeof setTimeout> } | undefined>(undefined), drawn = useRef<HTMLImageElement | undefined>(undefined), told = useRef(onDraw)
  useEffect(() => { told.current = onDraw })
  // La raya que se acaba de hacer se ve mientras se escribe cuánto mide, y va en la foto aunque no se toque «Poner».
  const shown = useMemo(() => [...lines, ...(ask ? [{ ...ask, text: text.trim() }] : []), ...(draft ? [draft] : [])], [lines, ask, text, draft])

  useEffect(() => {
    const c = canvas.current
    if (!c || !img) return
    const k = Math.min(1, 1400 / Math.max(img.width, img.height))
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const u = Math.max(2, c.width / 260)
    for (const l of shown) {
      const [x1, y1, x2, y2] = [l.x1 * c.width, l.y1 * c.height, l.x2 * c.width, l.y2 * c.height]
      ctx.lineCap = 'round'
      for (const [color, wd] of [['#000', u * 2.2], ['#ffd23f', u]] as const) {
        ctx.strokeStyle = color; ctx.lineWidth = wd
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
        const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2
        for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * u * 4, y - Math.sin(a) * u * 4); ctx.lineTo(x + Math.cos(a) * u * 4, y + Math.sin(a) * u * 4); ctx.stroke() }
      }
      if (l.text) {
        ctx.font = `700 ${u * 9}px system-ui, sans-serif`
        const tw = ctx.measureText(l.text).width
        const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2]
        ctx.fillStyle = 'rgba(0,0,0,.78)'
        ctx.fillRect(mx - tw / 2 - u * 3, my - u * 7, tw + u * 6, u * 13)
        ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(l.text, mx, my)
      }
    }
    if (!told.current || draft) return
    clearTimeout(later.current?.timer)
    const save = () => { clearTimeout(later.current?.timer); later.current = undefined; told.current?.(shrink(c)) }
    if (drawn.current !== img) { drawn.current = img; save() } else later.current = { save, timer: setTimeout(save, 500) }
  }, [img, shown, draft])
  useEffect(() => () => later.current?.save(), [])

  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  const blob = () => new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, 'image/jpeg', 0.85))
  useImperativeHandle(ref, () => ({ small: () => shrink(canvas.current!) }))
  const put = () => { if (ask) { setLines([...lines, { ...ask, text: text.trim() }]); setAsk(undefined) } }
  function pick(f: File | undefined) {
    if (!f) return
    const url = URL.createObjectURL(f)
    void loadImage(url).then((i) => { setImg(i); setLines([]); setAsk(undefined); setBad(false); onNew?.() }, () => setBad(true)).finally(() => URL.revokeObjectURL(url))
  }

  return (
    <>
      <p className="muted">Toma la foto del espacio, arrastra el dedo de un punto a otro y escribe cuánto mide.</p>
      <label className="btn ghost photo-add"><Camera className="i-inline" aria-hidden /> {img ? 'Cambiar foto' : 'Tomar o elegir foto'}
        <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; pick(f) }} />
      </label>
      {bad && <p className="error" role="alert">No se pudo abrir esa foto. Prueba con otra.</p>}
      {img && (
        <>
          <div className="measure-stage">
            <canvas ref={canvas}
              onPointerDown={(e) => { if (ask && !text.trim()) return; put(); e.currentTarget.setPointerCapture(e.pointerId); const p = pos(e); setDraft({ x1: p.x, y1: p.y, x2: p.x, y2: p.y, text: '' }) }}
              onPointerMove={(e) => { if (draft) { const p = pos(e); setDraft({ ...draft, x2: p.x, y2: p.y }) } }}
              onPointerUp={() => { if (draft && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 0.04) { setAsk(draft); setText('') } setDraft(undefined) }} />
          </div>
          {ask && (
            <div className="fav-row">
              <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej. 2.40 m" aria-label="Medida" onKeyDown={(e) => { if (e.key === 'Enter') put() }} />
              <button type="button" className="btn primary small" onClick={put}>Poner</button>
              <button type="button" className="btn ghost small" onClick={() => setAsk(undefined)}>Cancelar</button>
            </div>
          )}
          <div className={send ? 'quick' : undefined}>
            <button type="button" className="btn ghost" disabled={!lines.length} onClick={() => setLines(lines.slice(0, -1))}><Undo2 size={16} aria-hidden /> Deshacer</button>
            {send && <button type="button" className="btn primary" onClick={() => send(blob)}>Mandar o guardar</button>}
          </div>
          {children}
        </>
      )}
    </>
  )
}
