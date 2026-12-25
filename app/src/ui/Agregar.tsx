import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CATALOGO, deSeccion, jalaDe, JALADERAS, SECCIONES, type CatItem, type Jala, type JalaItem, type Seccion } from '../data/accesorios'
import { cmTexto } from '../data/medida'
import { AccIcono } from './IconoAccesorio'
import { PasosBtns } from './PiezaSheet'
import { useAtras } from './useAtras'

/** Lo que se escoge: algo del catálogo o una jaladera. */
export type Cosa = { t: 'item'; it: CatItem } | { t: 'jala'; it: JalaItem }
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Con otras palabras también se encuentra. */
const TAMBIEN: Record<string, string> = { pared_v: 'division costado', pared_h: 'entrepano division', repisa: 'entrepano', tabla: 'pieza', horno: 'estufa', luz: 'foco tira', bote: 'basurero', giratorio: 'esquinero', portacopas: 'copero', puertas: 'dos puertas', oculta: 'riel corredera suave cajon', suave: 'bisagra', push: 'jaladera', contacto: 'enchufe luz', pasacables: 'cable hoyo', cerradura: 'chapa llave', soporte_tv: 'tele', costado: 'pared lateral pieza', cubiertero: 'cubiertos', percheros: 'ganchos percha', joyero: 'relojes' }

/** El porqué con su nombre, si no lo trae ya. */
const conNombre = (n: string, r: string) => (r.startsWith(n) ? r : `${n}: ${r.charAt(0).toLowerCase()}${r.slice(1)}`)

/** Cambia un dato de la jaladera; lo que es normal en ese diseño no se guarda, para que siga siendo la de siempre. */
const conDato = (j: Jala, m: Partial<Jala>, normal: { o: 'h' | 'v'; y: 'arriba' | 'centro' | 'abajo' } | undefined): Jala => {
  const x = { ...j, ...m }
  return { k: x.k, ...(x.c != null && x.c !== jalaDe(x.k).centros[0] && { c: x.c }), ...(x.o && x.o !== normal?.o && { o: x.o }), ...(x.y && x.y !== normal?.y && { y: x.y }) }
}

