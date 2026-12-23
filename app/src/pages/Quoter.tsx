import { Box, CookingPot, Home as HomeIcon, Scissors } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { baseTitle, edgeText, templateOf } from '../data/bases'
import { sellarBase, sellarSpec } from '../data/carpentry'
import { formDeBase, formDeServicio, type FichaCambio } from '../data/ficha'
import { formDeIntent } from '../data/photoCatalog'
import { regresarCobrado, saveQuoteCut } from '../data/quoter'
import { stableKey } from '../data/stableKey'
import type { Business } from '../data/types'
import { useCan } from '../ui/actor'
import Cliente from '../ui/cotizador/Cliente'
import Guardadas from '../ui/cotizador/Guardadas'
import MuebleCampos from '../ui/cotizador/MuebleCampos'
import MuebleTaller from '../ui/cotizador/MuebleTaller'
import Precio, { AvisosPrecio, TarjetaPrecio } from '../ui/cotizador/Precio'
import Productos, { AgregarOtro, Proyecto } from '../ui/cotizador/Productos'
import TrabajoCampos from '../ui/cotizador/TrabajoCampos'
import { useCotizador, type Cot, type Tab } from '../ui/cotizador/useCotizador'
import CutListPanel from '../ui/CutListPanel'
import Hint from '../ui/Hint'
import Library from '../ui/Library'
import PhotoQuote from '../ui/PhotoQuote'
import QuoteCoach from '../ui/QuoteCoach'
import { aMedias, apartadasDe, medidasMal, num, preguntasVivas, tiraDeAhora, type QuoterDraft, type Tira } from '../ui/quoterDraft'
import ServicesPanel from '../ui/ServicesPanel'
import ToCutsButton, { takeCutReturn, volverACotizar } from '../ui/ToCuts'
import { useWide } from '../ui/useWide'
import Costs from './QuoterCosts'

const AYUDA: Record<Tab, string> = {
  cotizar: 'Lo de todos los días: eliges el mueble, pones medidas y sale el precio, con sus piezas y sus hojas.',
  biblioteca: 'Módulos listos: elige, ajusta la medida, arma el proyecto y sale el precio con el despiece de todo.',
  servicios: 'Trabajos que no son mueble: instalar, reparar, barnizar.',
  despiece: 'Las piezas a cortar del mueble que tienes puesto, con sus medidas y cantos.',
  costos: 'Tus precios de material, herrajes, sueldo y ganancia. De aquí sale todo lo demás.',
  guardadas: 'Las cotizaciones que hiciste aquí; toca una para abrirla y cambiarla.',
  aprendido: 'Lo que la app ha aprendido de tus cotizaciones y obras para atinarle mejor al precio.',
}

