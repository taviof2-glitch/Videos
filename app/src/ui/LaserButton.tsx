import { useEffect, useRef, useState } from 'react'
import { Camera, Ruler } from 'lucide-react'
import { arSupported } from './arMeasure'
import { connectLaser, forField, laserSupported, typeInto, type Laser } from './laser'

/**
 * Botón para conectar el medidor láser: cada medida cae en el último campo de número que se tocó y brinca al siguiente.
 * Solo aparece donde se puede usar Bluetooth (Chrome en Android).
 */
export default function LaserButton() {
  const [laser, setLaser] = useState<Laser>()
  const [last, setLast] = useState('')
  const [err, setErr] = useState('')
  const target = useRef<HTMLInputElement | null>(null)
  const [ar, setAr] = useState(false)
  useEffect(() => { let on = true; void arSupported().then((v) => { if (on) setAr(v) }); return () => { on = false } }, [])

  useEffect(() => {
    const onFocus = (e: FocusEvent) => { const el = e.target; if (el instanceof HTMLInputElement && (el.inputMode === 'numeric' || el.inputMode === 'decimal' || el.type === 'number')) target.current = el }
    document.addEventListener('focusin', onFocus)
    return () => { document.removeEventListener('focusin', onFocus); laser?.disconnect() }
  }, [laser])

  if (!laserSupported() && !ar) return null

  const onMm = (mm: number) => {
    const el = target.current
    setLast(`${(mm / 1000).toFixed(3)} m`)
    if (!el || !el.isConnected) return
    typeInto(el, forField(mm, el.dataset.unit))
    // Brinca al siguiente campo de número para seguir midiendo.
    const all = [...document.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"], input[inputmode="decimal"]')]
    const next = all[all.indexOf(el) + 1]
    if (next) { next.focus(); target.current = next }
  }
  async function camera() {
    setErr('')
    const el = target.current
    try {
      const { measureWithCamera } = await import('./arMeasure')
      const mm = await measureWithCamera()
      if (mm) { target.current = el; onMm(mm) }
    } catch (e) { setErr(e instanceof Error ? `No se pudo abrir la cámara para medir: ${e.message}` : 'No se pudo abrir la cámara') }
  }
  async function connect() {
    setErr('')
    try { setLaser(await connectLaser(onMm, () => setLaser(undefined))) } catch (e) { if (!(e instanceof Error && e.name === 'NotFoundError')) setErr(e instanceof Error ? e.message : 'No se pudo conectar') }
  }

  return (
    <div className="laser">
      {laser ? (
        <>
          <span className="laser-on"><Ruler size={16} aria-hidden /> {laser.name} conectado{last ? ` · última: ${last}` : ''}</span>
          <button type="button" className="link" onClick={() => { laser.disconnect(); setLaser(undefined) }}>Desconectar</button>
          <small className="muted">Toca un campo y mide con el botón del medidor: la medida cae ahí y pasa al siguiente.</small>
        </>
      ) : (
        laserSupported() && <button type="button" className="btn ghost small" onClick={() => void connect()}><Ruler size={16} aria-hidden /> Conectar medidor láser</button>
      )}
      {ar && <button type="button" className="btn ghost small" onClick={() => void camera()}><Camera size={16} aria-hidden /> Medir con la cámara</button>}
      {ar && <small className="muted">Con la cámara es aproximado (1 a 2 cm): para la visita, no para cortar.</small>}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  )
}
