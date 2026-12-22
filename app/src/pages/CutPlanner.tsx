import { useLiveQuery } from 'dexie-react-hooks'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Copy, Plus, Undo2, X } from 'lucide-react'
import { calcBase, defaultOpts, defaultValues, edgeText, TEMPLATES, writeSct, type BPiece } from '../data/bases'
import { cutList, DEFAULT_SPECS, KIND_LABEL, type FurnitureKind } from '../data/cutlist'
import { fromCutPieces } from '../data/labels'
import { listQuotes } from '../data/quotes'
import { takeCutInbox } from '../ui/ToCuts'
import { readSct } from '../data/priceLearning'
import { cutSize, fmtLen, planDxf, planLightburn, toMm, UNIT_LABEL, type StockSheet, type Unit } from '../data/cutProject'
import { droppedNote } from '../data/docs'
import { listOffcuts, saveOffcuts } from '../data/offcuts'
import { cortecloudJson, fromBases, MAX_QTY, newMaterial, newPiece, newProject, orderText, parsePieces, pricesOf, projectCsv, quoteProject, removeProject, saveCutPrices, saveProject, type CutPiece, type CutPrices, type CutProject, type Edge } from '../data/cutProject'
import { listJobs } from '../data/jobs'
import { bestPrice, listMaterials } from '../data/materials'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import NumField from '../ui/NumField'
import { useToast } from '../ui/Toast'
import { useDocs } from '../ui/useDocs'
import type { Business } from '../data/types'
import { shopData } from '../data/workshop'
import { escHtml, openPrint } from '../ui/printHtml'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import { sheetSvg } from '../ui/sheetSvg'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const NEXT: Record<Edge, Edge> = { '': 'D', D: 'G', G: '' }
const SIDES: ['c1' | 'c2' | 'l1' | 'l2', string][] = [['c1', 'L1'], ['c2', 'L2'], ['l1', 'A1'], ['l2', 'A2']]
const DRAFT = (b: Business) => `houselite-cortes-${b.id}`
type Dir = 'auto' | 'largo' | 'ancho'

