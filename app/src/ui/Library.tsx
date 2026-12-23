import { sellarBase } from '../data/carpentry'
import { useEffect, useMemo, useState } from 'react'
import { Copy, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { Business } from '../data/types'
import { MAX_IGUALES, baseTitle, calcBaseOnce, clampCount, defaultValues, edgeText, fieldCount, fieldIssues, fieldMm, fieldShown, fieldWide, golaFits, hardwareList, templateOf, type BaseResult, type BaseState, type FrontPart } from '../data/bases'
import { toeOf } from '../data/front'
import { readNumber } from '../data/number'
import { COLLECTIONS, dimsText, itemsOf, loadProject, moduleLine, projectTotals, restyle, saveProject, searchItems, styleText, type LibItem, type ProjMod, type Style } from '../data/library'
import type { JobOverrides, JobType, Mat, QLine, QuoterConfig } from '../data/quoter'
import ToCutsButton from './ToCuts'

type Props = {
  business: Business
  cfg: QuoterConfig
  types: Record<string, JobType>
  mats: Mat[]
  over: JobOverrides
  /** Kilómetros al cliente (del formulario de Cotizar): el flete del proyecto. */
  km: number
  money: (cents: number) => string
  /** Manda los módulos a la cotización: el primero queda como el mueble principal y los demás como productos. */
  onQuote: (states: BaseState[], lines: QLine[]) => void
  /** Abre el módulo en Bases (plano, 3D y acomodo en hojas). */
  onOpenBase: (state: BaseState) => void
}

const uid = () => Math.random().toString(36).slice(2, 10)

/** Dibujo del frente del módulo: puertas, cajones, huecos y zoclo. */
export function FrontDraw({ state, cfg, big = false }: { state: BaseState; cfg: QuoterConfig; big?: boolean }) {
  const d = useMemo(() => {
    try {
      const t = templateOf(state.key)
      const [W, H] = t.dims({ ...defaultValues(t), ...state.values })
      const b = calcBaseOnce(sellarBase(state, 3), cfg).built
      return { W, H, front: b.front ?? [], toe: toeOf(b.pieces) }
    } catch { return undefined }
  }, [state, cfg])
  if (!d || !(d.W > 0) || !(d.H > 0)) return <div className={`lib-draw ${big ? 'big' : ''}`} aria-hidden><Layers /></div>
  const { W, H, front, toe } = d
  const pad = Math.max(W, H + toe) * 0.04
  const part = (p: FrontPart, i: number) => {
    const m = Math.min(p.w, p.h)
    const horizontal = p.kind === 'drawer' || p.w > p.h * 1.6
    const hl = Math.min(m * 0.5, 160)
    return (
      <g key={i}>
        <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={W * 0.006} className={p.kind === 'open' ? 'open' : 'face'} />
        {p.kind === 'open' && Array.from({ length: p.shelves ?? 0 }, (_, k) => <line key={k} x1={p.x} x2={p.x + p.w} y1={p.y + ((k + 1) * p.h) / ((p.shelves ?? 0) + 1)} y2={p.y + ((k + 1) * p.h) / ((p.shelves ?? 0) + 1)} className="shelf" />)}
        {p.marco && <rect x={p.x + 70} y={p.y + 70} width={p.w - 140} height={p.h - 140} className="marco" />}
        {p.kind !== 'open' && !p.liso && (horizontal
          ? <line x1={p.x + p.w / 2 - hl / 2} x2={p.x + p.w / 2 + hl / 2} y1={p.y + Math.min(p.h * 0.28, 60)} y2={p.y + Math.min(p.h * 0.28, 60)} className="pull" />
          : <line x1={p.x + p.w - Math.min(p.w * 0.18, 50)} x2={p.x + p.w - Math.min(p.w * 0.18, 50)} y1={p.y + p.h / 2 - hl / 2} y2={p.y + p.h / 2 + hl / 2} className="pull" />)}
      </g>
    )
  }
  return (
    <svg className={`lib-draw ${big ? 'big' : ''}`} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + toe + 2 * pad}`} role="img" aria-label={`Dibujo del frente: ${baseTitle(state)}`} preserveAspectRatio="xMidYMid meet">
      <rect x={0} y={0} width={W} height={H} className="body" />
      {toe > 0 && <rect x={W * 0.03} y={H} width={W * 0.94} height={toe} className="toe" />}
      {front.map(part)}
    </svg>
  )
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="lib-opt">
      <span>{label}</span>
      <div className={`seg ${options.length === 3 ? 'three' : ''}`} role="group" aria-label={label}>
        {options.map(([v, n]) => <button key={v} type="button" aria-selected={value === v} aria-pressed={value === v} onClick={() => onChange(v)}>{n}</button>)}
      </div>
    </div>
  )
}

export default function Library({ business, cfg, types, mats, over, km, money, onQuote, onOpenBase }: Props) {
  const [col, setCol] = useState(COLLECTIONS[0].key)
  const [q, setQ] = useState('')
  const [mods, setMods] = useState<ProjMod[]>(() => loadProject(business.id))
  const [view, setView] = useState<'lista' | 'proyecto'>('lista')
  const [edit, setEdit] = useState<{ id?: string; state: BaseState } | null>(null)
  const [raw, setRaw] = useState<Record<string, string>>({})
  const [sure, setSure] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => { saveProject(business.id, mods) }, [business.id, mods])

  const collection = COLLECTIONS.find((c) => c.key === col) ?? COLLECTIONS[0]
  const items = useMemo(() => (q.trim() ? searchItems(q, cfg) : itemsOf(collection, cfg)), [q, collection, cfg])
  const priceOf = (s: BaseState) => { try { return moduleLine(s, cfg, types, mats, over).priceCents } catch { return 0 } }
  const prices = useMemo(() => new Map(items.map((it) => [it.id, priceOf(it.state)])), [items, cfg, types, mats, over]) // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useMemo(() => { try { return mods.length ? projectTotals(mods, cfg, types, mats, over, km) : undefined } catch { return undefined } }, [mods, cfg, types, mats, over, km])
  const count = mods.reduce((a, m) => a + Math.max(1, m.state.opts.iguales || 1), 0)

  const open = (it: LibItem) => { setRaw({}); setNote(''); setEdit({ state: structuredClone(it.state) }) }
  const put = (state: BaseState) => setEdit((e) => (e ? { ...e, state } : e))
  const setQty = (id: string, n: number) => setMods(mods.map((m) => (m.id === id ? { ...m, state: { ...m.state, opts: { ...m.state.opts, iguales: Math.max(1, Math.min(MAX_IGUALES, n)) } } } : m)))
  const all = (st: Style) => setMods(mods.map((m) => ({ ...m, state: restyle(m.state, st) })))

  // ——— Un módulo abierto: medidas, estilo, precio y despiece ———
  if (edit) {
    const s = edit.state
    const t = templateOf(s.key)
    let r: BaseResult | undefined
    try { r = calcBaseOnce(sellarBase(s, 3), cfg) } catch { r = undefined }
    const line = r ? moduleLine(s, cfg, types, mats, over) : undefined
    const pcs = r ? r.built.pieces.reduce((a, p) => a + p.q, 0) : 0
    const abre = s.opts.gola ? 'gola' : s.opts.pushOpen ? 'push' : 'jaladera'
    const hasFronts = !!r && r.built.puertas + r.built.cajones > 0
    const issues = fieldIssues(s, raw)
    const firstError = Object.values(issues).find((x) => x.level === 'error')
    const setField = (k: string, text: string) => {
      setRaw({ ...raw, [k]: text })
      const fd = t.fields.find((x) => x.k === k)
      const n = readNumber(text) ?? 0
      put({ ...s, values: { ...s.values, [k]: fd && fieldCount(fd) ? clampCount(fd, n) : n } })
    }
    return (
      <>
        <section className="card lib-edit">
          <button type="button" className="link" onClick={() => setEdit(null)}>← {edit.id ? 'Volver al proyecto' : 'Volver a la biblioteca'}</button>
          <h3>{baseTitle(s)}</h3>
          <FrontDraw state={s} cfg={cfg} big />
          <div className="two fields">
            {t.fields.filter((fd) => fieldShown(fd, s.values)).map((fd) => (
              <label key={fd.k} className={fieldWide(fd) ? 'wide' : undefined}>
                <span>{fd.label}{fieldMm(fd) && <small className="muted"> (mm)</small>}</span>
                {fd.choices ? (
                  <select value={s.values[fd.k] ?? fd.def} onChange={(e) => put({ ...s, values: { ...s.values, [fd.k]: Number(e.target.value) } })}>
                    {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                ) : (
                  <input value={raw[fd.k] ?? String(s.values[fd.k] ?? fd.def)} inputMode="numeric" aria-invalid={issues[fd.k]?.level === 'error' || undefined} onChange={(e) => setField(fd.k, e.target.value)}
                    onBlur={() => { if (raw[fd.k] !== undefined && readNumber(raw[fd.k]) !== null) setRaw(({ [fd.k]: _done, ...rest }) => rest) }} />
                )}
                {issues[fd.k]
                  ? <small className={`hint ${issues[fd.k].level === 'error' ? 'error' : 'field-warn'}`} role={issues[fd.k].level === 'error' ? 'alert' : 'note'}>{issues[fd.k].text}</small>
                  : !fd.choices && fieldMm(fd) && (s.values[fd.k] ?? fd.def) > 0 && <small className="muted mm-eq">= {(s.values[fd.k] ?? fd.def) / 10} cm</small>}
              </label>
            ))}
            <label>
              ¿Cuántos iguales?
              <input value={raw.__n ?? String(s.opts.iguales || 1)} inputMode="numeric" onChange={(e) => { setRaw({ ...raw, __n: e.target.value }); put({ ...s, opts: { ...s.opts, iguales: Math.max(1, Math.min(MAX_IGUALES, parseInt(e.target.value) || 1)) } }) }} onBlur={() => setRaw(({ __n: _n, ...rest }) => rest)} />
            </label>
          </div>
          {!!t.presets?.length && (
            <div className="chips wrap" role="group" aria-label="Medidas comunes">
              {t.presets.map((ps) => <button key={ps.name} type="button" className="chip" onClick={() => { setRaw({}); put({ ...s, values: { ...s.values, ...ps.v } }) }}>{ps.name}</button>)}
            </div>
          )}
          {hasFronts && (
            <>
              <Seg label="Cómo abre" value={abre} options={golaFits(s.key) ? [['jaladera', 'Jaladera'], ['gola', 'Gola'], ['push', 'Push']] : [['jaladera', 'Jaladera'], ['push', 'Push-open']]} onChange={(v) => put(restyle(s, { gola: v === 'gola', pushOpen: v === 'push' }))} />
              <Seg label="Frente" value={s.opts.frente === 'shaker' ? 'shaker' : 'liso'} options={[['liso', 'Liso'], ['shaker', 'Shaker']]} onChange={(v) => put(restyle(s, { frente: v }))} />
            </>
          )}
          {!!r && r.built.cajones > 0 && <Seg label="Corredera" value={s.opts.corredera === 'oculta' ? 'oculta' : 'tele'} options={[['tele', 'Telescópica'], ['oculta', 'Oculta']]} onChange={(v) => put(restyle(s, { corredera: v }))} />}
          <label className="check"><input type="checkbox" checked={s.opts.suave} onChange={(e) => put({ ...s, opts: { ...s.opts, suave: e.target.checked } })} /><span>Bisagras de cierre suave</span></label>
          <label className="check"><input type="checkbox" checked={s.opts.veta} onChange={(e) => put({ ...s, opts: { ...s.opts, veta: e.target.checked } })} /><span>Color con veta (las piezas no se giran en la hoja)</span></label>
          {t.cubierta && <label className="check"><input type="checkbox" checked={s.opts.cubierta} onChange={(e) => put({ ...s, opts: { ...s.opts, cubierta: e.target.checked } })} /><span>Incluir cubierta</span></label>}
        </section>

        {r && line ? (
          <section className="card" aria-live="polite">
            <div className="row-between">
              <div>
                <small className="muted">Precio de este módulo{km > 0 ? ' · sin flete' : ''}</small>
                <strong className="lib-price">{firstError ? 'Faltan medidas' : money(line.priceCents)}</strong>
              </div>
              <small className="muted lib-facts">{Math.round(r.m2 * 100) / 100} m² · {pcs} piezas<br />{r.board.sheets.length} {r.board.sheets.length === 1 ? 'hoja' : 'hojas'} si se corta solo</small>
            </div>
            {r.board.tooBig.length + r.mdf.tooBig.length > 0 && <p className="notice bad" role="alert">No caben en la hoja: {[...r.board.tooBig, ...r.mdf.tooBig].map((i) => `${r.built.pieces[i].n} (${r.built.pieces[i].l}×${r.built.pieces[i].a})`).join(', ')}. Pártelas en dos o cambia la medida.</p>}
            <details className="mini-fold">
              <summary>Despiece: {pcs} piezas</summary>
              <div className="scroll">
                <table className="cut-table">
                  <thead><tr><th>Cant.</th><th>Pieza</th><th>Medida (mm)</th><th>Canto</th></tr></thead>
                  <tbody>
                    {r.built.pieces.map((p, i) => <tr key={i}><td>{p.q}</td><td>{p.n}{p.mdf ? ' · MDF delgado' : ''}</td><td>{p.l} × {p.a}</td><td>{edgeText(p.e)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </details>
            <details className="mini-fold">
              <summary>Herrajes y notas</summary>
              <ul className="lib-list">
                {hardwareList(r.built.hw, r.tornillos, s.opts.suave, r, !!s.opts.pushOpen).map((x) => <li key={x}>{s.opts.corredera === 'oculta' ? x.replace('correderas de', 'correderas ocultas de') : x}</li>)}
                {(r.built.extras ?? []).map((x) => <li key={x.name}>{x.qty} {x.unit} de {x.name.toLowerCase()}</li>)}
                {r.built.notes.map((x) => <li key={x} className="muted">{x}</li>)}
              </ul>
            </details>
            {note && <p className="note-box" role="status">{note}</p>}
            {firstError && <p className="notice bad" role="alert">Corrige las medidas marcadas en rojo. {firstError.text}</p>}
            <div className="lib-acts">
              <button type="button" className="btn primary" disabled={!!firstError} onClick={() => {
                if (edit.id) { setMods(mods.map((m) => (m.id === edit.id ? { ...m, state: s } : m))); setEdit(null); setView('proyecto') }
                else { setMods([...mods, { id: uid(), state: s }]); setNote('Listo: quedó en tu proyecto. Puedes cambiarle la medida y agregarlo otra vez, o volver por más módulos.') }
              }}>{edit.id ? 'Guardar cambios' : <><Plus aria-hidden /> Agregar al proyecto</>}</button>
              {!edit.id && <button type="button" className="btn ghost" disabled={!!firstError} onClick={() => onQuote([s], [])}>Cotizar solo este</button>}
              <ToCutsButton pieces={r.built.pieces} title={baseTitle(s)} />
              <button type="button" className="btn ghost" onClick={() => onOpenBase(s)}>Ver plano, 3D y acomodo en hojas</button>
            </div>
          </section>
        ) : <p className="note-box warn" role="note">Con esas medidas no se puede armar. Revisa los números.</p>}
        {mods.length > 0 && !edit.id && <button type="button" className="btn dark lib-bar" onClick={() => { setEdit(null); setView('proyecto') }}>Ver proyecto: {count} {count === 1 ? 'módulo' : 'módulos'} · {money(totals?.totalCents ?? 0)}</button>}
      </>
    )
  }

  // ——— El proyecto: todos los módulos, el total y un solo despiece ———
  if (view === 'proyecto') {
    const pcs = totals ? totals.built.pieces.reduce((a, p) => a + p.q, 0) : 0
    return (
      <>
        <section className="card">
          <button type="button" className="link" onClick={() => setView('lista')}>← Agregar más módulos</button>
          <h3>Tu proyecto</h3>
          {mods.length === 0 && <p className="empty-line">Todavía no hay módulos. Vuelve a la biblioteca y agrega los que lleva el trabajo.</p>}
          <ul className="lib-proj">
            {mods.map((m, i) => (
              <li key={m.id}>
                <FrontDraw state={m.state} cfg={cfg} />
                <div className="lib-proj-main">
                  <strong>{baseTitle(m.state)}</strong>
                  <small className="muted">{[dimsText(m.state), styleText(m.state.opts)].filter(Boolean).join(' · ')}</small>
                  <strong className="lib-proj-price">{money(totals?.lines[i]?.priceCents ?? 0)}</strong>
                  <div className="lib-row-acts">
                    <div className="lib-qty" role="group" aria-label="Cuántos iguales">
                      <button type="button" className="icon-btn" aria-label="Uno menos" disabled={(m.state.opts.iguales || 1) <= 1} onClick={() => setQty(m.id, (m.state.opts.iguales || 1) - 1)}>−</button>
                      <span>{m.state.opts.iguales || 1}</span>
                      <button type="button" className="icon-btn" aria-label="Uno más" onClick={() => setQty(m.id, (m.state.opts.iguales || 1) + 1)}>+</button>
                    </div>
                    <button type="button" className="icon-btn" aria-label={`Cambiar medidas de ${baseTitle(m.state)}`} onClick={() => { setRaw({}); setNote(''); setEdit({ id: m.id, state: structuredClone(m.state) }) }}><Pencil aria-hidden /></button>
                    <button type="button" className="icon-btn" aria-label={`Duplicar ${baseTitle(m.state)}`} onClick={() => setMods([...mods.slice(0, i + 1), { id: uid(), state: structuredClone(m.state) }, ...mods.slice(i + 1)])}><Copy aria-hidden /></button>
                    <button type="button" className="icon-btn" aria-label={`Quitar ${baseTitle(m.state)}`} onClick={() => setMods(mods.filter((x) => x.id !== m.id))}><Trash2 aria-hidden /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {totals && (
          <>
            <section className="card">
              <h3>Cambiar todo el proyecto</h3>
              <small className="muted">Un toque y cambian todos los módulos; las medidas no se mueven.</small>
              <div className="chips wrap" role="group" aria-label="Estilo de todo el proyecto">
                <button type="button" className="chip" onClick={() => all({ gola: false, pushOpen: false })}>Con jaladera</button>
                <button type="button" className="chip" onClick={() => all({ gola: true, pushOpen: false })}>Con gola</button>
                <button type="button" className="chip" onClick={() => all({ gola: false, pushOpen: true })}>Push-open</button>
                <button type="button" className="chip" onClick={() => all({ frente: 'liso' })}>Frente liso</button>
                <button type="button" className="chip" onClick={() => all({ frente: 'shaker' })}>Frente shaker</button>
                <button type="button" className="chip" onClick={() => all({ corredera: 'tele' })}>Corredera telescópica</button>
                <button type="button" className="chip" onClick={() => all({ corredera: 'oculta' })}>Corredera oculta</button>
              </div>
            </section>

            <section className="card" aria-live="polite">
              <small className="muted">Total del proyecto · {count} {count === 1 ? 'módulo' : 'módulos'}</small>
              <strong className="lib-price">{money(totals.totalCents)}</strong>
              <ul className="lib-list">
                {totals.fleteCents > 0 && <li>Módulos: <span className="money">{money(totals.priceCents)}</span></li>}
                {totals.fleteCents > 0 && <li>Flete ({km} km), una sola vez: <span className="money">{money(totals.fleteCents)}</span></li>}
                <li>{Math.round(totals.m2 * 100) / 100} m² de tablero en {pcs} piezas</li>
                <li>{totals.board.sheets.length} {totals.board.sheets.length === 1 ? 'hoja' : 'hojas'} de tablero y {totals.mdf.sheets.length} de fondo, cortando todo junto</li>
                <li>Canto: {Math.ceil(totals.edge.d)} m delgado y {Math.ceil(totals.edge.g)} m grueso</li>
                {hardwareList(totals.built.hw, 0, true).filter((x) => !/tornillos/.test(x)).map((x) => <li key={x}>{x}</li>)}
                {Object.entries((totals.built.extras ?? []).reduce<Record<string, [number, string]>>((a, x) => ({ ...a, [x.name]: [(a[x.name]?.[0] ?? 0) + x.qty, x.unit] }), {})).map(([n, [qty, u]]) => <li key={n}>{Math.round(qty * 100) / 100} {u} de {n.toLowerCase()}</li>)}
              </ul>
              {(totals.board.tooBig.length > 0 || totals.mdf.tooBig.length > 0) && <p className="note-box warn" role="note">Hay piezas que no caben en la hoja. Revisa las medidas de los módulos.</p>}
              <details className="mini-fold">
                <summary>Despiece de todo: {pcs} piezas</summary>
                <div className="scroll">
                  <table className="cut-table">
                    <thead><tr><th>Cant.</th><th>Pieza</th><th>Medida (mm)</th><th>Canto</th></tr></thead>
                    <tbody>
                      {totals.built.pieces.map((p, i) => <tr key={i}><td>{p.q}</td><td>{p.n}{p.mdf ? ' · MDF delgado' : ''}</td><td>{p.l} × {p.a}</td><td>{edgeText(p.e)}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              </details>
              {totals.notes.length > 0 && <details className="mini-fold"><summary>Notas para el taller</summary><ul className="lib-list">{totals.notes.map((x) => <li key={x} className="muted">{x}</li>)}</ul></details>}
              <div className="lib-acts">
                <button type="button" className="btn primary" onClick={() => onQuote(mods.map((m) => m.state), totals.lines)}>Cotizar este proyecto</button>
                <ToCutsButton pieces={totals.built.pieces} title={`Proyecto de ${count} módulos`} />
                {sure
                  ? <button type="button" className="btn expense" onClick={() => { setMods([]); setSure(false); setView('lista') }}>Sí, vaciar el proyecto</button>
                  : <button type="button" className="btn ghost" onClick={() => setSure(true)}>Vaciar proyecto</button>}
              </div>
            </section>
          </>
        )}
      </>
    )
  }

  // ——— La biblioteca: colecciones y módulos ———
  return (
    <>
      <section className="card">
        <label className="lib-search">
          <span className="sr-only">Buscar módulo</span>
          <Search aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: alacena, cajonera, ropero…" enterKeyHint="search" />
        </label>
        {!q.trim() && (
          <>
            <div className="chips" role="tablist" aria-label="Colecciones">
              {COLLECTIONS.map((c) => <button key={c.key} type="button" role="tab" aria-selected={c.key === col} className={`chip ${c.key === col ? 'on' : ''}`} onClick={() => setCol(c.key)}>{c.name}</button>)}
            </div>
            {collection.hint && <small className="muted lib-note">{collection.hint}</small>}
          </>
        )}
        {km > 0 && <small className="muted lib-note">Precios por módulo, sin flete. El flete se suma una sola vez al cotizar.</small>}
      </section>
      {items.length === 0 && <p className="muted lib-empty">No encontré ese módulo. Prueba con otra palabra.</p>}
      <ul className="lib-grid">
        {items.map((it) => (
          <li key={it.id}>
            <button type="button" className="lib-card" onClick={() => open(it)}>
              <FrontDraw state={it.state} cfg={cfg} />
              <strong>{it.name}</strong>
              <small className="muted">{dimsText(it.state)}</small>
              <span className="lib-card-price">{prices.get(it.id) ? money(prices.get(it.id)!) : '—'}</span>
            </button>
          </li>
        ))}
      </ul>
      {mods.length > 0 && <button type="button" className="btn dark lib-bar" onClick={() => setView('proyecto')}>Ver proyecto: {count} {count === 1 ? 'módulo' : 'módulos'} · {money(totals?.totalCents ?? 0)}</button>}
    </>
  )
}