export default function Quoter({ business }: { business: Business }) {
  const can = useCan(), canSeeCosts = can('balance'), wide = useWide()
  const c = useCotizador(business)
  const { tab, setTab, e, solo, lines, cfg, types, mats, over, money, wantCosts } = c
  // «Mis costos» se queda abierta (escondida) después de la primera vez, para no perder lo que ibas cambiando.
  const [costsOpen, setCostsOpen] = useState(false)
  if (tab === 'costos' && !costsOpen) setCostsOpen(true)
  // «Cambiar sus medidas» solo vale mientras se está ahí.
  const ponCambia = c.setCambiaServicio
  useEffect(() => { if (tab !== 'servicios') ponCambia(false) }, [tab, ponCambia])
  // Al regresar de la Lista de cortes, el acomodo que se dejó allá (el de una guardada lo toma `abrir`).
  const { pathname } = useLocation(), ponPlan = c.set
  useEffect(() => { const plan = pathname === '/cotizador' && takeCutReturn('/cotizador'); if (plan) ponPlan({ plan }) }, [pathname])
  useEffect(() => { if (wantCosts && canSeeCosts) setTab('costos') }, [wantCosts, canSeeCosts, setTab])
  const saved = useMemo(() => (c.allQuotes ?? []).filter((q) => q.quoter), [c.allQuotes])
  const tabs: [Tab, string][] = [['cotizar', 'Cotizar'], ['biblioteca', 'Biblioteca'], ['servicios', 'Servicios'], ['despiece', 'Despiece'], ...(canSeeCosts ? [['costos', 'Mis costos'], ['aprendido', 'Aprendido']] as [Tab, string][] : []), ['guardadas', `Guardadas (${saved.length})`]]
  const enPantalla = solo ? undefined : c.r.priceCents

  return (
    <>
      <section className="row-between">
        <h1>Cotizador <Hint title="Cotizador">Elige el mueble, pon medidas y el precio sale solo arriba. Las piezas, las hojas y el 3D están ahí mismo, en «Piezas y hojas». «Servicios» suma instalaciones y trabajos que no son mueble; en «Mis costos» pones lo que te cuesta el material y tu hora.</Hint></h1>
        <Link to="/cotizaciones" className="btn ghost small">Cotizaciones</Link>
      </section>
      <div className="inline-links one-row"><span className="muted">También:</span><Link to="/casa" className="chip chip-ic"><HomeIcon aria-hidden />Casa completa</Link><Link to="/disenar" className="chip chip-ic"><Box aria-hidden />Mueble 3D</Link><Link to="/cocina-3d" className="chip chip-ic"><CookingPot aria-hidden />Cocina 3D</Link><Link to="/cortes" className="chip chip-ic"><Scissors aria-hidden />Lista de cortes</Link></div>
      <div className="tabs tabs-5" role="tablist" aria-label="Cotizador">
        {tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab-btn ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{n}</button>)}
      </div>
      <p className="tab-help">{AYUDA[tab]}</p>

      {tab === 'cotizar' && c.tira && (
        <TiraEntrada tira={tiraDeAhora(c.tira, lines, enPantalla, business.currency)} preguntas={preguntasVivas(c.tira, lines, solo ? undefined : c.shownName)} movida={c.movida} onCerrar={c.soltarTira} onDeshacer={c.deshacer} onRecuperar={c.recuperar} onBorrar={c.borrarApartada} onAgregar={c.agregarALaAnterior} onResponder={c.responder} />
      )}
      {(tab === 'cotizar' || tab === 'servicios') && (
        <PhotoQuote business={business} products={c.products} onIntent={(i, g) => {
          const q = g.client
          c.cargarAqui({ accion: 'auto', origen: 'foto', items: [formDeIntent(i, business)], entendi: i.label, ...(q && { client: { ...(q.name && { nombre: q.name }), ...(q.phone && { telefono: q.phone }), ...(q.when && { cuando: q.when }), ...(q.address && { direccion: q.address }) } }) })
        }} />
      )}
      {tab === 'cotizar' && (
        <div className="quoter-cols">
          {!wide && <TarjetaPrecio c={c} showCosts={canSeeCosts} />}
          <div className="quoter-main">
            <AvisosPrecio c={c} showCosts={canSeeCosts} />
            <section className="card form">
              <MuebleCampos c={c} />
              <TrabajoCampos c={c} showCosts={canSeeCosts} />
              <Proyecto c={c} />
              <AgregarOtro c={c} />
            </section>
            <Productos c={c} />
            <MuebleTaller c={c} showCosts={canSeeCosts} />
          </div>
          <div className="quoter-side">
            {wide && <TarjetaPrecio c={c} showCosts={canSeeCosts} />}
            <Precio c={c} showCosts={canSeeCosts} />
            <Cliente c={c} />
          </div>
        </div>
      )}

      {tab === 'biblioteca' && (
        <Library business={business} cfg={cfg} types={types} mats={mats} over={over} km={num(e.f.km)} money={money}
          onOpenBase={(st) => {
            c.cargarAqui({ accion: 'auto', origen: 'biblioteca', items: [{ kind: 'form', form: formDeBase(sellarBase(st, 3), business, num(e.f.km)), label: baseTitle(st) }], entendi: templateOf(st.key).name })
            requestAnimationFrame(() => setTimeout(() => document.getElementById('cot-taller')?.scrollIntoView({ block: 'start' }), 150))
          }}
          onQuote={(states, more) => {
            if (!states.length) return
            // El primer módulo queda como el mueble principal, con los km del formulario: el flete se cobra una vez.
            const [first, ...rest] = states
            c.cargarAqui({ accion: 'auto', origen: 'biblioteca', items: [{ kind: 'form', form: formDeBase(sellarBase(first, 3), business, num(e.f.km)), label: baseTitle(first) }], ...(rest.length && { lines: more.slice(1) }), entendi: rest.length ? `Tu proyecto de ${states.length} módulos` : templateOf(first.key).name })
          }} />
      )}

      {tab === 'servicios' && (
        <ServicesPanel key={c.vuelta} business={business} cfg={cfg} conf={c.servConf} km={num(e.f.km)} state={e.serv} onChange={(serv) => c.set({ serv })} showCosts={canSeeCosts}
          cambia={c.cambiaServicio}
          onAdd={(s, name) => c.sumarTrabajos([{ form: formDeServicio(s, business, 0) }], name.toLowerCase())}
          onGoCosts={canSeeCosts ? () => setTab('costos') : undefined}
          onPass={(s, sr) => c.ponerServicio(s, sr.material, sr.hours)} />
      )}

      {tab === 'despiece' && <Despiece c={c} />}

      {canSeeCosts && (tab === 'costos' || costsOpen) && <div className="keep" hidden={tab !== 'costos'}><Costs business={business} /></div>}
      {tab === 'aprendido' && canSeeCosts && <QuoteCoach business={business} quotes={saved} jobs={c.jobs ?? []} />}
      {tab === 'guardadas' && <Guardadas c={c} />}
    </>
  )
}

