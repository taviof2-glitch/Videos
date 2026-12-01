import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Copy, Plus, Scissors, X } from 'lucide-react'
import { edgeText } from '../data/bases'
import { cortecloudJson, fromBases, newMaterial, newPiece, newProject, orderText, parsePieces, pricesOf, projectCsv, quoteProject, removeProject, saveCutPrices, saveProject, type CutPiece, type CutPrices, type CutProject, type Edge } from '../data/cutProject'
import { listJobs } from '../data/jobs'
import { bestPrice, listMaterials } from '../data/materials'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import { useDocs } from '../ui/useDocs'
import type { Business } from '../data/types'
import { shopData } from '../data/workshop'
import { escHtml, openPrint } from '../ui/printHtml'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const NEXT: Record<Edge, Edge> = { '': 'D', D: 'G', G: '' }
const SIDES: ['c1' | 'c2' | 'l1' | 'l2', string][] = [['c1', 'L1'], ['c2', 'L2'], ['l1', 'A1'], ['l2', 'A2']]
const DRAFT = (b: Business) => `houselite-cortes-${b.id}`

/** Despiece libre: piezas con cantos, perforaciones y ranura; optimiza por material, cotiza el servicio y exporta para el proveedor. */
export default function CutPlanner({ business }: { business: Business }) {
  const { cfg } = quoterSettings(business)
  const [p, setP] = useState<CutProject>(() => { try { const d = JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as CutProject | null; return d?.materials?.length ? d : newProject(cfg) } catch { return newProject(cfg) } })
  const [prices, setPrices] = useState<CutPrices>(pricesOf(business, cfg))
  const [paste, setPaste] = useState('')
  const [msg, setMsg] = useState('')
  const [showPlan, setShowPlan] = useState(true)
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const shopMats = listMaterials(business).filter((m) => /hoja/i.test(m.unit))
  const quote = useMemo(() => quoteProject(p, prices, cfg.sierra, cfg.refile), [p, prices, cfg.sierra, cfg.refile])
  const money = (c: number) => formatMoney(c, business.currency)
  const saved = useDocs<CutProject>(business.id, 'cutProject')

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify(p)) } catch { /* sin espacio */ } }, [business, p])

  const setPiece = (id: string, patch: Partial<CutPiece>) => setP({ ...p, pieces: p.pieces.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const setMat = (id: string, patch: Partial<CutProject['materials'][number]>) => setP({ ...p, materials: p.materials.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const file = async (text: string, name: string, type: string) => {
    const f = new File([text], name, { type })
    if (canShareFiles()) await shareFile(f, name, p.name || 'Despiece').catch(() => downloadBlob(f, name))
    else await downloadBlob(f, name)
  }
  function fromJob(id: string) {
    const j = jobs?.find((x) => x.id === id)
    if (!j) return
    const pcs = shopData(j.quote, business).pieces
    if (!pcs.length) return setMsg('Esa obra no tiene despiece (se cotizó sin medidas).')
    const board = p.materials.find((m) => m.esp > 6) ?? newMaterial(cfg, j.quote?.color ? `Melamina ${j.quote.color}` : 'Melamina blanca')
    const back = p.materials.find((m) => m.esp <= 6) ?? { ...newMaterial(cfg, 'Fondo MDF'), esp: 3, price: cfg.fondo }
    const mats = [...p.materials.filter((m) => m.id !== board.id && m.id !== back.id), board, back]
    const keep = p.pieces.filter((x) => x.l > 0 && x.a > 0)
    setP({ ...p, name: p.name || j.title, materials: mats, pieces: [...keep, ...fromBases(pcs, board, back)] })
    setMsg(`Se agregaron ${pcs.reduce((s, x) => s + x.q, 0)} piezas de «${j.title}».`)
  }
  const labels = () => void openPrint(`Etiquetas · ${p.name || 'Despiece'}`, `<div class="grid">${p.pieces.filter((x) => x.l > 0 && x.a > 0).flatMap((x) => Array.from({ length: x.qty }, (_, i) => `<div class="lab" style="display:block"><b>${escHtml(x.name || 'Pieza')}${x.qty > 1 ? ` (${i + 1}/${x.qty})` : ''}</b><br>${Math.max(x.l, x.a)} × ${Math.min(x.l, x.a)} mm<br><small>${escHtml(p.materials.find((m) => m.id === x.materialId)?.name ?? '')} · ${escHtml(edgeText(`${x.c1 || '-'}${x.c2 || '-'}${x.l1 || '-'}${x.l2 || '-'}`))}${x.drills35 ? ` · ${x.drills35} cazoletas` : ''}${x.groove ? ' · ranura' : ''}</small><br><small>${escHtml(p.name)}</small></div>`)).join('')}</div>`)

  return (
    <>
      <h1><Scissors className="i-inline" aria-hidden /> Lista de cortes</h1>
      <p className="muted">Arma la lista de piezas con sus cantos, perforaciones y ranura; la app acomoda las hojas, te dice cuánto cuesta el corte y te da el archivo para subirlo a la plataforma de tu proveedor.</p>

      <section className="card form">
        <div className="two">
          <label>Proyecto<input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Ej. Closet recámara Ana" /></label>
          <label>Cliente<input value={p.customer} onChange={(e) => setP({ ...p, customer: e.target.value })} /></label>
        </div>
        {saved.length > 0 && <label>Abrir uno guardado<select value="" onChange={(e) => { const s = saved.find((x) => x.id === e.target.value); if (s) setP(structuredClone(s)) }}><option value="">Elige…</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name || 'Sin nombre'} · {s.pieces.length} piezas</option>)}</select></label>}
        {jobs && jobs.length > 0 && <label>Traer las piezas de una obra<select value="" onChange={(e) => fromJob(e.target.value)}><option value="">Elige una obra…</option>{jobs.filter((j) => j.job.stage !== 'liquidado').map((j) => <option key={j.id} value={j.id}>{j.title} · {j.folio}</option>)}</select></label>}
        <details>
          <summary>Pegar piezas de Excel</summary>
          <textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Largo, ancho, cantidad, nombre (una pieza por renglón)\n720\t560\t2\tLateral\n868\t560\t2\tBase y techo'} />
          <button type="button" className="btn ghost small" disabled={!paste.trim()} onClick={() => { const got = parsePieces(paste, p.materials[0].id); setP({ ...p, pieces: [...p.pieces.filter((x) => x.l > 0), ...got] }); setPaste(''); setMsg(`Se agregaron ${got.length} renglones.`) }}>Agregar</button>
        </details>
        <button type="button" className="link" onClick={() => { setP(newProject(cfg)); setMsg('Despiece nuevo.') }}>Empezar uno nuevo</button>
      </section>

      <section className="card form">
        <h2>Materiales</h2>
        {p.materials.map((m) => (
          <div key={m.id} className="cut-mat">
            <input aria-label="Material" value={m.name} onChange={(e) => setMat(m.id, { name: e.target.value })} />
            <div className="cut-mat-nums">
              <label><small>Grosor</small><input value={m.esp} onChange={(e) => setMat(m.id, { esp: num(e.target.value) })} inputMode="numeric" /></label>
              <label><small>Hoja largo</small><input value={m.l} onChange={(e) => setMat(m.id, { l: num(e.target.value) })} inputMode="numeric" /></label>
              <label><small>Hoja ancho</small><input value={m.a} onChange={(e) => setMat(m.id, { a: num(e.target.value) })} inputMode="numeric" /></label>
              <label><small>Precio hoja</small><input value={m.price} onChange={(e) => setMat(m.id, { price: num(e.target.value) })} inputMode="decimal" /></label>
            </div>
            <div className="row-between">
              <label className="check"><input type="checkbox" checked={m.veta} onChange={(e) => setMat(m.id, { veta: e.target.checked })} /><span>Con veta (no girar piezas)</span></label>
              {p.materials.length > 1 && <button type="button" className="link danger-link" onClick={() => setP({ ...p, materials: p.materials.filter((x) => x.id !== m.id), pieces: p.pieces.map((x) => (x.materialId === m.id ? { ...x, materialId: p.materials.find((y) => y.id !== m.id)!.id } : x)) })}>Quitar</button>}
            </div>
          </div>
        ))}
        <div className="chips wrap">
          <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, newMaterial(cfg, 'Otro color')] })}><Plus size={14} aria-hidden /> Material</button>
          <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, { ...newMaterial(cfg, 'Fondo MDF'), esp: 3, price: cfg.fondo }] })}><Plus size={14} aria-hidden /> Fondo 3 mm</button>
          {shopMats.map((sm) => <button key={sm.id} type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, { ...newMaterial(cfg, sm.name), esp: parseFloat(sm.name.match(/(\d+)\s*mm/)?.[1] ?? '') || cfg.esp, price: (bestPrice(sm)?.priceCents ?? 0) / 100 || cfg.hoja }] })}><Plus size={14} aria-hidden /> {sm.name}</button>)}
        </div>
      </section>

      <section className="card form">
        <h2>Piezas <small className="muted">· {quote.pieceCount} en total</small></h2>
        <small className="muted">Cantos: toca L1, L2 (lados largos) o A1, A2 (lados cortos) para poner canto delgado (D) o grueso (G).</small>
        {p.pieces.map((x) => (
          <div key={x.id} className="cut-piece">
            <div className="fav-row">
              <input aria-label="Nombre de la pieza" value={x.name} onChange={(e) => setPiece(x.id, { name: e.target.value })} placeholder="Nombre" />
              <button type="button" className="btn ghost small" aria-label="Otra igual" onClick={() => { const i = p.pieces.indexOf(x); setP({ ...p, pieces: [...p.pieces.slice(0, i + 1), { ...x, id: newPiece(x.materialId).id }, ...p.pieces.slice(i + 1)] }) }}><Copy size={15} aria-hidden /></button>
              <button type="button" className="btn ghost small" aria-label="Quitar pieza" onClick={() => setP({ ...p, pieces: p.pieces.filter((y) => y.id !== x.id) })}><X size={15} aria-hidden /></button>
            </div>
            <div className="cut-piece-nums">
              <label><small>Largo</small><input defaultValue={x.l || ''} onChange={(e) => setPiece(x.id, { l: num(e.target.value) })} inputMode="numeric" /></label>
              <label><small>Ancho</small><input defaultValue={x.a || ''} onChange={(e) => setPiece(x.id, { a: num(e.target.value) })} inputMode="numeric" /></label>
              <label><small>Cant.</small><input defaultValue={x.qty} onChange={(e) => setPiece(x.id, { qty: Math.max(0, Math.round(num(e.target.value))) })} inputMode="numeric" /></label>
              {p.materials.length > 1 && <label><small>Material</small><select value={x.materialId} onChange={(e) => setPiece(x.id, { materialId: e.target.value })}>{p.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
            </div>
            <div className="cut-edges">
              {SIDES.map(([k, l]) => <button key={k} type="button" className={`chip ${x[k] ? 'on' : ''}`} onClick={() => setPiece(x.id, { [k]: NEXT[x[k]] })}>{l}{x[k] ? `: ${x[k]}` : ''}</button>)}
              <label className="check"><input type="checkbox" checked={x.groove} onChange={(e) => setPiece(x.id, { groove: e.target.checked })} /><span>Ranura</span></label>
            </div>
            <div className="cut-piece-nums">
              <label><small>Cazoletas Ø35</small><input defaultValue={x.drills35 || ''} onChange={(e) => setPiece(x.id, { drills35: Math.max(0, Math.round(num(e.target.value))) })} inputMode="numeric" placeholder="0" /></label>
              <label><small>Perforaciones Ø5</small><input defaultValue={x.drills5 || ''} onChange={(e) => setPiece(x.id, { drills5: Math.max(0, Math.round(num(e.target.value))) })} inputMode="numeric" placeholder="0" /></label>
              <label><small>Nota</small><input value={x.note} onChange={(e) => setPiece(x.id, { note: e.target.value })} /></label>
            </div>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => setP({ ...p, pieces: [...p.pieces, newPiece(p.pieces[p.pieces.length - 1]?.materialId ?? p.materials[0].id)] })}><Plus size={16} aria-hidden /> Agregar pieza</button>
      </section>

      <section className="card form">
        <h2>Acomodo en hojas</h2>
        {quote.plans.length === 0 ? <p className="muted">Pon largo y ancho a las piezas para ver el acomodo.</p> : quote.plans.map((pl) => (
          <div key={pl.material.id}>
            <strong>{pl.material.name} {pl.material.esp} mm</strong> <small className="muted">· {pl.sheets} {pl.sheets === 1 ? 'hoja' : 'hojas'} · aprovecha {pl.usedPct} %</small>
            {pl.layout.tooBig.length > 0 && <p className="note-box bad">No caben en la hoja: {pl.layout.tooBig.map((i) => pl.pieces[i].n).join(', ')}.</p>}
            {showPlan && <div className="cut-sheets">{pl.layout.sheets.map((s, i) => (
              <svg key={i} viewBox={`0 0 ${pl.material.l} ${pl.material.a}`} className="sheet-map" role="img" aria-label={`Hoja ${i + 1}`}>
                <rect width={pl.material.l} height={pl.material.a} fill="#f1efe9" stroke="#8a8a80" strokeWidth="6" />
                {s.placed.map((q, k) => <g key={k}><rect x={q.x} y={q.y} width={q.w} height={q.h} fill="#fff" stroke="#555" strokeWidth="4" />{Math.min(q.w, q.h) > 140 && <text x={q.x + q.w / 2} y={q.y + q.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(70, Math.min(q.w, q.h) / 3)} fill="#333">{Math.round(q.rot ? q.h : q.w)}×{Math.round(q.rot ? q.w : q.h)}</text>}</g>)}
              </svg>
            ))}</div>}
          </div>
        ))}
        {quote.plans.length > 0 && <button type="button" className="link" onClick={() => setShowPlan(!showPlan)}>{showPlan ? 'Ocultar dibujos' : 'Ver dibujos'}</button>}
      </section>

      <section className="card form">
        <h2>Cuánto cuesta</h2>
        <ul className="moves">
          <li><span>Tableros ({quote.plans.reduce((s, x) => s + x.sheets, 0)} hojas)</span><span>{money(quote.boardsCents)}</span></li>
          {(quote.edgeD > 0 || quote.edgeG > 0) && <li><span>Cubrecanto ({quote.edgeD ? `${quote.edgeD} m delgado` : ''}{quote.edgeD && quote.edgeG ? ', ' : ''}{quote.edgeG ? `${quote.edgeG} m grueso` : ''}, +10 %)</span><span>{money(quote.edgeCents)}</span></li>}
          <li><span>Servicio de corte</span><span>{money(quote.corteCents)}</span></li>
          {quote.canteadoCents > 0 && <li><span>Servicio de canteado</span><span>{money(quote.canteadoCents)}</span></li>}
          {quote.perforCents > 0 && <li><span>Perforado ({quote.drills})</span><span>{money(quote.perforCents)}</span></li>}
          {quote.ranuraCents > 0 && <li><span>Ranurado ({quote.grooveM} m)</span><span>{money(quote.ranuraCents)}</span></li>}
        </ul>
        <p className="present-total"><span>Total</span><strong>{money(quote.totalCents)}</strong></p>
        <details>
          <summary>Precios de tu proveedor</summary>
          <div className="two">
            {([['corteHoja', 'Corte, por hoja'], ['canteadoD', 'Canteado delgado, por m'], ['canteadoG', 'Canteado grueso, por m'], ['perforacion', 'Perforación, c/u'], ['ranuraM', 'Ranura, por m'], ['cantoD', 'Canto delgado, por m'], ['cantoG', 'Canto grueso, por m']] as [keyof CutPrices, string][]).map(([k, l]) => <label key={k}>{l} ($)<input value={prices[k]} onChange={(e) => setPrices({ ...prices, [k]: num(e.target.value) })} inputMode="decimal" /></label>)}
          </div>
          <button type="button" className="btn ghost small" onClick={() => void saveCutPrices(business.id, prices).then(() => setMsg('Precios guardados.'))}>Guardar precios</button>
        </details>
      </section>

      <section className="card form">
        <h2>Mandar al proveedor</h2>
        <div className="quick">
          <button type="button" className="btn primary" disabled={!quote.pieceCount} onClick={() => void file(cortecloudJson(p), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}.json`, 'application/json')}>Archivo para Cortecloud</button>
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={() => void file(projectCsv(p), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}.csv`, 'text/csv')}>Lista en Excel (CSV)</button>
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={labels}>Imprimir etiquetas</button>
          <a className="btn sale" href={whatsappLink(orderText(p, quote, business.name))} target="_blank" rel="noopener noreferrer">Pedir por WhatsApp</a>
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => void saveProject(business.id, p).then(() => setMsg('Despiece guardado.'))}>Guardar despiece</button>
          {saved.some((x) => x.id === p.id) && <button type="button" className="btn ghost" onClick={() => void removeProject(business.id, p.id).then(() => setMsg('Despiece borrado de los guardados.'))}>Borrar de guardados</button>}
        </div>
        <small className="muted">El archivo .json es el formato de importación de Cortecloud (la plataforma que usan Tabylam y otros proveedores): súbelo en «Importar» de tu proveedor. Revisa en su pantalla que los cantos y las perforaciones hayan quedado bien la primera vez.</small>
        {msg && <p className="success" role="status">{msg}</p>}
      </section>
    </>
  )
}
