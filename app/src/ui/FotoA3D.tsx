import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import type { BaseState } from '../data/bases'
import type { Business } from '../data/types'
import { listProducts } from '../data/products'
import { quoterSettings } from '../data/quoter'
import { analyzeFurniture, fotoAEntrada, listaParaFotos, prepararFotos } from '../sync/assistant'
import { enPiezas } from './cliente3D'
import { useAtras } from './useAtras'
import { useOverlay } from './useOverlay'

const MAX = 4
type Hecho = { base: BaseState; avisos: string[] }

/** De una foto (o varias) y lo que se escriba al mueble en 3D, aquí mismo. La foto se queda junto al 3D para compararlos y pedir cambios. */
export default function FotoA3D({ business, onListo }: { business: Business; onListo: (b: BaseState) => void }) {
  const [fotos, setFotos] = useState<{ file: File; url: string }[]>([]), [texto, setTexto] = useState(''), [dicho, setDicho] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [avisos, setAvisos] = useState<string[]>([]), [grande, setGrande] = useState<string>(), [hecho, setHecho] = useState(false)
  const urls = useRef<string[]>([]), foto = useRef<HTMLDivElement>(null)
  useEffect(() => { const u = urls.current; return () => u.forEach((x) => URL.revokeObjectURL(x)) }, [])
  useOverlay(!!grande, () => setGrande(undefined), foto); useAtras(!!grande, () => setGrande(undefined))
  const agrega = (fs: File[]) => { const nuevas = fs.slice(0, MAX - fotos.length).map((file) => ({ file, url: URL.createObjectURL(file) })); urls.current.push(...nuevas.map((x) => x.url)); setFotos([...fotos, ...nuevas]); setDicho([]); setHecho(false); setErr('') }

  async function lee(todo: string[]): Promise<Hecho> {
    const products = await listProducts(business.id), ps = await prepararFotos(fotos.map((f) => f.file))
    const text = todo.length > 1 ? `${todo[0]}\nCambios que pidió después, en orden (mandan sobre la foto y sobre lo anterior): ${todo.slice(1).map((x, i) => `${i + 1}) ${x}`).join(' ')}` : todo[0] ?? ''
    const g = await analyzeFurniture({ ...(ps.length > 0 && { images: ps.map((p) => p.data), mediaType: 'image/jpeg' }), text, catalog: await listaParaFotos(business, products), ficha: 1, diseno: 2, clase: 'mueble' })
    const e = await fotoAEntrada(g, business, products, 'foto'), it = e?.items.find((x) => x.kind === 'form'), base = it?.kind === 'form' ? it.form.base : undefined
    if (base?.key === 'cocina') throw new Error('Es una cocina completa. Manda la foto en el Cotizador y de ahí ábrela en su 3D.')
    const b = enPiezas(base, quoterSettings(business).cfg)
    if (!b) throw new Error('No pude armarlo con piezas. Prueba con una foto más de frente o escribe cómo es: columnas, cajones, puertas y medidas.')
    return { base: b, avisos: (e?.avisos ?? []).filter((a) => a.nivel === 'revisar').map((a) => a.texto).slice(0, 5) }
  }
  async function manda() {
    const nuevo = texto.trim(), todo = nuevo ? [...dicho, nuevo] : dicho
    if (busy || (!fotos.length && !todo.length)) return
    setBusy(true); setErr('')
    try { const r = await lee(todo); onListo(r.base); setAvisos(r.avisos); setDicho(todo); setTexto(''); setHecho(true) } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo leer la foto') } finally { setBusy(false) }
  }
  return (
    <div className="foto-3d">
      <div className="foto-3d-fotos">
        {fotos.map((f, i) => (
          <span key={f.url}>
            <button type="button" aria-label={`Ver la foto ${i + 1} en grande`} onClick={() => setGrande(f.url)}><img src={f.url} alt="" /></button>
            {!busy && <button type="button" className="foto-3d-quita" aria-label={`Quitar la foto ${i + 1}`} onClick={() => { setFotos(fotos.filter((x) => x !== f)); setHecho(false) }}><X size={16} aria-hidden /></button>}
          </span>
        ))}
        {fotos.length < MAX && !busy && <label className="btn ghost"><Camera size={18} aria-hidden /> {fotos.length ? 'Otra foto' : 'Foto del mueble'}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; agrega(fs) }} /></label>}
      </div>
      <label>{hecho ? '¿Qué le cambio?' : 'Medidas y lo que quieras distinto'}<textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={hecho ? 'Ej. pásale los cajones a la derecha y ponle puertas negras' : 'Ej. de 1.80 de ancho y 75 de alto, igual a la foto pero con 4 cajones'} /></label>
      <button type="button" className="btn primary" disabled={busy || (hecho ? !texto.trim() : !fotos.length && !texto.trim())} onClick={() => void manda()}>{busy ? 'Armándolo, tarda unos segundos…' : hecho ? 'Cambiarlo' : 'Hacerlo en 3D'}</button>
      {err && <p className="error" role="alert">{err}</p>}
      {hecho && !busy && <p className="note-box" role="status">{avisos.length ? <>Compáralo con la foto y revisa: {avisos.join(' ')}</> : 'Listo. Compáralo con la foto; lo que no esté igual, dímelo aquí o tócalo en el 3D.'}</p>}
      {grande && <div ref={foto} className="foto-3d-grande" role="dialog" aria-modal="true" aria-label="Foto del mueble" onClick={() => setGrande(undefined)}><img src={grande} alt="Foto del mueble" /><button type="button" className="icon-btn" aria-label="Cerrar la foto"><X aria-hidden /></button></div>}
    </div>
  )
}
