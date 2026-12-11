import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import type { JobItem } from '../data/jobs'
import type { Business } from '../data/types'
import { updateJob } from '../data/jobs'
import { cutPlan, cutText, drillPlans, jobSketchCut, measurePlan, type MeasurePlan, setPieceState, shopData, stateOf, type CutSheet, type CutStep, type DrillPlan } from '../data/workshop'
import SheetMap from './SheetMap'
import { downloadBlob } from './share'
import JobOffcuts from './JobOffcuts'

type Filter = 'faltan' | 'hechas' | 'todas'

/** Qué lleva una pieza además del corte: canto y perforaciones, en una línea. */
function carries(edges: string, holes: number, note?: string): string {
  const out = [edges === 'Fondo 3 mm' ? 'Fondo de 3 mm, sin canto' : edges === 'Sin canto' ? 'Sin canto' : `Canto: ${edges}`]
  if (holes) out.push(`${holes} ${holes === 1 ? 'perforación' : 'perforaciones'}`)
  if (note) out.push(note)
  return out.join(' · ')
}

/** Dónde va la pieza en la hoja y cómo se perfora. */
function detail(s: CutStep, d: DrillPlan | undefined, offcut: boolean) {
  return (
    <>
      <p>Va {s.w === s.l ? 'a lo largo' : 'atravesada'} en {offcut ? 'el retazo' : 'la hoja'}, a {Math.round(s.x)} mm de la orilla izquierda y {Math.round(s.y)} mm de arriba (dorada en el dibujo).</p>
      {d?.notes.length ? <ul>{d.notes.map((n) => <li key={n}>{n}</li>)}</ul> : <p className="muted">Sin perforaciones especiales.</p>}
    </>
  )
}

const mm = (n: number) => Math.round(n)

