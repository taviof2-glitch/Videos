import { MoreHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { baseTitle, templateOf } from '../data/bases'
import { sellarBase } from '../data/carpentry'
import { formDeBase } from '../data/ficha'
import type { Business } from '../data/types'
import { useCan } from '../ui/actor'
import BarraPrecio from '../ui/cotizador/BarraPrecio'
import CajaUnica from '../ui/cotizador/CajaUnica'
import Cliente from '../ui/cotizador/Cliente'
import Guardadas from '../ui/cotizador/Guardadas'
import MuebleCampos, { MuebleMedidas } from '../ui/cotizador/MuebleCampos'
import MuebleOpciones from '../ui/cotizador/MuebleOpciones'
import MuebleTaller, { Guia } from '../ui/cotizador/MuebleTaller'
import { AvisosPrecio } from '../ui/cotizador/Precio'
import Productos from '../ui/cotizador/Productos'
import TrabajoCampos, { Material, PrecioCloset } from '../ui/cotizador/TrabajoCampos'
import { useCotizador, type Cot } from '../ui/cotizador/useCotizador'
import Library from '../ui/Library'
import QuoteCoach from '../ui/QuoteCoach'
import { num } from '../ui/quoterDraft'
import { takeCutReturn } from '../ui/ToCuts'
import { useAtras } from '../ui/useAtras'
import { useOverlay } from '../ui/useOverlay'
import Costs from './QuoterCosts'

/** El Cotizador en una sola pantalla: qué es, sus medidas, sus piezas, el cliente y el precio, sin pestañas. */
export default function Quoter({ business }: { business: Business }) {
  const can = useCan(), canSeeCosts = can('balance')
  const c = useCotizador(business)
  const { tab, setTab, solo, wantCosts } = c
  // «Mis costos» se queda abierta (escondida) después de la primera vez, para no perder lo que ibas cambiando.
  const [costsOpen, setCostsOpen] = useState(false)
  if (tab === 'costos' && !costsOpen) setCostsOpen(true)
  // Al regresar de la Lista de cortes, el acomodo que se dejó allá (el de una guardada lo toma `abrir`).
  const { pathname, key, search } = useLocation(), ponPlan = c.set, aqui = pathname === '/cotizador'
  useEffect(() => { const plan = aqui && takeCutReturn('/cotizador'); if (plan) ponPlan({ plan }) }, [aqui]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wantCosts && canSeeCosts) setTab('costos') }, [wantCosts, canSeeCosts, setTab])
  // «Atrás» en Guardadas, Mis costos o Lo aprendido regresa a cotizar; tocar «Cotizador» en el menú, también.
  useAtras(tab !== 'cotizar', () => setTab('cotizar'))
  const paso = useRef(key)
  useEffect(() => { if (paso.current === key) return; paso.current = key; if (aqui && !search) setTab('cotizar') }, [key, aqui, search, setTab])
  useTeclado(aqui)
  const saved = useMemo(() => (c.allQuotes ?? []).filter((q) => q.quoter), [c.allQuotes])
  const nuevo = c.pristine && !c.lines.length, armando = !nuevo && !solo

  // Enter pasa a la siguiente casilla (brinca las listas, donde Enter no avanza); Ctrl + Enter guarda.
  const tecla = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'Enter' || ev.nativeEvent.isComposing) return
    const el = ev.target as HTMLElement
    // Dentro de una ventana (el buscador de muebles, el detalle del precio) Enter no brinca a lo que queda atrás.
    if (el.closest('[role=dialog]')) return
    if (ev.ctrlKey || ev.metaKey) { if (!c.miss && !nuevo && !c.busy) { ev.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); void c.guardar({ sinNombre: true }) } return }
    if (!(el instanceof HTMLInputElement) || ['checkbox', 'radio', 'file'].includes(el.type)) return
    ev.preventDefault()
    const todos = [...ev.currentTarget.querySelectorAll<HTMLElement>('input:not([type=checkbox]):not([type=radio]):not([type=file]):not(:disabled)')].filter((x) => x.offsetParent && !x.closest('details:not([open])'))
    const sig = todos[todos.indexOf(el) + 1]
    if (sig) sig.focus(); else el.blur()
  }

  return (
    <>
      <section className="row-between cot-cabeza">
        <h1>{tab === 'costos' ? 'Mis costos' : tab === 'aprendido' ? 'Lo aprendido' : tab === 'guardadas' ? 'Guardadas' : 'Cotizador'}</h1>
        {tab === 'cotizar'
          ? <span className="quick"><button type="button" className="btn ghost small" onClick={() => setTab('guardadas')}>Guardadas{saved.length ? ` (${saved.length})` : ''}</button><Menu c={c} canSeeCosts={canSeeCosts} /></span>
          : <button type="button" className="btn ghost small" onClick={() => setTab('cotizar')}>Volver a cotizar</button>}
      </section>

      {tab === 'cotizar' && (
        <div className="quoter-cols cot" onKeyDown={tecla}>
          <div className="quoter-main">
            <CajaUnica c={c} />
            <AvisosPrecio c={c} showCosts={canSeeCosts} />
            <section className="card form">
              <h2 className={armando ? 'sr-only' : undefined}>{solo ? '¿Qué más lleva?' : nuevo ? '¿Qué vas a cotizar?' : 'Mueble'}</h2>
              <MuebleCampos c={c} porEstilo={(cerrar) => <PorEstilo c={c} cerrar={cerrar} />} />
              {armando && <>
                <MuebleMedidas c={c} />
                <TrabajoCampos c={c} showCosts={canSeeCosts} />
                <PrecioCloset c={c} />
                <OtroCalculo c={c} />
                <div className="cot-lineas"><Material c={c} /><MuebleOpciones c={c} /></div>
              </>}
            </section>
          </div>
          {!nuevo && <div className="cot-centro"><MuebleTaller c={c} showCosts={canSeeCosts} /></div>}
          <div className="quoter-side">
            {!nuevo && <Productos c={c} />}
            {!nuevo && <Cliente c={c} />}
            <BarraPrecio c={c} showCosts={canSeeCosts} />
          </div>
        </div>
      )}

      {canSeeCosts && (tab === 'costos' || costsOpen) && <div className="keep" hidden={tab !== 'costos'}><Costs business={business} /></div>}
      {tab === 'aprendido' && canSeeCosts && <QuoteCoach business={business} quotes={saved} jobs={c.jobs ?? []} />}
      {tab === 'guardadas' && <Guardadas c={c} />}
    </>
  )
}

