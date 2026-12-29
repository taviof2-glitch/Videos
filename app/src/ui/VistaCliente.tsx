import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, DoorOpen, Palette, Ruler, X } from 'lucide-react'
import type { BaseState } from '../data/bases'
import { DESIGN_KEY, ponTono, type GrupoTono, type Tono } from '../data/design'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import { GRUPOS_COCINA, gruposCocina, ponTonoCocina, type GrupoCocina } from '../data/kitchenTonos'
import { cmTexto } from '../data/medida'
import { quoterSettings } from '../data/quoter'
import type { Business } from '../data/types'
import { dibujoDe, fotosDe, type MuebleCliente } from './cliente3D'
import { gruposDe, PintaMueble } from './Colores'
import type { Api3D } from './Design3D'
import { useAtras } from './useAtras'
import { useOverlay } from './useOverlay'
import { useWakeLock } from './useTilt'

const Design3D = lazy(() => import('./Design3D'))

/**
 * Un mueble en pantalla completa para enseñárselo al cliente: se gira, y cada puerta y cada cajón se abre al tocarlo. Nunca enseña precios
 * ni costos. Los colores que se prueban aquí no cambian la cotización, salvo que `onColores` los reciba.
 */
export default function VistaCliente({ business, muebles, ini = 0, look, onColores, onClose }: { business: Business; muebles: MuebleCliente[]; ini?: number; /** Cómo se ve el color del mueble. */ look: { color: string; texture?: string; nombre?: string }; /** «Dejar estos colores». */ onColores?: (b: BaseState) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), api = useRef<Api3D | null>(null)
  const [i, setI] = useState(ini), [cambios, setCambios] = useState<Record<string, BaseState>>({}), [abiertos, setAbiertos] = useState(0), [panel, setPanel] = useState(false), [dims, setDims] = useState(false), [toco, setToco] = useState(false)
  useOverlay(true, onClose, box); useAtras(true, onClose); useWakeLock()
  // Si el teléfono deja, se quitan también las barras del navegador; al salir de ahí con «Atrás» se cierra.
  const cierra = useRef(onClose)
  useEffect(() => { cierra.current = onClose })
  useEffect(() => {
    const el = box.current
    let entro = false
    const cambio = () => { if (document.fullscreenElement) entro = true; else if (entro) cierra.current() }
    document.addEventListener('fullscreenchange', cambio)
    if (matchMedia('(pointer: coarse)').matches) void el?.requestFullscreen?.().catch(() => undefined)
    return () => { document.removeEventListener('fullscreenchange', cambio); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined) }
  }, [])
  const m = muebles[i], base = cambios[m.id] ?? m.base, cfg = useMemo(() => quoterSettings(business).cfg, [business])
  const d = useMemo(() => dibujoDe(base, cfg), [base, cfg]), fotos = useMemo(() => fotosDe(business), [business]), hay = useMemo(() => gruposDe(d.boxes), [d.boxes])
  const seAbre = d.boxes.some((b) => b.role === 'frente' || (b.role === 'vidrio' && b.ref?.part === 'puerta')), k = base.key === 'cocina' ? base.kitchen ?? DEFAULT_KITCHEN : undefined, pinta = !!k || (base.key === DESIGN_KEY && !!base.design)
  const ve = (k: number) => { setI((i + k + muebles.length) % muebles.length); setAbiertos(0); setToco(false) }
  const pon = (g: Parameters<typeof ponTono>[1], t: Tono | null) => setCambios((c) => ({ ...c, [m.id]: { ...base, design: ponTono(base.design!, g, t) } }))
  const ponK = (g: GrupoCocina, t: Tono | null) => setCambios((c) => ({ ...c, [m.id]: { ...base, kitchen: ponTonoCocina(k!, g, t) } }))
  const todo: Tono = { n: look.nombre ?? '', hex: look.color }
  return createPortal(
    <div ref={box} className="cliente-3d" role="dialog" aria-modal="true" aria-label={m.nombre}>
      <header>
        {business.logo && <img src={business.logo} alt="" />}
        <span className="grow"><strong>{m.nombre}</strong><small className="muted">{[d.W, ...(k ? [] : [d.H]), d.D].map((n) => cmTexto(Math.round(n))).join(' × ')} cm</small></span>
        <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={22} aria-hidden /></button>
      </header>
      <div className="cliente-vista" onPointerUp={() => setToco(true)}>
        <Suspense fallback={<p className="loading">Cargando el mueble…</p>}>
          <Design3D key={m.id} boxes={d.boxes} W={d.W} H={d.H} D={d.D} view={d.view} color={look.color} texture={look.texture} counterColor={d.counterColor} handle={d.handle} shaker={d.shaker} open={false} vivo onAbre={setAbiertos} dims={dims} fotos={fotos} onApi={(a) => { api.current = a }} hud={seAbre && !toco && !abiertos ? 'Toca una puerta o un cajón para abrirlo' : undefined} />
        </Suspense>
        {muebles.length > 1 && <><button type="button" className="icon-btn cliente-ant" aria-label="Mueble anterior" onClick={() => ve(-1)}><ChevronLeft aria-hidden /></button><button type="button" className="icon-btn cliente-sig" aria-label="Mueble siguiente" onClick={() => ve(1)}><ChevronRight aria-hidden /></button></>}
      </div>
      <footer>
        {panel && k && <PintaMueble key={m.id} business={business} tonos={k.tonos} todo={todo} hay={gruposCocina(k, d.boxes)} grupos={GRUPOS_COCINA} como="Como la cocina" onPon={ponK} />}
        {panel && pinta && !k && <PintaMueble<GrupoTono> key={m.id} business={business} tonos={base.design!.tonos} todo={todo} hay={hay} onPon={pon} />}
        <div className="chips" role="group" aria-label="Ver el mueble">
          {seAbre && <button type="button" className={`chip ${abiertos ? 'on' : ''}`} aria-pressed={abiertos > 0} onClick={() => { setToco(true); api.current?.todo(abiertos ? 0 : 1) }}><DoorOpen size={16} aria-hidden /> {abiertos ? 'Cerrar todo' : 'Abrir todo'}</button>}
          {pinta && <button type="button" className={`chip ${panel ? 'on' : ''}`} aria-expanded={panel} onClick={() => setPanel(!panel)}><Palette size={16} aria-hidden /> Colores</button>}
          <button type="button" className={`chip ${dims ? 'on' : ''}`} aria-pressed={dims} onClick={() => setDims(!dims)}><Ruler size={16} aria-hidden /> Medidas</button>
        </div>
        {onColores && cambios[m.id] && <button type="button" className="btn primary" onClick={() => { onColores(base); onClose() }}>Dejar estos colores</button>}
      </footer>
    </div>, document.body)
}
