import { useEffect, useMemo, useState } from 'react'
import { Check, Hammer, Scissors, Truck, Undo2, Wrench } from 'lucide-react'
import type { JobItem } from '../data/jobs'
import type { Label } from '../data/labels'
import { avanceTaller, PASO_NOMBRE, PASOS, type PasoTaller } from '../data/pasoTaller'
import type { Business } from '../data/types'
import { assemblySteps, cutPlan, setPieceStates, toggleAssemblyStep, type ShopData } from '../data/workshop'
import { explicar } from './forms'
import { CortesGuiados } from './WorkCuts'

const ICONO = { cortar: Scissors, enchapar: Wrench, armar: Hammer, entregar: Truck } as const

/** Lo que toca hacer ahora, en grande y con un solo botón: cortar, pegar canto, armar y entregar. Todo se puede deshacer. */
export default function TallerFacil({ item, business, data, units, onError }: { item: JobItem; business: Business; data: ShopData; units: Label[]; onError: (m: string) => void }) {
  const { job } = item, pasos = useMemo(() => assemblySteps(data), [data]), a = useMemo(() => avanceTaller(job, units, pasos), [job, units, pasos])
  const [elegido, setElegido] = useState<PasoTaller>(), [corta, setCorta] = useState(false), [seguro, setSeguro] = useState(false), [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ texto: string; hacer: () => Promise<unknown> }>()
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(undefined), 8000); return () => clearTimeout(t) }, [undo])
  const hojas = useMemo(() => (corta ? cutPlan(item.quote, business, job, item.hint ?? item.title).sheets : []), [corta, item, business, job])
  const ve = elegido ?? a.ahora, Icono = ICONO[ve]
  const hechas = { cortar: a.cortar.hechas, enchapar: a.enchapar.hechas, armar: a.armar.hechas, entregar: 0 }, total = { cortar: a.cortar.total, enchapar: a.enchapar.total, armar: a.armar.total, entregar: 0 }
  const listo = (p: PasoTaller) => PASOS.indexOf(p) < PASOS.indexOf(a.ahora) || (total[p] > 0 && hechas[p] === total[p])
  /** Guarda y deja deshacer. Al terminar un paso, brinca solo al que sigue. */
  const hace = (texto: string, p: () => Promise<unknown>, deshacer: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); onError(''); setSeguro(false)
    void p().then(() => { setUndo({ texto, hacer: deshacer }); setElegido((e) => (e === a.ahora ? undefined : e)) }, (e) => onError(explicar(e, 'guardar'))).finally(() => setBusy(false))
  }
  const marca = (texto: string, nos: number[], a1: number, antes: number) => hace(texto, () => setPieceStates(item.id, nos, a1, data), () => setPieceStates(item.id, nos, antes, data))
  const paso = a.armar.i !== undefined ? pasos[a.armar.i] : undefined
  return (
    <section className="card facil" aria-label="Lo que toca hacer">
      <div className="facil-pasos" role="group" aria-label="Pasos">
        {PASOS.map((p) => <button key={p} type="button" className={`${ve === p ? 'on' : ''} ${listo(p) ? 'hecho' : ''}`} aria-pressed={ve === p} onClick={() => { setElegido(p); setSeguro(false) }}>{listo(p) ? <Check size={16} aria-hidden /> : null}{PASO_NOMBRE[p]}</button>)}
      </div>
      <div className="facil-que">
        <Icono size={28} aria-hidden />
        <span><small className="muted">{ve === a.ahora ? 'Ahora toca' : listo(ve) ? 'Ya está' : 'Después'}</small><h2>{PASO_NOMBRE[ve]}</h2></span>
        {total[ve] > 0 && <strong>{hechas[ve]} de {total[ve]}</strong>}
      </div>
      {total[ve] > 0 && <div className="wm-bar" aria-hidden><i style={{ width: `${(hechas[ve] / total[ve]) * 100}%` }} /></div>}

      {ve === 'cortar' && (a.cortar.faltan.length ? <>
        <p>{a.cortar.hechas ? `Faltan ${a.cortar.faltan.length} piezas.` : `Son ${a.cortar.total} piezas.`} Te digo corte por corte a qué medida poner la guía.</p>
        <button type="button" className="btn primary big-btn" onClick={() => setCorta(true)}><Scissors size={20} aria-hidden /> {a.cortar.hechas ? 'Seguir cortando' : 'Empezar a cortar'}</button>
        {seguro ? <div className="facil-seguro" role="group" aria-label="Confirmar"><span>¿Ya cortaste las {a.cortar.faltan.length} que faltan?</span><button type="button" className="btn primary small" disabled={busy} onClick={() => marca(`${a.cortar.faltan.length} piezas cortadas`, a.cortar.faltan, 1, 0)}>Sí, todas</button><button type="button" className="btn ghost small" onClick={() => setSeguro(false)}>No</button></div>
          : <button type="button" className="btn ghost" onClick={() => setSeguro(true)}><Check size={18} aria-hidden /> Ya está todo cortado</button>}
      </> : <p className="success">Todo cortado.</p>)}

      {ve === 'enchapar' && (a.enchapar.total === 0 ? <p className="muted">Este mueble no lleva canto.</p> : a.enchapar.hechas === a.enchapar.total ? <p className="success">Todo con su canto.</p> : <>
        <p>Toca la palomita cuando ya le pegaste el canto a esas piezas.</p>
        <ul className="facil-lista">
          {a.enchapar.grupos.filter((g) => g.hechas < g.nos.length).map((g) => (
            <li key={`${g.code}${g.nos[0]}`}>
              <strong className="piece-code">{g.code}</strong>
              <span><b>{g.nos.length > 1 && `${g.nos.length} × `}{g.name}</b><small>{g.l} × {g.a} mm</small><small>Canto: {g.edges}</small>{g.listas.length + g.hechas < g.nos.length && <small className="neg">{g.listas.length ? `Cortadas: ${g.listas.length + g.hechas} de ${g.nos.length}` : 'Falta cortarla'}</small>}</span>
              <button type="button" className="wm-check" aria-label={`Ya tiene canto: ${g.name} ${g.code}`} disabled={busy || !g.listas.length} onClick={() => marca(`Canto en ${g.name} ${g.code}`, g.listas, 2, 1)}><Check aria-hidden /></button>
            </li>
          ))}
        </ul>
        {(() => { const nos = a.enchapar.grupos.flatMap((g) => g.listas); return nos.length > 1 && (seguro ? <div className="facil-seguro" role="group" aria-label="Confirmar"><span>¿Ya tienen canto las {nos.length}?</span><button type="button" className="btn primary small" disabled={busy} onClick={() => marca(`Canto en ${nos.length} piezas`, nos, 2, 1)}>Sí, todas</button><button type="button" className="btn ghost small" onClick={() => setSeguro(false)}>No</button></div> : <button type="button" className="btn ghost" onClick={() => setSeguro(true)}><Check size={18} aria-hidden /> Ya está todo el canto</button>) })()}
      </>)}

      {ve === 'armar' && (paso ? <>
        <h3>{a.armar.i! + 1}. {paso.title}</h3>
        <p>{paso.text}</p>
        {paso.pieces.length > 0 && <ul className="facil-usa" aria-label="Piezas que se usan">{paso.pieces.map((x) => { const [c, ...r] = x.split(' · '); return <li key={x}><strong className="piece-code">{c}</strong> {r.join(' · ')}</li> })}</ul>}
        {paso.hardware.length > 0 && <p className="note-box">Herraje: {paso.hardware.join(', ')}.</p>}
        <button type="button" className="btn primary big-btn" disabled={busy} onClick={() => { const i = a.armar.i!; hace(`Paso ${i + 1} terminado`, () => toggleAssemblyStep(item.id, i, data), () => toggleAssemblyStep(item.id, i, data)) }}><Check size={20} aria-hidden /> Ya está</button>
      </> : <p className="success">Ya está armado.</p>)}

      {ve === 'entregar' && <p>{job.stage === 'instalado' ? 'Ya se instaló.' : a.ahora === 'entregar' ? 'Ya está listo para llevarlo e instalarlo.' : 'Cuando termines de armarlo, aquí lo pasas a entrega.'}</p>}

      {undo && <p className="notice ok cut-undo" role="status"><span>✓ {undo.texto}</span><button type="button" className="btn ghost small" onClick={() => { const u = undo; setUndo(undefined); void u.hacer().catch((e) => onError(explicar(e, 'deshacer'))) }}><Undo2 size={16} aria-hidden /> Deshacer</button></p>}
      {corta && hojas.length > 0 && <CortesGuiados item={item} data={data} sheets={hojas} onClose={() => setCorta(false)} />}
    </section>
  )
}