/** El mismo mueble con el otro cálculo: siempre a la vista, y se cambia con un toque. */
function OtroCalculo({ c }: { c: Cot }) {
  const { otro, money, r } = c
  if (!otro) return null
  // En ámbar cuando el puesto cobra bastante menos que el otro.
  const poco = r.priceCents < otro.cents * 0.9
  return <p className={`cot-otro${poco ? ' poco' : ''}`} role={poco ? 'note' : undefined}><span>{otro.exacto ? 'Pieza por pieza' : 'Por medidas'} sale en <strong className="money">{money(otro.cents)}</strong></span><button type="button" className="btn ghost small" onClick={c.usarOtro}>Usar ese</button></p>
}

/** La vista «Por estilo» del buscador: los módulos por colección y el proyecto de varios. */
function PorEstilo({ c, cerrar }: { c: Cot; cerrar: () => void }) {
  const { business, cfg, types, mats, over, money, e } = c, km = num(e.f.km)
  return (
    <Library business={business} cfg={cfg} types={types} mats={mats} over={over} km={km} money={money}
      onOpenBase={(st) => {
        cerrar()
        c.cargarAqui({ accion: 'auto', origen: 'biblioteca', items: [{ kind: 'form', form: formDeBase(sellarBase(st, 4), business, km), label: baseTitle(st) }], entendi: templateOf(st.key).name })
        requestAnimationFrame(() => setTimeout(() => document.getElementById('cot-taller')?.scrollIntoView({ block: 'start' }), 150))
      }}
      onQuote={(states, more) => {
        if (!states.length) return
        cerrar()
        // El primer módulo queda como el mueble principal, con los km del formulario: el flete se cobra una vez.
        const [first, ...rest] = states
        c.cargarAqui({ accion: 'auto', origen: 'biblioteca', items: [{ kind: 'form', form: formDeBase(sellarBase(first, 4), business, km), label: baseTitle(first) }], ...(rest.length && { lines: more.slice(1) }), entendi: rest.length ? `Tu proyecto de ${states.length} módulos` : templateOf(first.key).name })
      }} />
  )
}