/** Todo el trabajo por medida de guía: se pone la guía una vez y se corta todo lo que lleve esa medida. */
function MeasureOrder({ plan }: { plan: MeasurePlan }) {
  if (!plan.groups.length && !plan.sectioning.length) return null
  return (
    <section className="wm-sheet wm-medida" aria-label={`Cortes por medida · ${plan.kind}`}>
      <h3>{plan.kind === 'Tablero' ? 'Cortes por medida' : 'Fondos de 3 mm por medida'}</h3>
      {plan.sectioning.length > 0 && <>
        <h4>1. Seccionar con la sierra circular</h4>
        {plan.sectioning.map((s) => (
          <div key={s.title}>{plan.sectioning.length > 1 && <strong>{s.title}</strong>}<ol className="wm-order s1">{s.cuts.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol></div>
        ))}
      </>}
      <h4>{plan.sectioning.length ? '2. ' : ''}En la sierra de mesa: {plan.groups.length} {plan.groups.length === 1 ? 'medida' : 'medidas'} de guía</h4>
      <small className="muted">Pon la guía en la medida y corta todo lo de esa medida, de todas las hojas, antes de moverla. De cada pedazo saca las tiras en el orden que quieras; lo último que queda ya no se corta.</small>
      <ol className="wm-medidas">
        {plan.groups.map((g, n) => (
          <li key={n}>
            <div className="wm-guia"><b>Guía a {g.m} mm</b><small>{g.cuts} {g.cuts === 1 ? 'corte' : 'cortes'}</small></div>
            <ul>{g.items.map((it) => <li key={it.text}>{it.count > 1 && <b>{it.count} × </b>}{it.text} <small className="muted">({[...new Set(it.nos)].sort((a, b) => a - b).map((x) => `#${x}`).join(', ')})</small></li>)}</ul>
          </li>
        ))}
      </ol>
      {plan.missing.length > 0 && <small className="muted">{plan.missing.join(', ')}: no sale con cortes de orilla a orilla; su orden está abajo, en su hoja.</small>}
    </section>
  )
}

/** El orden de los cortes: primero seccionar con la sierra circular y luego cada sección en la sierra de mesa. */
function CutOrder({ sheet }: { sheet: CutSheet }) {
  const no = new Map(sheet.cuts.map((c, n) => [c, n + 1]))
  const first = sheet.cuts.filter((c) => c.stage === 1)
  if (!first.length) return <ol className="wm-order" aria-label="Orden de los cortes">{sheet.cuts.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol>
  return (
    <div className="wm-seccion" aria-label="Orden de los cortes">
      <h4>1. Seccionar con la sierra circular</h4>
      <ol className="wm-order s1">{first.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol>
      <small className="muted">Quedan {sheet.sections.length} {sheet.sections.length === 1 ? 'sección' : 'secciones'}: {sheet.sections.map((s) => `${s.label} (${mm(s.w)} × ${mm(s.h)} mm)`).join(', ')}. Lo demás es sobrante.</small>
      <h4>2. En la sierra de mesa, sección por sección</h4>
      {sheet.sections.map((s) => {
        const cs = sheet.cuts.filter((c) => c.sec === s.label)
        return (
          <div key={s.label} className="wm-sec">
            <strong><span className="wm-sec-tag">{s.label}</span> {mm(s.w)} × {mm(s.h)} mm · {s.nos.length === 1 ? 'pieza' : 'piezas'} {s.nos.map((n) => `#${n}`).join(', ')}</strong>
            {cs.length ? <ol className="wm-order" start={no.get(cs[0])}>{cs.map((c, n) => <li key={n}>{cutText(c, s)}</li>)}</ol> : <small className="muted">Ya sale a la medida: no lleva más cortes.</small>}
          </div>
        )
      })}
      <small className="muted">En cada sección las medidas son desde su orilla izquierda y de arriba, como queda en el dibujo.</small>
    </div>
  )
}

/**
 * Lista de cortes del modo taller: el despiece completo acomodado hoja por hoja, con lo que lleva cada pieza,
 * para ir palomeando lo que ya se cortó y ver lo que falta.
 */
export default function WorkCuts({ item, business, onError }: { item: JobItem; business: Business; onError: (m: string) => void }) {
  const plan = useMemo(() => cutPlan(item.quote, business, item.job, item.hint ?? item.title), [item.quote, business, item.job, item.hint ?? item.title])
  const drill = useMemo(() => new Map(drillPlans(shopData(item.quote, business, item.job, item.hint ?? item.title).pieces).map((d) => [`${d.name}|${d.l}|${d.a}`, d])), [item.quote, business, item.job, item.hint ?? item.title])
  const [filter, setFilter] = useState<Filter>('todas')
  const [open, setOpen] = useState<number | null>(null)
  // De dónde se escogió la pieza: tocando el dibujo sale su ficha justo debajo de la hoja; tocando la lista se abre ahí.
  const [fromMap, setFromMap] = useState(false)
  const pickRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (fromMap && open != null) pickRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [fromMap, open])
  const pickList = (no: number) => { setFromMap(false); setOpen(open === no ? null : no) }
  const pickMap = (no: number) => { setFromMap(true); setOpen(open === no && fromMap ? null : no) }
  const [order, setOrder] = useState(false)
  const [how, setHow] = useState<'medida' | 'hoja'>('medida')
  const dir = item.job.cutDir ?? 'auto'
  const veta = !!item.quote?.quoter?.base?.opts.veta
  const turn = item.job.rotate ?? !veta
  const { job } = item
  const all = plan.sheets.flatMap((s) => s.steps)
  const isCut = (no: number) => stateOf(job, no) >= 1
  const made = all.filter((s) => isCut(s.no)).length
  const toggle = (no: number) => {
    const st = stateOf(job, no)
    if (st > 1) return onError('Esa pieza ya está enchapada o armada: cámbiala en «Todas las piezas».')
    onError('')
    void setPieceState(item.id, job, no, st ? 0 : 1).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar'))
  }
  const sheetAll = (nos: number[]) => void (async () => {
    let j = job
    for (const no of nos) if (stateOf(j, no) < 1) { await setPieceState(item.id, j, no, 1); j = { ...j, pieceState: { ...j.pieceState, [String(no)]: 1 } } }
  })().catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar'))
  const [sent, setSent] = useState('')
  // El archivo se arma antes, para que al tocar el botón el menú de compartir abra al instante (si tarda, el teléfono lo bloquea).
  const base = (item.title || 'obra').normalize('NFD').replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'obra'
  const sct = useMemo(() => ({
    board: jobSketchCut(item.quote, business, item.job, item.hint ?? item.title, false, base),
    fondo: jobSketchCut(item.quote, business, item.job, item.hint ?? item.title, true, base),
  }), [item.quote, business, item.job, item.hint ?? item.title, base])
  const sendSct = async (fondo: boolean) => {
    const list = fondo ? sct.fondo : sct.board
    if (!list.length) return setSent('No hay piezas de ese material en el despiece.')
    const files = list.map((f) => new File([f.text], f.name, { type: 'application/octet-stream' }))
    const many = files.length > 1 ? ` (${files.length} archivos: las hojas${files.length > 2 ? ` y ${files.length - 1} retazos` : ' y 1 retazo'})` : ''
    setSent('')
    let shared = false
    try {
      if (typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare({ files }))) {
        await navigator.share({ files, title: files[0].name })
        shared = true
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
    }
    if (shared) return setSent(`Listo${many}: ábrelos con SketchCut PRO desde donde los mandaste.`)
    try {
      let ok = true
      for (const f of files) ok = (await downloadBlob(f, f.name)) && ok
      setSent(ok ? `Se descargó${many || ` ${files[0].name}`} en Descargas del teléfono. Ábrelo con SketchCut PRO.` : 'No se descargó.')
    } catch (e) {
      setSent(e instanceof Error ? e.message : 'No se pudo descargar el archivo.')
    }
  }
  const whole = plan.sheets.filter((s) => !s.offcut)
  const offs = plan.sheets.filter((s) => s.offcut)
  const kinds = { Tablero: whole.filter((s) => s.kind === 'Tablero').length, 'Fondo 3 mm': whole.filter((s) => s.kind === 'Fondo 3 mm').length }
  return (
    <div className="wm-cuts">
      <div className="row-between"><strong>Lista de cortes</strong><strong>{made} de {all.length} cortadas</strong></div>
      <div className="wm-bar" aria-hidden><i style={{ width: `${all.length ? (made / all.length) * 100 : 0}%` }} /></div>
      <small className="muted">
        {kinds.Tablero} {kinds.Tablero === 1 ? 'hoja' : 'hojas'} de tablero{kinds['Fondo 3 mm'] ? ` y ${kinds['Fondo 3 mm']} de fondo` : ''}{offs.length ? `, más ${offs.length} ${offs.length === 1 ? 'retazo' : 'retazos'}` : ''}. Toca una pieza cuando la cortes; toca el renglón de abajo para ver cómo va.
      </small>
      <div className="wm-sct">
        <button type="button" className="btn ghost small" onClick={() => void sendSct(false)}>Mandar a SketchCut (.sct)</button>
        {kinds['Fondo 3 mm'] > 0 && <button type="button" className="btn ghost small" onClick={() => void sendSct(true)}>Fondos a SketchCut (.sct)</button>}
        <small className="muted">Va el despiece completo tal como está aquí (con tus correcciones), para acomodarlo en SketchCut PRO.{offs.length ? ' Cada retazo escogido va en su propio archivo, con sus piezas.' : ''}</small>
        {sent && <p className="wm-sct-msg" role="status">{sent}</p>}
      </div>
      <JobOffcuts item={item} business={business} sheets={plan.sheets} onError={onError} />
      <div className="wm-dir">
        <small className="muted">Sentido de los cortes (todos van derechos, de orilla a orilla)</small>
        <div className="chips" role="group" aria-label="Sentido de los cortes">
          {([['auto', 'Mixto'], ['largo', 'Horizontal'], ['ancho', 'Vertical']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`chip ${dir === k ? 'on' : ''}`} aria-pressed={dir === k} onClick={() => void updateJob(item.id, { cutDir: k === 'auto' ? undefined : k }).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar'))}>{l}</button>
          ))}
        </div>
        <small className="muted">{dir === 'largo' ? 'Tiras a lo largo de la hoja: primero cortes largos, luego cada tira se troza.' : dir === 'ancho' ? 'Tiras a lo ancho de la hoja: primero cortes cortos, luego cada tira se troza.' : 'Combina los dos sentidos para gastar menos hojas.'}</small>
        <label className="check"><input type="checkbox" checked={turn} onChange={(e) => void updateJob(item.id, { rotate: e.target.checked }).catch((er) => onError(er instanceof Error ? er.message : 'No se pudo guardar'))} /><span>Se pueden girar las piezas{veta && !turn ? ' (la cotización dice color con veta)' : ''}</span></label>
        <label className="check"><input type="checkbox" checked={order} onChange={(e) => setOrder(e.target.checked)} /><span>Ver el orden de los cortes</span></label>
        {order && (
          <div className="chips" role="group" aria-label="Cómo ordenar los cortes">
            {([['medida', 'Por medida (sin mover la guía)'], ['hoja', 'Hoja por hoja']] as const).map(([k, l]) => (
              <button key={k} type="button" className={`chip ${how === k ? 'on' : ''}`} aria-pressed={how === k} onClick={() => setHow(k)}>{l}</button>
            ))}
          </div>
        )}
      </div>
      <div className="chips" role="group" aria-label="Qué piezas ver">
        {([['todas', `Todas (${all.length})`], ['faltan', `Faltan (${all.length - made})`], ['hechas', `Hechas (${made})`]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {order && how === 'medida' && (['Tablero', 'Fondo 3 mm'] as const).map((k) => <MeasureOrder key={k} plan={measurePlan(plan.sheets, k)} />)}
      {plan.tooBig.length > 0 && <p className="error" role="alert">No caben en la hoja: {plan.tooBig.map((u) => `#${u.no} ${u.name}`).join(', ')}.</p>}
      {plan.sheets.map((sh) => {
        const steps = sh.steps.filter((s) => filter === 'todas' || (filter === 'hechas') === isCut(s.no))
        const left = sh.steps.filter((s) => !isCut(s.no))
        if (!steps.length) return null
        return (
          <section key={`${sh.kind}${sh.offcut ? 'r' : ''}${sh.index}`} className="wm-sheet">
            <div className="row-between">
              <h3>{sh.offcut ? `Retazo ${Math.round(sh.l) / 10} × ${Math.round(sh.a) / 10} cm · ${sh.kind}` : `${sh.kind} · hoja ${sh.index} de ${kinds[sh.kind]}`}</h3>
              <small className="muted">{left.length ? `faltan ${left.length}` : 'completa'} · se usa {Math.round(sh.usedPct)} %</small>
            </div>
            <SheetMap sheet={sh} current={open ?? undefined} done={isCut} onPick={pickMap} order={order && (how === 'hoja' || !sh.roots || 'lines')} />
            {fromMap && (() => {
              const s = sh.steps.find((x) => x.no === open)
              if (!s) return null
              const d = drill.get(`${s.name.replace(/ \(\d+ de \d+\)$/, '')}|${s.l}|${s.a}`)
              const cut = isCut(s.no)
              return (
                <div className={`wm-pick ${cut ? 'done' : ''}`} ref={pickRef} role="status">
                  <div className="wm-pick-head">
                    <button type="button" className="wm-check" role="checkbox" aria-checked={cut} aria-label={`Pieza ${s.no} ${s.name}: ${cut ? 'cortada' : 'por cortar'}`} onClick={() => toggle(s.no)}>{cut && <Check aria-hidden />}</button>
                    <div>
                      <small>Esta es la pieza</small>
                      <strong>#{s.no} {s.name}</strong>
                    </div>
                    <button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => setOpen(null)}><X aria-hidden /></button>
                  </div>
                  <p className="wm-pick-size">{s.l} × {s.a} mm</p>
                  <small>{carries(s.edges, d?.holes.length ?? 0)}{cut ? ' · ya cortada' : ''}</small>
                  {detail(s, d, !!sh.offcut)}
                </div>
              )
            })()}
            {order && (how === 'hoja' || !sh.roots) && sh.cuts.length > 0 && <CutOrder sheet={sh} />}
            <ul className="wm-cutlist">
              {steps.map((s) => {
                const d = drill.get(`${s.name.replace(/ \(\d+ de \d+\)$/, '')}|${s.l}|${s.a}`)
                const cut = isCut(s.no)
                return (
                  <li key={s.no} className={`${cut ? 'done' : ''} ${open === s.no ? 'open' : ''}`}>
                    <button type="button" className="wm-check" role="checkbox" aria-checked={cut} aria-label={`Pieza ${s.no} ${s.name}: ${cut ? 'cortada' : 'por cortar'}`} onClick={() => toggle(s.no)}>{cut && <Check aria-hidden />}</button>
                    <button type="button" className="wm-cutrow" aria-expanded={open === s.no && !fromMap} onClick={() => pickList(s.no)}>
                      <span><b>#{s.no}</b> {s.name}</span>
                      <strong>{s.l} × {s.a} mm</strong>
                      <small>{carries(s.edges, d?.holes.length ?? 0)}</small>
                    </button>
                    {open === s.no && !fromMap && <div className="wm-cutmore">{detail(s, d, !!sh.offcut)}</div>}
                  </li>
                )
              })}
            </ul>
            {left.length > 1 && <button type="button" className="btn ghost small" onClick={() => sheetAll(left.map((s) => s.no))}>Marcar toda la hoja como cortada</button>}
          </section>
        )
      })}
      {all.length > 0 && made === all.length && <p className="success" role="status">Todo cortado. Ya puedes pasar la obra a armado.</p>}
    </div>
  )
}