/** Las piezas de lo que se cotiza; en los muebles por medidas también se le agregan otros muebles al proyecto. */
function Despiece({ c }: { c: Cot }) {
  const { e, set, solo, lines, form, cutSpec, shownName, business, acomodo: { shop } } = c, { cutPrefs, customer, quoteId } = e
  if (medidasMal(c)) return <p className="note-box" role="status">Corrige las medidas en «Cotizar» para ver las piezas.</p>
  if (!cutSpec && shop.pieces.length > 0) return (
    <section className="card">
      <h2><Scissors className="i-inline" aria-hidden /> Despiece de {solo ? lines[0].name : shownName}</h2>
      <p className="muted">{shop.pieces.reduce((a, x) => a + x.q, 0)} piezas, en milímetros. Es el mueble que tienes puesto en «Cotizar».</p>
      <table className="cut-table con-canto"><thead><tr><th>Cant.</th><th>Pieza y cantos</th><th>Largo</th><th>Ancho</th></tr></thead><tbody>
        {shop.pieces.map((x, i) => <tr key={i}><td>{x.q}</td><td>{x.n}<small className="muted">{x.mdf ? 'MDF 3 mm' : edgeText(x.e)}</small></td><td>{Math.round(x.l)}</td><td>{Math.round(x.a)}</td></tr>)}
      </tbody></table>
      <div className="quoter-actions"><ToCutsButton pieces={c.acomodo.rows} plan={e.plan} volver={volverACotizar(e.quoteId, c.sucio)} {...(c.acomodo.tableros.length < 2 && { veta: c.acomodo.veta })} title={`${solo ? lines[0].name : shownName}${customer.trim() ? ` · ${customer.trim()}` : ''}`} className="btn primary" /></div>
      <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">El acomodo en hojas, el plano y el 3D están en «Cotizar», en «Piezas y hojas». «Pasar al despiece» abre la Lista de cortes con estas piezas.</small></details>
    </section>
  )
  return (
    <>
      {quoteId && cutSpec && <p className="muted">Este despiece se guarda con la cotización de {customer || 'este cliente'}. Si cambias el grosor, la veta o alguna medida aquí, toca «Guardar despiece en la cotización».</p>}
      <CutListPanel
        business={business}
        initial={cutSpec ? { ...cutSpec, ...(cutPrefs && { grosor: cutPrefs.grosor }) } : undefined}
        initialMore={cutPrefs?.more}
        initialGirar={cutPrefs?.girar}
        onSpecs={(specs, girar) => { const next = { grosor: specs[0].grosor, girar, more: regresarCobrado(specs.slice(1), cutPrefs?.more, form) }; if (stableKey(next) !== stableKey(cutPrefs ?? { grosor: 15, girar: true, more: [] })) set({ cutPrefs: next }) }}
        onSave={quoteId ? async (specs0, girar) => { const specs = [specs0[0], ...regresarCobrado(specs0.slice(1), cutPrefs?.more, form)]; await saveQuoteCut(quoteId, e.tv ? specs.map((s) => sellarSpec(s, e.tv!)) : specs, girar); set({ cutPrefs: { grosor: specs[0].grosor, girar, more: specs.slice(1) } }) } : undefined}
      />
    </>
  )
}

const TIRA_TITULO: Record<Tira['modo'], string> = { puesto: 'Entendí', nueva: 'Entendí', agregado: 'Lo agregué a tu cotización', cambiado: 'Cambié' }