/** Hoja «Agregar»: todo lo que se le puede poner al mueble, por secciones. Se toca una y luego su lugar, o se deja presionada y se lleva con el dedo. */
export default function Agregar({ sec, onSec, no, de, precio, precioJala, notaPrecio, jala, frente, solo, onSolo, onToca, onLleva, onJala, lejos, donde, aviso, undo, redo, onClose }: {
  sec: Seccion; onSec: (s: Seccion) => void
  /** Por qué no se puede poner ese; nada si sí. Se pregunta de a poco, mientras `de` (el mueble) no cambie. */ no: (it: CatItem) => string | undefined; de: object
  /** Lo que cuesta, solo para quien ve los costos. */ precio: (it: CatItem) => string | undefined; precioJala: (j: JalaItem) => string | undefined; notaPrecio?: ReactNode
  jala: Jala; /** La puerta o el cajón elegido: su jaladera se puede cambiar aparte. */ frente?: { que: 'puerta' | 'cajon'; sube?: boolean }; solo: boolean; onSolo: (s: boolean) => void
  onToca: (c: Cosa) => void; /** Se levantó con el dedo o el ratón: sigue a `pid` hasta que lo suelte. */ onLleva: (c: Cosa, p: { x: number; y: number; pid: number }) => boolean; /** `null`: la misma del mueble. */ onJala: (j: Jala | null) => void
  /** Se está llevando algo: la hoja se quita de enfrente. */ lejos: boolean; /** Se abrió desde un espacio. */ donde?: string; /** Lo que pasó con lo último que se puso. */ aviso?: string
  undo?: () => void; redo?: () => void; onClose: () => void
}) {
  const [busca, setBusca] = useState(''), [dice, setDice] = useState<{ de: object; texto: string }>(), rejilla = useRef<HTMLDivElement>(null), cuerpo = useRef<HTMLDivElement>(null)
  useAtras(true, onClose)
  const q = plano(busca.trim()), jalas = sec === 'jaladeras' && !q
  const items = useMemo(() => (q ? CATALOGO.filter((c) => plano(`${c.nombre} ${c.corto} ${TAMBIEN[c.id] ?? ''}`).includes(q)) : deSeccion(sec)), [q, sec]), hallo = q ? JALADERAS.filter((j) => plano(`${j.nombre} jaladera`).includes(q)) : jalas ? JALADERAS : []
  // Se revisa uno por uno, para que la hoja abra luego luego aunque el mueble sea grande.
  const [noVan, setNoVan] = useState<{ de: object; m: Record<string, string | undefined> }>({ de, m: {} }), ref = useRef(no)
  useEffect(() => { ref.current = no })
  useEffect(() => {
    if (lejos) return
    const m = noVan.de === de ? noVan.m : {}, faltan = items.filter((c) => !(c.id in m))
    if (!faltan.length) return
    const t = setTimeout(() => {
      const hasta = performance.now() + 12, x = { ...m }
      for (const c of faltan) { x[c.id] = ref.current(c); if (performance.now() > hasta) break }
      setNoVan({ de, m: x })
    }, 16)
    return () => clearTimeout(t)
  }, [de, items, noVan, lejos])
  const razon = (id: string) => (noVan.de === de ? noVan.m[id] : undefined)
  useEffect(() => { if (aviso) cuerpo.current?.scrollTo({ top: 0 }) }, [aviso])
  const toca = (c: Cosa) => {
    const r = c.t === 'item' ? no(c.it) : undefined
    setDice(r ? { de, texto: conNombre(c.it.nombre, r) } : undefined)
    if (r) cuerpo.current?.scrollTo({ top: 0 }); else onToca(c)
  }

  // Dejar presionada una tarjeta 300 ms la levanta (con el ratón, jalarla). Antes de eso, mover el dedo recorre la lista como siempre.
  const espera = useRef<{ t: number; pid: number; x: number; y: number; raton: boolean; va: () => void }>(undefined), trae = useRef(false), listo = useRef(false)
  const suelta = () => { if (espera.current) { clearTimeout(espera.current.t); espera.current = undefined } }
  const baja = (c: Cosa) => (e: React.PointerEvent) => {
    listo.current = false
    if (!e.isPrimary || e.button) { suelta(); return }
    const { clientX: x, clientY: y, pointerId: pid } = e
    const va = () => {
      suelta()
      const r = c.t === 'item' ? no(c.it) : undefined
      listo.current = true
      if (r) { setDice({ de, texto: conNombre(c.it.nombre, r) }); cuerpo.current?.scrollTo({ top: 0 }); return }
      trae.current = onLleva(c, { x, y, pid })
    }
    espera.current = { t: window.setTimeout(va, 300), pid, x, y, raton: e.pointerType === 'mouse', va }
  }
  useEffect(() => {
    const mueve = (e: PointerEvent) => {
      const w = espera.current
      if (!w || e.pointerId !== w.pid || Math.hypot(e.clientX - w.x, e.clientY - w.y) < (w.raton ? 6 : 10)) return
      if (w.raton) w.va(); else suelta()
    }
    const fin = () => { suelta(); setTimeout(() => { trae.current = false }, 0) }
    // Con la pieza en el dedo la lista ya no se recorre.
    const quieta = (e: TouchEvent) => { if (trae.current && e.cancelable) e.preventDefault() }, el = rejilla.current
    window.addEventListener('pointermove', mueve); window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin)
    el?.addEventListener('touchmove', quieta, { passive: false })
    return () => { suelta(); window.removeEventListener('pointermove', mueve); window.removeEventListener('pointerup', fin); window.removeEventListener('pointercancel', fin); el?.removeEventListener('touchmove', quieta) }
  }, [])
  const carta = (c: Cosa, abajo: string | undefined, r: string | undefined, on?: boolean) => (
    <button key={`${c.t} ${c.it.id}`} type="button" className={`mod-card ${on ? 'on' : ''} ${r ? 'ag-no' : ''}`} {...(on !== undefined && { 'aria-pressed': on })} aria-label={`${c.it.nombre}${abajo ? `, ${abajo}` : ''}${r ? (/^Ya /.test(r) ? '. Ya lo lleva' : '. No cabe') : ''}`} onPointerDown={baja(c)} onClick={() => { if (listo.current) { listo.current = false; return } toca(c) }}>
      <AccIcono id={c.it.id} /><span>{c.it.nombre}</span>{(r || abajo) && <small>{r ? (/^Ya /.test(r) ? 'Ya lo lleva' : 'No cabe') : abajo}</small>}
    </button>
  )
  const it = jalaDe(jala.k), normal = frente && solo ? { o: frente.que === 'cajon' || frente.sube ? 'h' as const : 'v' as const, y: frente.sube ? 'abajo' as const : 'centro' as const } : undefined, fija = ['ninguna', 'perfil'].includes(it.id), este = frente?.que === 'cajon' ? 'este cajón' : 'esta puerta'
  const chip = (l: string, on: boolean, m: Partial<Jala>) => <button key={l} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onJala(conDato(jala, m, normal))}>{l}</button>
  return (
    <section className={`sheet pz-hoja ag-hoja ${lejos ? 'ag-lejos' : ''}`} role="dialog" aria-label="Agregar" onKeyDown={(e) => { if (e.key === 'Escape' && !lejos) onClose() }}>
      <header className="pz-cabeza">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label="Buscar qué agregar" />
        <PasosBtns undo={undo} redo={redo} />
        <button type="button" className="btn ghost small" onClick={onClose}>Listo</button>
      </header>
      <div className="chips scroll-x" role="group" aria-label="Secciones">{SECCIONES.map((s) => <button key={s.id} type="button" className={`chip ${s.id === sec && !q ? 'on' : ''}`} aria-pressed={s.id === sec && !q} onClick={(e) => { setBusca(''); setDice(undefined); onSec(s.id); cuerpo.current?.scrollTo({ top: 0 }); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }}>{s.label}</button>)}</div>
      <div className="pz-cuerpo" ref={cuerpo}>
        {donde && !q && !jalas && <small className="muted">{donde}</small>}
        {(dice?.de === de || aviso) && <p className={`notice ${dice?.de === de || !aviso?.startsWith('Listo') ? 'warn' : ''}`} role="status">{dice?.de === de ? dice.texto : aviso}</p>}
        {jalas && (frente ? <div className="seg" role="group" aria-label="A cuál se le pone"><button type="button" className={solo ? '' : 'on'} aria-pressed={!solo} onClick={() => onSolo(false)}>Todo el mueble</button><button type="button" className={solo ? 'on' : ''} aria-pressed={solo} onClick={() => onSolo(true)}>Solo {este}</button></div>
          : <small className="muted">Va en todo el mueble. Para cambiar una sola, toca esa puerta o cajón en el mueble.</small>)}
        {jalas && !fija && <details className="mini-fold"><summary>Medida y posición de la jaladera</summary><div className="pz-cuerpo">
          {it.centros.length > 1 && <div className="chips wrap" role="group" aria-label="Medida entre barrenos"><small className="muted">Entre barrenos</small>{it.centros.map((c) => chip(`${cmTexto(c)} cm`, (jala.c ?? it.centros[0]) === c, { c }))}</div>}
          {it.tornillos !== 1 && <div className="chips wrap" role="group" aria-label="Cómo va"><small className="muted">Cómo va</small>{chip('Acostada', (jala.o ?? normal?.o) === 'h', { o: 'h' })}{chip('Parada', (jala.o ?? normal?.o) === 'v', { o: 'v' })}</div>}
          {(!normal || frente?.que === 'puerta') && <div className="chips wrap" role="group" aria-label="A qué altura en las puertas"><small className="muted">En las puertas</small>{(['arriba', 'centro', 'abajo'] as const).map((y) => chip(`${y.charAt(0).toUpperCase()}${y.slice(1)}`, (jala.y ?? normal?.y ?? 'centro') === y, { y }))}</div>}
        </div></details>}
        <div className="ag-rejilla" ref={rejilla} onContextMenu={(e) => e.preventDefault()}>
          {hallo.map((j) => carta({ t: 'jala', it: j }, precioJala(j), undefined, j.id === jala.k))}
          {items.map((c) => carta({ t: 'item', it: c }, precio(c) ?? c.corto, razon(c.id)))}
        </div>
        {q && !items.length && !hallo.length && <p className="empty-line">No hay nada con ese nombre. Prueba con otra palabra.</p>}
        {jalas && frente && solo && <button type="button" className="link" onClick={() => onJala(null)}>Dejar la misma del mueble</button>}
        {notaPrecio}
      </div>
    </section>
  )
}