/** Lo que se usa de vez en cuando: costos, diseñadores, cortes y empezar otra. */
function Menu({ c, canSeeCosts }: { c: Cot; canSeeCosts: boolean }) {
  const [abre, setAbre] = useState(false), caja = useRef<HTMLDivElement>(null)
  useOverlay(abre, () => setAbre(false), caja)
  useAtras(abre, () => setAbre(false))
  const va = (f: () => void) => () => { setAbre(false); f() }
  const ligas: [string, string][] = [...(c.quoteId ? [[`/cotizaciones/${c.quoteId}`, 'Ver la cotización'] as [string, string]] : []), ['/cotizaciones', 'Todas las cotizaciones'], ['/casa', 'Casa completa'], ['/disenar', 'Mueble 3D'], ['/cocina-3d', 'Cocina 3D'], ['/cortes', 'Despiece']]
  return (
    <>
      <button type="button" className="icon-btn" aria-label="Más del Cotizador" aria-haspopup="dialog" aria-expanded={abre} onClick={() => setAbre(true)}><MoreHorizontal aria-hidden /></button>
      {abre && createPortal(
        <div className="sheet-backdrop" onClick={(x) => { if (x.target === x.currentTarget) setAbre(false) }}>
          <div className="sheet cot-menu" role="dialog" aria-modal="true" aria-label="Más del Cotizador" ref={caja}>
            <div className="row-between"><h2>Más</h2><button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => setAbre(false)}><X aria-hidden /></button></div>
            <button type="button" className="btn ghost" onClick={va(c.nueva)}>Nueva cotización</button>
            {canSeeCosts && <button type="button" className="btn ghost" onClick={va(() => c.setTab('costos'))}>Mis costos</button>}
            {canSeeCosts && <button type="button" className="btn ghost" onClick={va(() => c.setTab('aprendido'))}>Lo aprendido</button>}
            {ligas.map(([to, n]) => <Link key={to} to={to} className="btn ghost" onClick={() => setAbre(false)}>{n}</Link>)}
            <details className="mini-fold"><summary>Guía rápida de taller</summary><Guia /></details>
          </div>
        </div>, document.body)}
    </>
  )
}

const ESCRIBE = 'input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea'
/** Con el teclado del teléfono abierto se esconde el menú de abajo, la barra queda en un renglón y el campo se ve completo con su aviso. */
function useTeclado(aqui: boolean) {
  useEffect(() => {
    if (!aqui) return
    const raiz = document.documentElement
    let alto = window.innerHeight, ancho = window.innerWidth, raf = 0
    const ver = () => {
      raf = 0
      if (window.innerWidth !== ancho) { ancho = window.innerWidth; alto = window.innerHeight }
      const cabe = window.visualViewport?.height ?? window.innerHeight, el = document.activeElement, campo = el instanceof HTMLElement && el.matches(ESCRIBE) && !!el.closest('.cot') ? el : undefined
      alto = Math.max(alto, window.innerHeight)
      const abierto = !!campo && ancho < 1024 && cabe < alto * 0.75
      raiz.toggleAttribute('data-teclado', abierto)
      if (!abierto || !campo) return
      const caja = campo.closest('label, .contador'), aviso = caja?.parentElement?.querySelector('.aviso-hoja')
      aviso?.scrollIntoView({ block: 'nearest' })
      caja?.scrollIntoView({ block: 'nearest' })
    }
    const luego = () => { if (!raf) raf = requestAnimationFrame(ver) }
    const ev = ['focusin', 'focusout', 'input'] as const
    ev.forEach((k) => document.addEventListener(k, luego))
    window.addEventListener('resize', luego)
    window.visualViewport?.addEventListener('resize', luego)
    return () => {
      ev.forEach((k) => document.removeEventListener(k, luego))
      window.removeEventListener('resize', luego); window.visualViewport?.removeEventListener('resize', luego)
      if (raf) cancelAnimationFrame(raf)
      raiz.removeAttribute('data-teclado')
    }
  }, [aqui])
}