/** Arriba de Cotizar: qué se entendió, lo que falta por decir (con botones) y cómo regresar a lo de antes. */
function TiraEntrada({ tira, preguntas, movida, onCerrar, onDeshacer, onRecuperar, onBorrar, onAgregar, onResponder }: { tira: Tira; preguntas: ReturnType<typeof preguntasVivas>; movida: boolean; onCerrar: () => void; onDeshacer: () => void; onRecuperar: (i: number) => void; onBorrar: (i: number) => void; onAgregar: () => void; onResponder: (i: number, cambios: FichaCambio[]) => void }) {
  const que = tira.modo === 'cambiado' ? tira.cambio?.join(' · ') || tira.entendi : tira.entendi
  const revisar = tira.avisos?.filter((a) => a.nivel !== 'info') ?? [], info = tira.avisos?.filter((a) => a.nivel === 'info') ?? []
  const quien = (d: QuoterDraft) => (typeof d.customer === 'string' && d.customer.trim() ? ` de ${d.customer.trim()}` : '')
  const de = quien(tira.antes), apartadas = apartadasDe(tira)
  // La que se acaba de quitar ya tiene «Deshacer» y «Agregar a la anterior»; las demás se ofrecen siempre.
  const reciente = tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && aMedias(tira.antes)
  const hayAlgo = !!que || !!tira.nota || !!preguntas.length || !!tira.avisos?.length
  const otras = apartadas.map((a, i) => ({ a, i })).filter(({ i }) => !(reciente && i === 0))
  const fila = ({ a, i }: { a: QuoterDraft; i: number }) => (
    <div key={i} className="price-drift-btns">
      <span>Tu cotización anterior{quien(a)} sigue apartada.{typeof a.resumen === 'string' && <><br /><small className="muted">{a.resumen}</small></>}</span>
      <button type="button" className="btn ghost small" onClick={() => onRecuperar(i)}>{tira.nota && !i ? 'Volver a la otra' : 'Recuperarla'}</button>
      <button type="button" className="btn ghost small" aria-label={`Borrar la cotización apartada${quien(a)}`} onClick={() => onBorrar(i)}>Borrar</button>
    </div>
  )
  if (movida && !que && !apartadas.length) return null
  return (
    <section className="note-box price-drift" role="status" aria-label="Lo que llegó al Cotizador">
      {que && <div><strong>{TIRA_TITULO[tira.modo]}:</strong> {que}.{tira.modo !== 'cambiado' && tira.cambio?.length ? ` ${tira.cambio.join(' · ')}.` : ''}</div>}
      {tira.nota && <div>{tira.nota}</div>}
      {revisar.map((a, i) => <div key={i} className="field-warn">{a.texto}</div>)}
      {info.map((a, i) => <small key={i} className="muted">{a.texto}</small>)}
      {preguntas.map(({ p, i, de: cual }) => (
        <div key={i}>
          <div>{cual && <><small className="muted">{cual}</small><br /></>}<strong>{p.texto}</strong></div>
          {p.botones.length > 0 && <div className="chips wrap" role="group" aria-label={cual ? `${cual}: ${p.texto}` : p.texto}>{p.botones.map((b) => <button key={b.texto} type="button" className="chip" onClick={() => onResponder(i, b.cambios)}>{b.texto}</button>)}</div>}
        </div>
      ))}
      {tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && <div>Empecé una cotización nueva. {tira.antes.intacta ? 'Con «Deshacer» vuelves al mueble que estaba.' : tira.antes.clean ? `La${de} sigue guardada sin cambios.` : `La anterior${de} quedó apartada.`}</div>}
      {otras.length === 1 ? fila(otras[0]) : otras.length > 1 && (
        <details className="mini-fold"><summary>Tienes {otras.length} cotizaciones apartadas</summary>{otras.map(fila)}</details>
      )}
      <div className="price-drift-btns">
        {!movida && !tira.nota && tira.modo === 'nueva' && !tira.antes.vacio && <button type="button" className="btn ghost small" onClick={onAgregar}>Agregar a la anterior</button>}
        {!movida && (!tira.nota || tira.modo !== 'nueva') && <button type="button" className="btn ghost small" onClick={onDeshacer}>{tira.previa && tira.previa.tira.modo === tira.modo ? 'Deshacer este cambio' : 'Deshacer'}</button>}
        {hayAlgo && <button type="button" className="btn ghost small" onClick={onCerrar}>Cerrar</button>}
      </div>
    </section>
  )
}