/** Despiece libre: piezas con cantos, perforaciones y ranura; optimiza por material, cotiza el servicio y exporta para el proveedor. */
export default function CutPlanner({ business }: { business: Business }) {
  const { cfg } = quoterSettings(business)
  const [p, setPRaw] = useState<CutProject>(() => { try { const d = JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as CutProject | null; return d?.materials?.length ? d : newProject(cfg) } catch { return newProject(cfg) } })
  // Deshacer: guarda cómo estaba antes de cada cambio (los que llegan seguidos, como teclear, cuentan como uno).
  const [past, setPast] = useState<CutProject[]>([])
  const [lastAt, setLastAt] = useState(0)
  const setP = (next: CutProject) => { const now = Date.now(); if (now - lastAt > 1200) setPast((h) => [...h.slice(-29), p]); setLastAt(now); setPRaw(next) }
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setPast(past.slice(0, -1)); setLastAt(0); setPRaw(prev); setOpen(''); say('Listo, se deshizo el último cambio.') }
  // La pieza abierta para editar (las demás se ven en un renglón) y la captura rápida.
  const [open, setOpen] = useState('')
  const [quick, setQuick] = useState({ l: '', a: '', q: '1', n: '' })
  const [showCuts, setShowCuts] = useState(false)
  const [prices, setPrices] = useState<CutPrices>(pricesOf(business, cfg))
  const [paste, setPaste] = useState('')
  const { toast, say } = useToast()
  const [quickErr, setQuickErr] = useState('')
  const [showPlan, setShowPlan] = useState(true)
  const [sel, setSel] = useState('')
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const quotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const shopMats = listMaterials(business).filter((m) => /hoja/i.test(m.unit))
  // El acomodo solo se vuelve a calcular cuando cambia algo que lo mueve (medidas, cantidades, materiales, opciones de
  // corte): escribir el nombre del proyecto, del cliente, de una pieza o una nota no lo toca.
  const cutKey = JSON.stringify([p.pieces.map((x) => [x.id, x.materialId, x.l, x.a, x.qty, x.c1, x.c2, x.l1, x.l2, x.drills35, x.drills5, x.groove, x.fijo, x.giro]), p.materials, p.sierra, p.refile, p.dir, p.goal, p.descCanto, p.cantoDmm, p.cantoGmm])
  const [cut, setCut] = useState({ key: cutKey, p })
  if (cut.key !== cutKey) setCut({ key: cutKey, p })
  const cutP = cut.key === cutKey ? cut.p : p
  const laid = useMemo(() => quoteProject(cutP, prices, cfg.sierra, cfg.refile), [cutP, prices, cfg.sierra, cfg.refile])
  // Los nombres se toman de lo que hay ahora en pantalla.
  const quote = useMemo(() => { const name = new Map(p.pieces.map((x) => [x.id, x.name || 'Pieza'])); return { ...laid, plans: laid.plans.map((pl) => ({ ...pl, pieces: pl.pieces.map((bp, i) => ({ ...bp, n: name.get(pl.ids[i]) ?? bp.n })) })) } }, [laid, p.pieces])
  // Los tres modos de corte, para ver de un vistazo cuál gasta menos hojas y cortes. Los dos que no están elegidos se
  // calculan después, sin detener lo que se está tecleando.
  const lateP = useDeferredValue(cutP)
  const figures = (q: typeof laid) => ({ sheets: q.plans.reduce((a, x) => a + x.sheets, 0), cuts: q.cutCount, m: q.cutM })
  const others = useMemo(() => Object.fromEntries((['auto', 'largo', 'ancho'] as const).filter((k) => k !== (lateP.dir ?? 'auto')).map((k) => [k, figures(quoteProject({ ...lateP, dir: k }, prices, cfg.sierra, cfg.refile))])) as Partial<Record<Dir, ReturnType<typeof figures>>>, [lateP, prices, cfg.sierra, cfg.refile])
  const modesReady = lateP === cutP
  const modes: Partial<Record<Dir, ReturnType<typeof figures>>> = { ...(modesReady ? others : {}), [p.dir ?? 'auto']: figures(laid) }
  const bestMode = modesReady ? (['auto', 'largo', 'ancho'] as const).reduce((a, k) => { const x = modes[k], y = modes[a]; return x && y && (x.sheets < y.sheets || (x.sheets === y.sheets && x.m < y.m)) ? k : a }, 'auto' as Dir) : undefined
  const numOf = (id: string) => p.pieces.findIndex((x) => x.id === id) + 1
  const sierra = p.sierra ?? cfg.sierra, refile = p.refile ?? cfg.refile
  const selPiece = p.pieces.find((x) => x.id === sel)
  // Las medidas se guardan en mm; aquí se leen y se teclean en la unidad elegida.
  const u: Unit = p.unit ?? 'mm'
  const f = (mm: number) => fmtLen(mm, u)
  const inU = (s: string) => toMm(num(s), u)
  /** Una medida en la unidad elegida: se guarda en mm al salir del campo y se pone al día sola si cambia de fuera (deshacer, abrir un guardado, cambiar de unidad). */
  const len = (mm: number, set: (mm: number) => void, o: { min?: number; max?: number; empty?: boolean } = {}) => (
    <NumField decimals value={mm > 0 ? Number(f(mm)) : undefined} min={Number(f(o.min ?? 1))} max={Number(f(o.max ?? 6000))} unit={UNIT_LABEL[u]} onCommit={(n) => set(toMm(n, u))} {...(o.empty && { onClear: () => set(0) })} />
  )
  /** Una cuenta (retazos, perforaciones): vacío es cero. */
  const count = (n: number, set: (n: number) => void, max: number) => <NumField value={n || undefined} min={0} max={max} placeholder="0" onCommit={set} onClear={() => set(0)} />
  const totalSheets = quote.plans.reduce((a, x) => a + x.sheets, 0), totalStock = quote.plans.reduce((a, x) => a + x.stockUsed, 0)
  const yard = listOffcuts(business)
  const setStock = (id: string, stock: StockSheet[]) => setP({ ...p, materials: p.materials.map((x) => (x.id === id ? { ...x, stock } : x)) })
  const addQuick = () => {
    const l = inU(quick.l), a = inU(quick.a)
    if (!(l > 0 && a > 0)) return setQuickErr('Pon largo y ancho para agregar la pieza.')
    const last = p.pieces[p.pieces.length - 1]
    const want = Math.max(1, Math.round(num(quick.q)) || 1)
    setP({ ...p, pieces: [...p.pieces.filter((x) => x.l > 0 || x.a > 0 || x.name), newPiece(last?.materialId ?? p.materials[0].id, { l, a, qty: Math.min(MAX_QTY, want), name: quick.n.trim() })] })
    setQuick({ l: '', a: '', q: '1', n: '' }); setQuickErr('')
    if (want > MAX_QTY) say(`Se pusieron ${MAX_QTY}: es lo más que cabe en un renglón.`)
    document.getElementById('cut-quick-l')?.focus()
  }
  const [kept, setKept] = useState('')
  const keepOffcuts = async () => {
    const drafts = quote.plans.flatMap((pl) => pl.offcuts.map((o) => ({ l: o.w, a: o.h, esp: pl.material.esp, color: pl.material.name, kind: (pl.material.esp <= 6 ? 'fondo' : 'tablero') as 'fondo' | 'tablero', from: p.name || 'Lista de cortes' })))
    const got = await saveOffcuts(business.id, drafts)
    say(`Se guardaron ${got.length} retazos en tu retacera.`)
    setKept(offKey)
  }
  const offKey = quote.plans.map((pl) => pl.offcuts.map((o) => `${o.w}x${o.h}`).join(',')).join('|')
  // Cómo va cada pieza: lo que se eligió, o según la veta del material.
  const giroOf = (x: CutPiece) => x.giro ?? (x.fijo || p.materials.find((m) => m.id === x.materialId)?.veta ? 'largo' : 'libre')
  const edgeSum = (x: CutPiece) => [x.c1, x.c2, x.l1, x.l2].filter(Boolean).length
  const readCsv = async (file?: File) => { if (!file) return; const got = parsePieces(await file.text(), p.materials[0].id); setP({ ...p, pieces: [...p.pieces.filter((x) => x.l > 0), ...got] }); say(got.length ? `Se agregaron ${got.length} renglones del archivo.` : 'No encontré piezas en ese archivo (largo, ancho, cantidad, nombre).') }
  const tapSheet = (pl: (typeof quote.plans)[number], e: React.MouseEvent) => {
    const i = (e.target as Element).closest('[data-i]')?.getAttribute('data-i')
    if (i == null) return setSel('')
    const id = pl.ids[Number(i)]
    setSel(sel === id ? '' : id)
  }
  const printPlan = () => {
    const edge = (x: CutPiece) => edgeText(`${x.c1 || '-'}${x.c2 || '-'}${x.l1 || '-'}${x.l2 || '-'}`)
    const rows = p.pieces.filter((x) => x.l > 0 && x.a > 0 && x.qty > 0).map((x) => `<tr><td><b>${numOf(x.id)}</b></td><td>${escHtml(x.name || 'Pieza')}</td><td>${f(Math.max(x.l, x.a))} × ${f(Math.min(x.l, x.a))}${p.descCanto ? `<br><small>corte ${f(cutSize(p, x).l)} × ${f(cutSize(p, x).a)}</small>` : ''}</td><td>${x.qty}</td><td>${escHtml(p.materials.find((m) => m.id === x.materialId)?.name ?? '')}</td><td>${escHtml(edge(x))}${x.groove ? ' · ranura' : ''}${x.drills35 ? ` · ${x.drills35} cazoletas` : ''}${x.note ? ` · ${escHtml(x.note)}` : ''}</td><td class="chk"></td></tr>`).join('')
    const maps = quote.plans.map((pl) => pl.layout.sheets.map((s, i) => `<div class="hoja"><p><b>${escHtml(pl.material.name)} ${pl.material.esp} mm</b> · ${s.size ? 'retazo' : 'hoja'} ${i + 1} de ${pl.layout.sheets.length} · ${f(s.size?.l ?? pl.material.l)} × ${f(s.size?.a ?? pl.material.a)} ${UNIT_LABEL[u]} · aprovecha ${s.usedPct} %</p>${sheetSvg(pl, i, pl.ids.map(numOf), -1, f, showCuts)}</div>`).join('')).join('')
    void openPrint(`Plan de corte · ${p.name || 'Despiece'}`, `<style>table{border-collapse:collapse;width:100%;margin:0 0 6mm}td,th{border:1px solid #999;padding:1.5mm 2mm;text-align:left;font-size:11px}.chk{width:8mm}.hoja{break-inside:avoid;margin:0 0 6mm}.hoja p{margin:0 0 1mm}.hoja svg{width:100%;height:auto}</style><p>${p.customer ? `Cliente: ${escHtml(p.customer)} · ` : ''}${quote.pieceCount} piezas · ${totalSheets} ${totalSheets === 1 ? 'hoja' : 'hojas'}${totalStock ? ` y ${totalStock} ${totalStock === 1 ? 'retazo' : 'retazos'}` : ''}${quote.tooBigCount ? ` · ${quote.tooBigCount} ${quote.tooBigCount === 1 ? 'pieza no cabe' : 'piezas no caben'} en la hoja` : ''} · medidas en ${UNIT_LABEL[u]}${p.descCanto ? ' · canto descontado' : ''} · disco ${sierra} mm · refilado ${refile} mm · ${quote.cutM} m de corte</p><p><span style="color:#1f8a4c">▬</span> canto delgado · <span style="color:#d2691e">▬</span> canto grueso · rayado = retazo</p><table><tr><th>#</th><th>Pieza</th><th>Medida (${UNIT_LABEL[u]})</th><th>Cant.</th><th>Material</th><th>Cantos y notas</th><th>✓</th></tr>${rows}</table>${maps}`)
  }
  const money = (c: number) => formatMoney(c, business.currency)
  const saved = useDocs<CutProject>(business.id, 'cutProject')

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify(p)) } catch { /* sin espacio */ } }, [business, p])

  // Un mueble mandado desde Bases, el Cotizador o el Taller: abre un despiece nuevo con sus piezas (lo anterior queda en «Deshacer»).
  useEffect(() => { const inbox = takeCutInbox(); if (inbox) addPieces(inbox.pieces, inbox.title, inbox.color, true) }, [])

  const setPiece = (id: string, patch: Partial<CutPiece>) => setP({ ...p, pieces: p.pieces.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const setMat = (id: string, patch: Partial<CutProject['materials'][number]>) => setP({ ...p, materials: p.materials.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const file = async (text: string, name: string, type: string) => {
    const f = new File([text], name, { type })
    if (canShareFiles()) await shareFile(f, name, p.name || 'Despiece').catch(() => downloadBlob(f, name))
    else await downloadBlob(f, name)
  }
  // Productos con medida estándar: los del Cotizador por medidas y todos los muebles de Bases, ya con sus cantos.
  const products = useMemo(() => {
    const groups: Record<string, { k: string; n: string }[]> = { 'Cotizador (por medidas)': (Object.keys(DEFAULT_SPECS) as FurnitureKind[]).map((k) => ({ k: `med:${k}`, n: KIND_LABEL[k] })) }
    for (const t of TEMPLATES) if (t.key !== 'cocina' && t.key !== 'disenador') (groups[t.group] ??= []).push({ k: `base:${t.key}`, n: t.name })
    return Object.entries(groups)
  }, [])
  // Cotizaciones del Cotizador que todavía no son obra.
  const openQuotes = (quotes ?? []).filter((q) => q.quoter && !jobs?.some((j) => j.id === q.id)).slice(0, 40)
  function fromProduct(k: string) {
    const [kind, key] = k.split(':')
    if (kind === 'med') return addPieces(fromCutPieces(cutList(DEFAULT_SPECS[key as FurnitureKind])), KIND_LABEL[key as FurnitureKind])
    const t = TEMPLATES.find((x) => x.key === key)
    if (t) addPieces(calcBase({ key: t.key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, cfg).built.pieces, t.name)
  }
  function fromJob(id: string) {
    const j = jobs?.find((x) => x.id === id), q = j?.quote ?? quotes?.find((x) => x.id === id)
    if (!q) return
    addPieces(shopData(q, business).pieces, j?.title ?? q.title ?? `Cotización ${q.number}`, q.color)
  }
  const cur = p
  function addPieces(pcs: BPiece[], title: string, color?: string, fresh = false) {
    const p = fresh ? { ...newProject(cfg), name: title } : cur
    if (!pcs.length) return say('Eso no tiene despiece de tablero (se cotizó sin medidas o es de madera sólida).')
    const j = { title, quote: { color } }
    const board = p.materials.find((m) => m.esp > 6) ?? newMaterial(cfg, j.quote?.color ? `Melamina ${j.quote.color}` : 'Melamina blanca')
    const back = p.materials.find((m) => m.esp <= 6) ?? { ...newMaterial(cfg, 'Fondo MDF'), esp: 3, price: cfg.fondo }
    const mats = [...p.materials.filter((m) => m.id !== board.id && m.id !== back.id), board, back]
    const keep = p.pieces.filter((x) => x.l > 0 && x.a > 0)
    setP({ ...p, name: p.name || j.title, materials: mats, pieces: [...keep, ...fromBases(pcs, board, back)] })
    say(fresh ? `Aquí está el despiece de «${title}»: ${pcs.reduce((s, x) => s + x.q, 0)} piezas con sus medidas y cantos.${cur.pieces.some((x) => x.l > 0 && x.a > 0) ? ' Lo que tenías antes vuelve con «Deshacer».' : ''}` : `Se agregaron ${pcs.reduce((s, x) => s + x.q, 0)} piezas de «${j.title}», ya con sus cantos. Revisa las medidas.`)
  }
  const labels = () => void openPrint(`Etiquetas · ${p.name || 'Despiece'}`, `<div class="grid">${p.pieces.filter((x) => x.l > 0 && x.a > 0).flatMap((x) => Array.from({ length: x.qty }, (_, i) => `<div class="lab" style="display:block"><b>${escHtml(x.name || 'Pieza')}${x.qty > 1 ? ` (${i + 1}/${x.qty})` : ''}</b><br>${f(Math.max(x.l, x.a))} × ${f(Math.min(x.l, x.a))} ${UNIT_LABEL[u]}${p.descCanto ? ` (corte ${f(cutSize(p, x).l)} × ${f(cutSize(p, x).a)})` : ''}<br><small>${escHtml(p.materials.find((m) => m.id === x.materialId)?.name ?? '')} · ${escHtml(edgeText(`${x.c1 || '-'}${x.c2 || '-'}${x.l1 || '-'}${x.l2 || '-'}`))}${x.drills35 ? ` · ${x.drills35} cazoletas` : ''}${x.groove ? ' · ranura' : ''}</small><br><small>${escHtml(p.name)}</small></div>`)).join('')}</div>`)

  return (
    <>
      <h1>Lista de cortes</h1>
      <p className="muted">Arma la lista de piezas con sus cantos, perforaciones y ranura; la app acomoda las hojas, te dice cuánto cuesta el corte y te da el archivo para subirlo a la plataforma de tu proveedor.</p>

      <section className="card form">
        <h2 className="step-h"><b>1</b>Trae las piezas</h2>
        <div className="two">
          <label>Proyecto<input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Ej. Closet recámara Ana" /></label>
          <label>Cliente<input value={p.customer} onChange={(e) => setP({ ...p, customer: e.target.value })} /></label>
        </div>
        <div className="chips wrap" role="group" aria-label="Unidad de las medidas">{(['mm', 'cm', 'in'] as Unit[]).map((k) => <button key={k} type="button" className={`chip ${u === k ? 'on' : ''}`} aria-pressed={u === k} onClick={() => setP({ ...p, unit: k })}>{k === 'mm' ? 'Milímetros' : k === 'cm' ? 'Centímetros' : 'Pulgadas'}</button>)}</div>
        {saved.length > 0 && <label>Abrir uno guardado<select value="" onChange={(e) => { const s = saved.find((x) => x.id === e.target.value); if (s) setP(structuredClone(s)) }}><option value="">Elige…</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name || 'Sin nombre'} · {s.pieces.length} piezas</option>)}</select></label>}
        {((jobs?.length ?? 0) > 0 || openQuotes.length > 0) && <label>Traer las piezas de una obra o cotización<select value="" onChange={(e) => fromJob(e.target.value)}><option value="">Elige…</option>
          {jobs && jobs.some((j) => j.job.stage !== 'liquidado') && <optgroup label="Obras">{jobs.filter((j) => j.job.stage !== 'liquidado').map((j) => <option key={j.id} value={j.id}>{j.title} · {j.folio}</option>)}</optgroup>}
          {openQuotes.length > 0 && <optgroup label="Cotizaciones">{openQuotes.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title || 'Sin título'}</option>)}</optgroup>}
        </select></label>}
        <label>Traer un producto con su despiece y cantos<select value="" onChange={(e) => fromProduct(e.target.value)}><option value="">Elige un mueble (medida estándar)…</option>{products.map(([g, list]) => <optgroup key={g} label={g}>{list.map((x) => <option key={x.k} value={x.k}>{x.n}</option>)}</optgroup>)}</select></label>
        <label className="btn ghost" style={{ cursor: 'pointer' }}>Abrir archivo de SketchCut (.sct)<input type="file" accept=".sct,text/plain,*/*" hidden onChange={(e) => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void fl.text().then((t) => { const r = readSct(t); if (r) addPieces(r.pieces, fl.name.replace(/\.sct$/i, ''), undefined, true); else say('Ese archivo no es un proyecto de SketchCut (.sct).') }) }} /></label>
        <details>
          <summary>Pegar piezas de Excel</summary>
          <textarea rows={4} aria-label="Pegar lista de piezas" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Largo, ancho, cantidad, nombre (una pieza por renglón)\n720\t560\t2\tLateral\n868\t560\t2\tBase y techo'} />
          <small className="muted">Las medidas pegadas o del archivo van en milímetros.</small>
          <label className="btn ghost small" style={{ cursor: 'pointer' }}>Abrir archivo CSV<input type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={(e) => { void readCsv(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button type="button" className="btn ghost small" disabled={!paste.trim()} onClick={() => { const got = parsePieces(paste, p.materials[0].id); setP({ ...p, pieces: [...p.pieces.filter((x) => x.l > 0), ...got] }); setPaste(''); say(`Se agregaron ${got.length} renglones.`) }}>Agregar</button>
        </details>
        <button type="button" className="link" onClick={() => { setP(newProject(cfg)); say('Despiece nuevo.') }}>Empezar uno nuevo</button>
      </section>

      <section className="card form">
        <h2 className="step-h"><b>2</b>Materiales</h2>
        {p.materials.map((m) => (
          <div key={m.id} className="cut-mat">
            <input aria-label="Material" value={m.name} onChange={(e) => setMat(m.id, { name: e.target.value })} />
            <div className="cut-mat-nums">
              <label><small>Grosor</small><NumField value={m.esp} decimals min={3} max={40} unit="mm" onCommit={(n) => setMat(m.id, { esp: n })} /></label>
              <label><small>Hoja largo</small>{len(m.l, (l) => setMat(m.id, { l }), { min: 100 })}</label>
              <label><small>Hoja ancho</small>{len(m.a, (a) => setMat(m.id, { a }), { min: 100 })}</label>
              <label><small>Precio hoja</small><NumField value={m.price} decimals min={0} max={100000} onCommit={(n) => setMat(m.id, { price: n })} /></label>
            </div>
            <div className="row-between">
              <label className="check"><input type="checkbox" checked={m.veta} onChange={(e) => setMat(m.id, { veta: e.target.checked })} /><span>Con veta (no girar, salvo las piezas que tú cambies)</span></label>
              {p.materials.length > 1 && <button type="button" className="link danger-link" onClick={() => setP({ ...p, materials: p.materials.filter((x) => x.id !== m.id), pieces: p.pieces.map((x) => (x.materialId === m.id ? { ...x, materialId: p.materials.find((y) => y.id !== m.id)!.id } : x)) })}>Quitar</button>}
            </div>
            <details className="mini-fold"><summary>Retazos u hojas que ya tienes{m.stock?.length ? ` (${m.stock.reduce((a, s) => a + s.q, 0)})` : ''}</summary>
              <small className="muted">Se llenan primero y no se cobran. Medidas en {UNIT_LABEL[u]}.</small>
              {(m.stock ?? []).map((s, i) => (
                <div key={i} className="cut-stock">
                  <label><small>Largo</small>{len(s.l, (l) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, l } : y))), { empty: true })}</label>
                  <label><small>Ancho</small>{len(s.a, (a) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, a } : y))), { empty: true })}</label>
                  <label><small>Cuántos</small>{count(s.q, (q) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, q } : y))), 99)}</label>
                  <button type="button" className="btn ghost small" aria-label="Quitar retazo" onClick={() => setStock(m.id, m.stock!.filter((_, j) => j !== i))}><X size={15} aria-hidden /></button>
                </div>
              ))}
              <div className="chips wrap">
                <button type="button" className="chip" onClick={() => setStock(m.id, [...(m.stock ?? []), { l: 0, a: 0, q: 1 }])}><Plus size={14} aria-hidden /> Retazo</button>
                {yard.some((o) => o.esp === m.esp) && <button type="button" className="chip" onClick={() => { const mine = yard.filter((o) => o.esp === m.esp); setStock(m.id, [...(m.stock ?? []), ...mine.map((o) => ({ l: Math.max(o.l, o.a), a: Math.min(o.l, o.a), q: 1 }))]); say(`Se trajeron ${mine.length} retazos de ${m.esp} mm de tu retacera. Quita los que no sean de este color.`) }}>Traer de mi retacera ({yard.filter((o) => o.esp === m.esp).length})</button>}
              </div>
            </details>
          </div>
        ))}
        <div className="chips wrap">
          <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, newMaterial(cfg, 'Otro color')] })}><Plus size={14} aria-hidden /> Material</button>
          <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, { ...newMaterial(cfg, 'Fondo MDF'), esp: 3, price: cfg.fondo }] })}><Plus size={14} aria-hidden /> Fondo 3 mm</button>
          {shopMats.map((sm) => <button key={sm.id} type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, { ...newMaterial(cfg, sm.name), esp: parseFloat(sm.name.match(/(\d+)\s*mm/)?.[1] ?? '') || cfg.esp, price: (bestPrice(sm)?.priceCents ?? 0) / 100 || cfg.hoja }] })}><Plus size={14} aria-hidden /> {sm.name}</button>)}
        </div>
      </section>

      <section className="card form">
        <h2 className="step-h"><b>3</b>Piezas <small className="muted">· {quote.pieceCount} en total</small></h2>
        <small className="muted">Cantos: toca L1, L2 (lados largos) o A1, A2 (lados cortos) para poner canto delgado (D) o grueso (G).</small>
        {p.pieces.map((x) => (
          <div key={x.id} id={`pz-${x.id}`} className={`cut-piece ${sel === x.id ? 'sel' : ''}`} onFocus={() => { if (open !== x.id && !(x.l > 0 && x.a > 0)) setOpen(x.id) }}>
            <div className="fav-row">
              <button type="button" className="cut-num" aria-label={`Ver la pieza ${numOf(x.id)} en la hoja`} onClick={() => setSel(sel === x.id ? '' : x.id)}>{numOf(x.id)}</button>
              {open === x.id || !(x.l > 0 && x.a > 0)
                ? <input aria-label="Nombre de la pieza" value={x.name} onChange={(e) => setPiece(x.id, { name: e.target.value })} placeholder="Nombre" />
                : <button type="button" className="cut-row" aria-expanded={false} onClick={() => setOpen(x.id)}><strong>{x.name || 'Pieza'}</strong><span>{f(x.l)} × {f(x.a)} · {x.qty} {x.qty === 1 ? 'pza' : 'pzas'}{edgeSum(x) ? ` · ${edgeSum(x)} ${edgeSum(x) === 1 ? 'canto' : 'cantos'}` : ''}{x.groove ? ' · ranura' : ''}{x.giro === 'cruz' ? ' · girada' : x.giro === 'largo' || x.fijo ? ' · sin girar' : x.giro === 'libre' && p.materials.find((m) => m.id === x.materialId)?.veta ? ' · como caiga' : ''}</span><ChevronDown size={16} aria-hidden /></button>}
              <button type="button" className="btn ghost small" aria-label="Otra igual" onClick={() => { const i = p.pieces.indexOf(x); setP({ ...p, pieces: [...p.pieces.slice(0, i + 1), { ...x, id: newPiece(x.materialId).id }, ...p.pieces.slice(i + 1)] }) }}><Copy size={15} aria-hidden /></button>
              <button type="button" className="btn ghost small" aria-label="Quitar pieza" onClick={() => setP({ ...p, pieces: p.pieces.filter((y) => y.id !== x.id) })}><X size={15} aria-hidden /></button>
            </div>
            {(open === x.id || !(x.l > 0 && x.a > 0)) && <>
            <div className="cut-piece-nums">
              <label><small>Largo ({UNIT_LABEL[u]})</small>{len(x.l, (l) => setPiece(x.id, { l }), { empty: true })}</label>
              <label><small>Ancho ({UNIT_LABEL[u]})</small>{len(x.a, (a) => setPiece(x.id, { a }), { empty: true })}</label>
              <label><small>Cant.</small><NumField value={x.qty} min={1} max={MAX_QTY} onCommit={(n) => setPiece(x.id, { qty: n })} /></label>
              {p.materials.length > 1 && <label><small>Material</small><select value={x.materialId} onChange={(e) => setPiece(x.id, { materialId: e.target.value })}>{p.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
            </div>
            <div className="cut-edges">
              {SIDES.map(([k, l]) => <button key={k} type="button" className={`chip ${x[k] ? 'on' : ''}`} aria-pressed={!!x[k]} aria-label={`Canto ${l}: ${x[k] === 'D' ? 'delgado' : x[k] === 'G' ? 'grueso' : 'sin canto'}`} onClick={() => setPiece(x.id, { [k]: NEXT[x[k]] })}>{l}{x[k] ? `: ${x[k]}` : ''}</button>)}
              <label className="check"><input type="checkbox" checked={x.groove} onChange={(e) => setPiece(x.id, { groove: e.target.checked })} /><span>Ranura</span></label>
            </div>
            <div className="cut-edges" role="group" aria-label="Cómo va en la hoja">
              <small className="muted">En la hoja:</small>
              {([['libre', 'Como caiga'], ['largo', 'Sin girar'], ['cruz', 'Girada']] as const).map(([k, n]) => <button key={k} type="button" className={`chip ${giroOf(x) === k ? 'on' : ''}`} aria-pressed={giroOf(x) === k} onClick={() => setPiece(x.id, { giro: k, fijo: undefined })}>{n}</button>)}
            </div>
            <div className="cut-piece-nums">
              <label><small>Cazoletas Ø35</small>{count(x.drills35, (n) => setPiece(x.id, { drills35: n }), 99)}</label>
              <label><small>Perforaciones Ø5</small>{count(x.drills5, (n) => setPiece(x.id, { drills5: n }), 999)}</label>
              <label><small>Nota</small><input value={x.note} onChange={(e) => setPiece(x.id, { note: e.target.value })} /></label>
            </div>
            {x.l > 0 && x.a > 0 && <button type="button" className="link" onClick={() => setOpen('')}>Listo, cerrar</button>}
            </>}
          </div>
        ))}
        <div className="cut-quick">
          <strong>Agregar rápido</strong>
          <div className="cut-quick-row">
            <label><small>Largo</small><input id="cut-quick-l" value={quick.l} onChange={(e) => setQuick({ ...quick, l: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addQuick()} inputMode="decimal" enterKeyHint="next" /></label>
            <label><small>Ancho</small><input value={quick.a} onChange={(e) => setQuick({ ...quick, a: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addQuick()} inputMode="decimal" /></label>
            <label><small>Cant.</small><input value={quick.q} onChange={(e) => setQuick({ ...quick, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addQuick()} inputMode="numeric" /></label>
          </div>
          <div className="fav-row">
            <input aria-label="Nombre de la pieza nueva" value={quick.n} onChange={(e) => setQuick({ ...quick, n: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addQuick()} placeholder="Nombre (opcional)" enterKeyHint="done" />
            <button type="button" className="btn primary small" onClick={addQuick}><Plus size={16} aria-hidden /> Agregar</button>
          </div>
          {quickErr && <p className="error" role="alert">{quickErr}</p>}
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => { const n = newPiece(p.pieces[p.pieces.length - 1]?.materialId ?? p.materials[0].id); setP({ ...p, pieces: [...p.pieces, n] }); setOpen(n.id) }}><Plus size={16} aria-hidden /> Pieza con todo</button>
          <button type="button" className="btn ghost" disabled={!past.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
        </div>
      </section>

      <section className="card form">
        <h2 className="step-h"><b>4</b>Acomodo en hojas</h2>
        {quote.plans.length === 0 ? <p className="muted">Pon largo y ancho a las piezas para ver el acomodo.</p> : <>
          <div className="cut-stats">
            <div><strong>{totalSheets}</strong><small>{totalSheets === 1 ? 'hoja' : 'hojas'}{totalStock ? ` + ${totalStock} ${totalStock === 1 ? 'retazo' : 'retazos'}` : ''}</small></div>
            <div><strong>{Math.round(quote.plans.reduce((a, x) => a + x.usedPct * (x.sheets + x.stockUsed), 0) / Math.max(1, totalSheets + totalStock))} %</strong><small>aprovechado</small></div>
            <div><strong>{quote.cutM} m</strong><small>de corte</small></div>
            <div><strong>{quote.cutCount}</strong><small>cortes</small></div>
          </div>
          <div className="two">
            <label>Grueso del disco (mm)<NumField value={sierra} decimals min={0} max={10} unit="mm" onCommit={(n) => setP({ ...p, sierra: n })} /></label>
            <label>Refilado de orilla (mm)<NumField value={refile} decimals min={0} max={50} unit="mm" onCommit={(n) => setP({ ...p, refile: n })} /></label>
          </div>
          <div>
            <strong>Modo de corte</strong>
            <div className="cut-modes" role="group" aria-label="Modo de corte">{([['auto', 'Mixto', 'combina los dos'], ['largo', 'Horizontal', 'tiras a lo largo'], ['ancho', 'Vertical', 'tiras a lo ancho']] as const).map(([k, n, d]) => { const m = modes[k]; return <button key={k} type="button" className={`cut-mode ${(p.dir ?? 'auto') === k ? 'on' : ''}`} aria-pressed={(p.dir ?? 'auto') === k} onClick={() => setP({ ...p, dir: k })}><strong>{n}</strong><small>{d}</small><span>{m ? `${m.sheets} ${m.sheets === 1 ? 'hoja' : 'hojas'} · ${m.cuts} ${m.cuts === 1 ? 'corte' : 'cortes'}` : 'Calculando…'}</span>{k === bestMode && <em>el mejor</em>}</button> })}</div>
          </div>
          <details className="mini-fold"><summary>Opciones de corte</summary>
            <small className="muted">Con las mismas hojas, ¿qué prefieres?</small>
            <div className="chips wrap" role="group" aria-label="Qué se busca">{([['hojas', 'El retazo más grande'], ['cortes', 'Menos cortes de sierra']] as const).map(([k, n]) => <button key={k} type="button" className={`chip ${(p.goal ?? 'hojas') === k ? 'on' : ''}`} aria-pressed={(p.goal ?? 'hojas') === k} onClick={() => setP({ ...p, goal: k })}>{n}</button>)}</div>
            <label className="check"><input type="checkbox" checked={!!p.descCanto} onChange={(e) => setP({ ...p, descCanto: e.target.checked })} /><span>Descontar el grueso del canto (la medida que pones es la pieza ya con canto)</span></label>
            {p.descCanto && <div className="two">
              <label>Canto delgado (mm)<NumField decimals value={p.cantoDmm ?? 0.5} min={0} max={5} unit="mm" onCommit={(n) => setP({ ...p, cantoDmm: n })} /></label>
              <label>Canto grueso (mm)<NumField decimals value={p.cantoGmm ?? 2} min={0} max={5} unit="mm" onCommit={(n) => setP({ ...p, cantoGmm: n })} /></label>
            </div>}
          </details>
          {selPiece && <p className="note-box cut-selbox" role="status"><strong>{numOf(selPiece.id)}. {selPiece.name || 'Pieza'}</strong> · {f(Math.max(selPiece.l, selPiece.a))} × {f(Math.min(selPiece.l, selPiece.a))} {UNIT_LABEL[u]}{p.descCanto ? ` (se corta a ${f(cutSize(p, selPiece).l)} × ${f(cutSize(p, selPiece).a)})` : ''} · {selPiece.qty} {selPiece.qty === 1 ? 'pieza' : 'piezas'} · {edgeText(`${selPiece.c1 || '-'}${selPiece.c2 || '-'}${selPiece.l1 || '-'}${selPiece.l2 || '-'}`)} <button type="button" className="link" onClick={() => { setOpen(selPiece.id); document.getElementById(`pz-${selPiece.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }}>Editar</button></p>}
          {quote.plans.map((pl) => (
            <div key={pl.material.id} className="cut-plan">
              <strong>{pl.material.name} {pl.material.esp} mm</strong> <small className="muted">· {pl.sheets} {pl.sheets === 1 ? 'hoja' : 'hojas'}{pl.stockUsed ? ` + ${pl.stockUsed} ${pl.stockUsed === 1 ? 'retazo' : 'retazos'}` : ''} · aprovecha {pl.usedPct} % · sobran {pl.wasteM2} m²</small>
              {pl.layout.tooBig.length > 0 && (() => {
                // La hoja útil ya sin el refilado de las cuatro orillas (los fondos delgados no se refilan).
                const rf = pl.material.esp <= 6 ? 0 : refile, ul = pl.material.l - 2 * rf, ua = pl.material.a - 2 * rf
                const fitsWhole = rf > 0 && pl.layout.tooBig.every((i) => { const x = pl.pieces[i]; return Math.max(x.l, x.a) <= pl.material.l && Math.min(x.l, x.a) <= pl.material.a })
                return <p className="note-box bad">No caben en la hoja: {pl.layout.tooBig.map((i) => pl.pieces[i].n).join(', ')}. {rf > 0 ? `La hoja útil mide ${f(ul)} × ${f(ua)} ${UNIT_LABEL[u]} (ya sin el refilado).` : `La hoja mide ${f(ul)} × ${f(ua)} ${UNIT_LABEL[u]}.`}{fitsWhole ? ' Baja el refilado a 0 para usar la hoja entera.' : ''}</p>
              })()}
              {showPlan && pl.layout.sheets.map((s, i) => (
                <figure key={i} className="cut-sheet">
                  <figcaption>{s.size ? `Retazo de ${f(s.size.l)} × ${f(s.size.a)}` : `Hoja ${i + 1 - pl.stockUsed} de ${pl.layout.sheets.length - pl.stockUsed}`} <small className="muted">· {s.usedPct} % · {s.placed.length} {s.placed.length === 1 ? 'pieza' : 'piezas'}</small></figcaption>
                  <div onClick={(e) => tapSheet(pl, e)} dangerouslySetInnerHTML={{ __html: sheetSvg(pl, i, pl.ids.map(numOf), pl.ids.indexOf(sel), f, showCuts) }} />
                </figure>
              ))}
              {pl.offcuts.length > 0 && <small className="muted">Retazos que sirven: {pl.offcuts.slice(0, 5).map((o) => `${f(o.w)} × ${f(o.h)}`).join(', ')}{pl.offcuts.length > 5 ? ` y ${pl.offcuts.length - 5} más` : ''}.</small>}
            </div>
          ))}
          {showPlan && <small className="muted cut-legend"><i style={{ background: '#1f8a4c' }} /> canto delgado <i style={{ background: '#d2691e' }} /> canto grueso <i className="hatch" /> retazo. Toca una pieza para ver cuál es.</small>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={printPlan}>Imprimir plan de corte</button>
            <button type="button" className="btn ghost" onClick={() => setShowPlan(!showPlan)}>{showPlan ? 'Ocultar dibujos' : 'Ver dibujos'}</button>
            {showPlan && <button type="button" className="btn ghost" aria-pressed={showCuts} onClick={() => setShowCuts(!showCuts)}>{showCuts ? 'Quitar orden de cortes' : 'Ver orden de cortes'}</button>}
            {quote.plans.some((pl) => pl.offcuts.length > 0) && <button type="button" className="btn ghost" disabled={kept === offKey} onClick={() => void keepOffcuts()}>{kept === offKey ? 'Retazos guardados' : 'Guardar retazos en mi retacera'}</button>}
          </div>
        </>}
      </section>

      <section className="card form">
        <h2 className="step-h"><b>5</b>Cuánto cuesta</h2>
        <ul className="moves">
          <li><span>Tableros ({totalSheets} {totalSheets === 1 ? 'hoja' : 'hojas'}{totalStock ? `; ${totalStock} ${totalStock === 1 ? 'retazo tuyo' : 'retazos tuyos'} sin costo` : ''})</span><span>{money(quote.boardsCents)}</span></li>
          {(quote.edgeD > 0 || quote.edgeG > 0) && <li><span>Cubrecanto ({quote.edgeD ? `${quote.edgeD} m delgado` : ''}{quote.edgeD && quote.edgeG ? ', ' : ''}{quote.edgeG ? `${quote.edgeG} m grueso` : ''}, +10 %)</span><span>{money(quote.edgeCents)}</span></li>}
          <li><span>Servicio de corte</span><span>{money(quote.corteCents)}</span></li>
          {quote.canteadoCents > 0 && <li><span>Servicio de canteado</span><span>{money(quote.canteadoCents)}</span></li>}
          {quote.perforCents > 0 && <li><span>Perforado ({quote.drills})</span><span>{money(quote.perforCents)}</span></li>}
          {quote.ranuraCents > 0 && <li><span>Ranurado ({quote.grooveM} m)</span><span>{money(quote.ranuraCents)}</span></li>}
        </ul>
        <p className="present-total"><span>Total</span><strong>{money(quote.totalCents)}</strong></p>
        {quote.tooBigCount > 0 && <p className="note-box bad">{quote.tooBigCount === 1 ? '1 pieza no cabe en la hoja y no está en el total.' : `${quote.tooBigCount} piezas no caben en la hoja y no están en el total.`}</p>}
        <details>
          <summary>Precios de tu proveedor</summary>
          <div className="two">
            {([['corteHoja', 'Corte, por hoja'], ['corteM', 'Corte, por metro de sierra'], ['canteadoD', 'Canteado delgado, por m'], ['canteadoG', 'Canteado grueso, por m'], ['perforacion', 'Perforación, c/u'], ['ranuraM', 'Ranura, por m'], ['cantoD', 'Canto delgado, por m'], ['cantoG', 'Canto grueso, por m']] as [keyof CutPrices, string][]).map(([k, l]) => <label key={k}>{l} ($)<NumField value={prices[k] ?? 0} decimals min={0} max={100000} onCommit={(n) => setPrices({ ...prices, [k]: n })} /></label>)}
          </div>
          <button type="button" className="btn ghost small" onClick={() => void saveCutPrices(business.id, prices).then(() => say('Precios guardados.'))}>Guardar precios</button>
        </details>
      </section>

      <details className="card form fold-card">
        <summary><h2 className="step-h"><b>6</b>Mandar al proveedor</h2></summary>
        <div className="quick">
          <button type="button" className="btn primary" disabled={!quote.pieceCount} onClick={() => void file(cortecloudJson(p), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}.json`, 'application/json')}>Archivo para Cortecloud</button>
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={() => void file(projectCsv(p), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}.csv`, 'text/csv')}>Lista en Excel (CSV)</button>
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={() => void file(planDxf(quote, (pi, i) => numOf(quote.plans[pi].ids[i])), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}.dxf`, 'application/dxf')}>Plan en DXF (CAD / CNC)</button>
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={() => void file(planLightburn(quote, (pi, i) => numOf(quote.plans[pi].ids[i])), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}-laser.svg`, 'image/svg+xml')}>Para LightBurn / láser (SVG)</button>
          {quote.plans.map((pl) => <button key={pl.material.id} type="button" className="btn ghost" onClick={() => void file(writeSct(pl.pieces, pl.layout, pl.pieces.map((_, i) => i), { l: pl.material.l, a: pl.material.a }, pl.material.esp <= 6 ? 0 : refile, pl.material.veta), `${(p.name || 'despiece').replace(/[^\w-]+/g, '-')}-${pl.material.name.replace(/[^\w-]+/g, '-')}.sct`, 'application/octet-stream')}>Archivo SketchCut{quote.plans.length > 1 ? ` · ${pl.material.name}` : ''}</button>)}
          <button type="button" className="btn ghost" disabled={!quote.pieceCount} onClick={labels}>Imprimir etiquetas</button>
          <a className="btn sale" href={whatsappLink(orderText(p, quote, business.name))} target="_blank" rel="noopener noreferrer">Pedir por WhatsApp</a>
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => void saveProject(business.id, p).then((gone) => say(`Despiece guardado.${droppedNote(gone)}`))}>Guardar despiece</button>
          {saved.some((x) => x.id === p.id) && <button type="button" className="btn ghost" onClick={() => void removeProject(business.id, p.id).then(() => { setPRaw((q) => ({ ...q, id: crypto.randomUUID() })); say('Despiece borrado de los guardados.') })}>Borrar de guardados</button>}
        </div>
        <small className="muted">El archivo .json es el formato de importación de Cortecloud (la plataforma que usan Tabylam y otros proveedores): súbelo en «Importar» de tu proveedor. Revisa en su pantalla que los cantos y las perforaciones hayan quedado bien la primera vez.</small>
      </details>
      {toast}
    </>
  )
}
