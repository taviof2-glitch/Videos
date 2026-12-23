import { useLiveQuery } from 'dexie-react-hooks'
import { memo, startTransition, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronDown, Copy, Lock, Plus, Undo2, X } from 'lucide-react'
import { calcBase, defaultOpts, defaultValues, edgeText, TEMPLATES, tablaKey, tablerosDe, type BPiece, type Edges } from '../data/bases'
import { cutList, DEFAULT_SPECS, KIND_LABEL, lectorPlan, type FurnitureKind } from '../data/cutlist'
import { fromCutPieces } from '../data/labels'
import { listQuotes } from '../data/quotes'
import { readSct } from '../data/priceLearning'
import { readPieces } from '../data/piecesReader'
import { sawSteps, slotsDe, soloSlot, type PlanSlot, type SavedPlan, type SheetPlan } from '../data/sheetPlan'
import { cortecloudJson, cutSize, edgesOf, fmtLen, ladosDe, MAX_QTY, newMaterial, newPiece, newProject, orderText, planDxf, planLightburn, planSct, pricesOf, projectCsv, quoteProject, removeProject, saveCutPrices, toMm, UNIT_LABEL, type CutMaterial, type CutPiece, type CutPrices, type CutQuote, type StockSheet, type Unit } from '../data/cutProject'
import { alAbrir, duplicaDespiece, renombraDespiece, tituloDe } from '../data/despieces'
import { restoreDoc } from '../data/docs'
import type { SobraAviso } from '../data/avisoSobrantes'
import { colorLimpio, conSuVeta, listOffcuts, sabeVeta, setOffcutVeta } from '../data/offcuts'
import { despieceDe, guardaDeLista } from '../data/sobrantes'
import { useRetazosPropios } from '../ui/useRetazosPropios'
import { listJobs, nombreObra, type JobItem } from '../data/jobs'
import { bestPrice, listMaterials } from '../data/materials'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { avisoPuertas, cutPlan, guardarLista, hasMarks, hojasEmpezadas, hojasSueltas, shopData, type HojaEmpezada, type HojasLista } from '../data/workshop'
import Captura, { VistaPrevia, type Nueva, type Pendiente } from '../ui/cortes/Captura'
import { avanceDe } from '../ui/cortes/avance'
import { EligeAcomodo, cuantas, lasCortadas, lectorDe, lugaresHechos, nombreHoja, useAcomodo, VisorHojas, type Grupo, type Slot } from '../ui/cortes/Hojas'
import { aBase, edgeDe, enLista, esFondo, conSobras, fondoNuevo, gruposDe, hojasDe, materialesDeMueble, materialLeido, slotsDeGrupos, tablaDe, tablasDe, type HojaCortada, type Lista } from '../ui/cortes/materiales'
import MisDespieces from '../ui/cortes/MisDespieces'
import { leeBorrador, useGuardado } from '../ui/cortes/useGuardado'
import { PasoAPaso } from '../ui/WorkCuts'
import { useAtras } from '../ui/useAtras'
import PiezaDibujo from '../ui/cortes/PiezaDibujo'
import NumField from '../ui/NumField'
import { escHtml, openPrint } from '../ui/printHtml'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import { pieceSvg, sheetSvg } from '../ui/sheetSvg'
import { useToast } from '../ui/Toast'
import { putCutReturn, takeCutInbox } from '../ui/ToCuts'
import VetaRetazo from '../ui/VetaRetazo'

/** Cuántas copias de cada pieza están ya en hojas cortadas. */
const yaCortadas = (p: Lista) => { const m = new Map<string, number>(); for (const h of Object.values(p.cortadas ?? {}).flat()) for (const id of h.ids) m.set(id, (m.get(id) ?? 0) + 1); return m }

/** La lista con las hojas que la obra ya empezó, quietas en su número. `ids`: qué pieza de la lista es cada una de las que se trajeron. Una hoja que ya no cuadra con sus piezas no se pone. */
function conEmpezadas(q: Lista, ids: string[], hojas: HojaEmpezada[], sierra: number, refile: number): Lista {
  const usa = yaCortadas(q), nuevas: Record<string, HojaCortada[]> = {}
  for (const { n, sheet, parte, hechas } of hojas) {
    const suyas = sheet.placed.map((s) => q.pieces.find((x) => x.id === ids[s.i])), va = new Map(usa), mat = suyas[0]?.materialId
    const cuadra = suyas.every((x, k) => {
      if (!x || x.materialId !== mat) return false
      const b = aBase(q, x), s = sheet.placed[k], c = (va.get(x.id) ?? 0) + 1
      va.set(x.id, c)
      const es = (l: number, a: number) => Math.abs(s.w - l) < 0.06 && Math.abs(s.h - a) < 0.06
      return c <= x.qty && (es(b.l, b.a) || es(b.a, b.l))
    })
    if (!mat || !cuadra) continue
    for (const [id, c] of va) usa.set(id, c)
    ;(nuevas[mat] ??= []).push({ n, sheet, ids: suyas.map((x) => x!.id), deObra: true, num: sheet.size ? n + 1 : hojas.filter((h) => !h.sheet.size && h.n < n).length + 1, ...(parte && { parte, hechas: hechas ?? [], deAlla: hechas ?? [] }) })
  }
  if (!Object.keys(nuevas).length) return q
  const next: Lista = { ...q, cortadas: { ...q.cortadas, ...Object.fromEntries(Object.entries(nuevas).map(([m, hs]) => [m, [...(q.cortadas?.[m] ?? []), ...hs]])) } }
  // Lo que falta se queda como se veía en la obra.
  const antes = gruposDe(q, sierra, refile), traia = slotsDeGrupos(antes, q.sheetPlan), con = new Map(gruposDe(next, sierra, refile).map((g) => [g.id, g]))
  const planes = Object.fromEntries(antes.flatMap((g) => {
    const s = traia[g.id], plan = s && nuevas[g.id] && lectorDe(g).guardado(soloSlot(s)), suyo = con.get(g.id)!
    return plan && lasCortadas(plan, suyo.cortadas).size === suyo.cortadas!.length ? [[g.id, lectorDe(suyo).paraGuardar(plan)]] : []
  }))
  return { ...next, planes: { ...next.planes, ...planes } }
}

/** El número con que se ve la hoja, para llamarla siempre igual. Si otra ya empezada lo tiene, el que sigue. */
function numeroDe(plan: SheetPlan, si: number, ya: HojaCortada[]): number {
  const r = !!plan.sheets[si].size, n = plan.sheets.slice(0, si + 1).filter((s) => !!s.size === r).length, usados = ya.filter((h) => !!h.sheet.size === r).map((h) => h.num ?? h.n + 1)
  return usados.includes(n) ? Math.max(...usados) + 1 : n
}

const obraYFolio = (j: Pick<JobItem, 'title' | 'folio'>) => (j.title.trim() ? `${j.title} · ${j.folio}` : nombreObra(j))

const CALMA_MS = 350
/** El valor más nuevo, pero solo cuando el teclado descansa: acomodar las hojas a media tecla traba lo que se escribe. `prepara` parte el trabajo pesado para que entre una parte y otra quepa una tecla. */
/** El mismo material sin sus retazos, para saber si de veras quitan hojas. Con hojas ya cortadas no se compara. */
const sinRetazos = <G extends Grupo>(g: G): G[] => (g.opts.stock?.length && !g.cortadas?.length ? [{ ...g, opts: { ...g.opts, stock: undefined } }] : [])

function useCalma<T>(v: T, prepara: (v: T) => (() => void)[]): T {
  const [listo, setListo] = useState(v)
  const tecla = useRef(-CALMA_MS)
  useEffect(() => {
    const f = () => { tecla.current = performance.now() }
    document.addEventListener('keydown', f, true); document.addEventListener('input', f, true)
    return () => { document.removeEventListener('keydown', f, true); document.removeEventListener('input', f, true) }
  }, [])
  const antes = useRef(prepara)
  useEffect(() => { antes.current = prepara })
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, partes: (() => void)[] | undefined
    const mira = () => {
      const falta = CALMA_MS - (performance.now() - tecla.current)
      if (falta > 0) { t = setTimeout(mira, falta); return }
      partes ??= antes.current(v)
      const una = partes.shift()
      if (!una) return startTransition(() => setListo(v))
      una()
      t = setTimeout(mira)
    }
    mira()
    return () => clearTimeout(t)
  }, [v])
  return listo
}

/** Un renglón de la lista. Solo se vuelve a pintar el que cambia: con listas largas escribir sigue ligero. */
const Fila = memo(function Fila({ x, cod, abierta, marcada, u, mats, hace }: { x: CutPiece; cod: string; abierta: boolean; marcada: boolean; u: Unit; mats: CutMaterial[]; hace: React.RefObject<{ cambia: (id: string, patch: Partial<CutPiece>) => void; abre: (id: string) => void; marca: (id: string) => void; otra: (id: string) => void; quita: (id: string) => void }> }) {
  const f = (mm: number) => fmtLen(mm, u), m = mats.find((y) => y.id === x.materialId)
  const set = (patch: Partial<CutPiece>) => hace.current.cambia(x.id, patch)
  const giro = x.giro ?? (x.fijo || m?.veta ? 'largo' : 'libre')
  const cantos = [x.c1, x.c2, x.l1, x.l2].filter(Boolean).length
  const len = (mm: number, k: 'l' | 'a') => <NumField decimals value={mm > 0 ? Number(f(mm)) : undefined} min={Number(f(1))} max={Number(f(6000))} onCommit={(n) => set({ [k]: toMm(n, u) })} />
  const count = (n: number, k: 'drills35' | 'drills5', max: number) => <NumField value={n || undefined} min={0} max={max} placeholder="0" onCommit={(v) => set({ [k]: v })} onClear={() => set({ [k]: 0 })} />
  return (
    <li id={`pz-${x.id}`} className={`corte-fila ${marcada ? 'sel' : ''}`}>
      <div className="corte-fila-top">
        <button type="button" className="corte-cod" aria-label={`Ver la pieza ${cod} en las hojas`} aria-pressed={marcada} onClick={() => hace.current.marca(x.id)}>{cod}</button>
        <button type="button" className="cut-row" aria-expanded={abierta} onClick={() => hace.current.abre(abierta ? '' : x.id)}><strong className="num">{f(x.l)} × {f(x.a)} <span className="corte-q">× {x.qty}</span></strong><span>{x.name || 'Pieza'}{cantos ? ` · ${cantos} ${cantos === 1 ? 'canto' : 'cantos'}` : ''}{x.groove ? ' · ranura' : ''}{x.giro === 'cruz' ? ' · girada' : x.giro === 'largo' || x.fijo ? ' · sin girar' : x.giro === 'libre' && m?.veta ? ' · como caiga' : ''}{mats.length > 1 && m ? ` · ${m.name}` : ''}</span><ChevronDown size={16} aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label={`Quitar la pieza ${cod}`} onClick={() => hace.current.quita(x.id)}><X aria-hidden /></button>
      </div>
      {abierta && <div className="corte-edita">
        <label><small>Nombre</small><input value={x.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej. Lateral" /></label>
        <div className="cut-piece-nums">
          <label><small>Largo ({UNIT_LABEL[u]})</small>{len(x.l, 'l')}</label>
          <label><small>Ancho ({UNIT_LABEL[u]})</small>{len(x.a, 'a')}</label>
          <label><small>Cuántas</small><NumField value={x.qty} min={1} max={MAX_QTY} onCommit={(n) => set({ qty: n })} /></label>
        </div>
        {mats.length > 1 && <label><small>Material</small><select value={x.materialId} onChange={(e) => set({ materialId: e.target.value })}>{mats.map((y) => <option key={y.id} value={y.id}>{y.name} {y.esp} mm</option>)}</select></label>}
        <PiezaDibujo cantos={x} onCantos={(c) => set({ c1: c.c1, c2: c.c2, l1: c.l1, l2: c.l2 })} largo={f(ladosDe(x).L)} ancho={f(ladosDe(x).A)} veta={m?.veta} ranura={x.groove} cazoletas={x.drills35} />
        <div role="group" aria-label="Cómo va en la hoja" className="chips wrap">
          {([['libre', 'Como caiga'], ['largo', 'Sin girar'], ['cruz', 'Girada']] as const).map(([k, n]) => <button key={k} type="button" className={`chip ${giro === k ? 'on' : ''}`} aria-pressed={giro === k} onClick={() => set({ giro: k, fijo: undefined })}>{n}</button>)}
        </div>
        <label className="check"><input type="checkbox" checked={x.groove} onChange={(e) => set({ groove: e.target.checked })} /><span>Lleva ranura para el fondo</span></label>
        <div className="cut-piece-nums">
          <label><small>Cazoletas de bisagra</small>{count(x.drills35, 'drills35', 99)}</label>
          <label><small>Barrenos de 5 mm</small>{count(x.drills5, 'drills5', 999)}</label>
        </div>
        <label><small>Nota</small><input value={x.note} onChange={(e) => set({ note: e.target.value })} /></label>
        <div className="quick">
          <button type="button" className="btn ghost small" onClick={() => hace.current.otra(x.id)}><Copy size={15} aria-hidden /> Otra igual</button>
          <button type="button" className="btn ghost small" onClick={() => hace.current.abre('')}>Listo</button>
        </div>
      </div>}
    </li>
  )
})

/** Lista de cortes: se meten las piezas, la app acomoda las hojas, dice cuánto cuesta y saca el plan, las etiquetas y los archivos. */
export default function CutPlanner({ business }: { business: Business }) {
  const { cfg } = quoterSettings(business)
  const navigate = useNavigate()
  const nuevo = (): Lista => ({ ...newProject(cfg), pieces: [], creado: new Date().toISOString(), sobras: {} })
  const [inicio] = useState(() => leeBorrador(business))
  const [p, setPRaw] = useState<Lista>(() => inicio?.p ?? nuevo())
  // Deshacer: guarda cómo estaba antes de cada cambio (los que llegan seguidos, como teclear, cuentan como uno).
  const [past, setPast] = useState<Lista[]>([])
  const lastAt = useRef(0)
  const setP = (next: Lista, suelto = false, /** Solo se trajo a ver: no se guarda hasta que se cambie. */ ver = false) => { if (!ver) toca(next.id); const now = Date.now(); if (suelto || now - lastAt.current > 1200) setPast((h) => [...h.slice(-29), p]); lastAt.current = suelto ? 0 : now; setPRaw(next) }
  /** Deja la lista como estaba, y así se guarda. */
  const vuelve = (x: Lista) => { toca(x.id); setPRaw({ ...x, id: real(x.id), ...(real(x.id) === p.id && { retazos: p.retazos, obra: p.obra }) }) }
  const { toast, say } = useToast()
  const enPantalla = useRef<{ id: string; hojas: number }>(undefined)
  const { saved, error: sinGuardar, toca, tocado, guarda, suelta, abierto, real, olvida } = useGuardado(business, inicio, p, setPRaw, say, (x) => avanceDe(x, enPantalla.current?.id === x.id ? enPantalla.current.hojas : undefined))
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setPast(past.slice(0, -1)); lastAt.current = 0; vuelve(prev); setOpen(''); say('Listo, se deshizo el último cambio.') }
  const [open, setOpen] = useState('')
  const [sel, setSel] = useState('')
  const [prices, setPrices] = useState<CutPrices>(pricesOf(business, cfg))
  /** Lo que se trajo de un archivo, una obra o un mueble y falta revisar. */
  const [porEntrar, setPorEntrar] = useState<{ titulo: string; filas: Nueva[]; malas?: ReturnType<typeof readPieces>['malas']; color?: string; mueble?: boolean; obra?: string; veta?: boolean; falta?: string; empezadas?: HojaEmpezada[] }>()
  const [matNueva, setMatNueva] = useState('')
  const [visor, setVisor] = useState<{ id: string; si: number }>()
  const [kept, setKept] = useState('')
  const [obraId, setObraId] = useState('')
  const [guardada, setGuardada] = useState('')
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const quotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const [mis, setMis] = useState(false)
  useAtras(mis, () => setMis(false))
  const [guiado, setGuiado] = useState<number>()
  useAtras(guiado !== undefined, () => setGuiado(undefined))
  const shopMats = listMaterials(business).filter((m) => /hoja/i.test(m.unit))
  const propio = useRetazosPropios(business, guardada || p.obra || p.id), yard = listOffcuts(business).filter((o) => !propio(o))
  /** Los de la retacera que le quedan y que la lista todavía no tiene. */
  const deRetacera = (m: CutMaterial) => { const ya = new Set(p.materials.flatMap((x) => (x.stock ?? []).map((s) => s.de))); return yard.filter((o) => o.esp === m.esp && !ya.has(o.id)) }
  const titulo = tituloDe(p, business.timezone)

  // ── Medidas ──
  const u: Unit = p.unit ?? 'mm'
  const f = useMemo(() => (mm: number) => fmtLen(mm, u), [u])
  const len = (mm: number, set: (mm: number) => void, o: { min?: number; empty?: boolean } = {}) => (
    <NumField decimals value={mm > 0 ? Number(f(mm)) : undefined} min={Number(f(o.min ?? 1))} max={Number(f(6000))} unit={UNIT_LABEL[u]} onCommit={(n) => set(toMm(n, u))} {...(o.empty && { onClear: () => set(0) })} />
  )
  const sierra = p.sierra ?? cfg.sierra, refile = p.refile ?? cfg.refile

  // ── Acomodo: va detrás de lo que se escribe, sin detenerlo ──
  const q = useCalma(p, (x) => gruposDe(x, cfg.sierra, cfg.refile).flatMap((g) => [g, ...sinRetazos(g)]).map((g) => () => { lectorDe(g)() }))
  const grupos = useMemo(() => gruposDe(q, cfg.sierra, cfg.refile), [q, cfg.sierra, cfg.refile])
  const cods = useMemo(() => new Map(grupos.flatMap((g) => g.ids.map((id, i) => [id, g.cods[i]] as const))), [grupos])
  const traidos = useMemo(() => slotsDeGrupos(grupos, p.sheetPlan), [grupos, p.sheetPlan])
  const guardado = useMemo(() => Object.fromEntries(grupos.map((g) => { const l = lectorDe(g); return [g.id, [p.planes?.[g.id], q.planes?.[g.id], traidos[g.id]].find((s) => s && l.guardado(soloSlot(s)))] })), [grupos, p.planes, q.planes, traidos])
  const { planes, buscando } = useAcomodo(grupos, guardado, (id, s) => {
    const mio = p.planes?.[id]
    // Lo movido a mano no lo cambia una búsqueda; si cambiaron las piezas o las opciones, se acomoda de nuevo y se avisa.
    if (mio?.plan.aMano) { if (mio.sig === s.sig) return; say('Cambió la lista y las hojas se acomodaron de nuevo. Lo que moviste a mano vuelve con «Deshacer».') }
    if (tocado(p.id)) toca(p.id)
    setPRaw((x) => ({ ...x, planes: { ...x.planes, [id]: s } }))
  })
  useEffect(() => { enPantalla.current = { id: q.id, hojas: grupos.reduce((n, g) => n + planes[g.id].sheets.length, 0) } })
  const aMano = (id: string, plan: SheetPlan) => { const g = grupos.find((x) => x.id === id); if (g) setP({ ...p, planes: { ...p.planes, [id]: lectorDe(g).paraGuardar(plan) } }, true) }
  /** Suelta el acomodo hecho a mano; la app vuelve a buscar el suyo. */
  const volverApp = (id: string) => {
    const g = grupos.find((x) => x.id === id)
    if (!g) return
    const suyo = (s?: PlanSlot) => (s && s === traidos[id] ? undefined : s), { [id]: _m, ...planes } = p.planes ?? {}
    setP({ ...p, planes, ...(p.sheetPlan && { sheetPlan: { ...p.sheetPlan, tablero: suyo(p.sheetPlan.tablero), fondo: suyo(p.sheetPlan.fondo), ...(p.sheetPlan.otros && { otros: p.sheetPlan.otros.filter((s) => suyo(s)) }) } }) }, true)
  }
  /** El mismo acomodo que se ve, con la huella que usan las cuentas, los guardados y las demás pantallas. */
  const paraTodos = (g: Grupo): Slot => lectorDe({ ...g, cortadas: [] }).paraGuardar(planes[g.id])
  // De uno en uno: dos materiales con las mismas piezas no se cambian las hojas.
  const quote = useMemo((): CutQuote => {
    const partes: CutQuote[] = []
    for (let i = 0; i < Math.max(1, grupos.length); i++) {
      const g = grupos[i]
      partes.push(quoteProject({ ...q, sheetPlan: g && soloSlot(paraTodos(g)), materials: g ? [g.mat] : [] }, prices, cfg.sierra, cfg.refile))
    }
    const suma = (k: { [K in keyof CutQuote]: CutQuote[K] extends number ? K : never }[keyof CutQuote]) => Math.round(partes.reduce((s, x) => s + x[k], 0) * 10) / 10
    return { plans: partes.flatMap((x) => x.plans), cutM: suma('cutM'), cutCount: suma('cutCount'), boardsCents: suma('boardsCents'), edgeD: suma('edgeD'), edgeG: suma('edgeG'), edgeCents: suma('edgeCents'), corteCents: suma('corteCents'), canteadoCents: suma('canteadoCents'), perforCents: suma('perforCents'), ranuraCents: suma('ranuraCents'), totalCents: suma('totalCents'), drills: suma('drills'), grooveM: suma('grooveM'), pieceCount: suma('pieceCount'), tooBigCount: suma('tooBigCount') }
  }, [grupos, planes, q, prices, cfg.sierra, cfg.refile])
  const totalSheets = quote.plans.reduce((a, x) => a + x.sheets, 0), totalStock = quote.plans.reduce((a, x) => a + x.stockUsed, 0)
  const usado = Math.round(quote.plans.reduce((a, x) => a + x.usedPct * (x.sheets + x.stockUsed), 0) / Math.max(1, totalSheets + totalStock))
  const cuantasHojas = `${totalSheets} ${totalSheets === 1 ? 'hoja' : 'hojas'}${totalStock ? ` + ${totalStock} ${totalStock === 1 ? 'retazo' : 'retazos'}` : ''}`
  // Los que se usan y no quitan ni una hoja: cada uno cobra su corte y la cuenta puede salir más cara.
  const noAhorran = useMemo(() => grupos.filter((g) => { const plan = planes[g.id], [sin] = sinRetazos(g); return !!sin && plan.sheets.some((s) => s.size) && lectorDe(sin)().sheets.length <= cuantas(plan).hojas }), [grupos, planes])
  const money = (c: number) => formatMoney(c, business.currency)
  const hechas = Object.values(p.cortadas ?? {}).flat(), cortadas = hechas.length
  /** Por qué no se puede cambiar lo que ya está en una hoja: la que viene empezada de la obra no se suelta aquí. */
  const porQue = (hs: HojaCortada[], uno: string) => (hs.some((h) => h.deObra) ? 'La obra ya la empezó a cortar y se queda como está.' : uno)
  const deEsa = (id: string) => hechas.filter((h) => h.ids.includes(id))

  // Las tarjetas: con una pieza marcada, se resalta en todas.
  const tarjetas = useMemo(() => grupos.map((g) => { const plan = planes[g.id], ya = lasCortadas(plan, g.cortadas); return { g, plan, ya, svgs: plan.sheets.map((_, si) => sheetSvg({ material: { ...g.mat, id: `t${g.id}` }, pieces: g.pieces, layout: plan }, si, g.cods, { fmt: f, min: 84, sel: g.ids.indexOf(sel), cortada: ya.has(si) })) } }), [grupos, planes, f, sel])

  // ── Nuevo y Mis despieces: el que está en pantalla se guarda solo antes de cambiar a otro ──
  const captura = useRef<HTMLElement>(null), pendiente = useRef<Pendiente>(undefined)
  const alCuadro = () => captura.current?.querySelector('textarea')?.focus()
  const [foco, setFoco] = useState(() => (inicio?.p.pieces.length ? 0 : 1))
  useEffect(() => { if (foco) alCuadro() }, [foco])
  const pon = (x: Lista) => { setPast([]); lastAt.current = 0; setPRaw(x); setOpen(''); setSel(''); setObraId(''); setGuardada(''); setKept(''); setMatNueva(''); setPorEntrar(undefined); setMis(false) }
  const empieza = () => {
    const habia = p.pieces.some(enLista)
    void suelta(); pon(nuevo())
    if (habia) say('Despiece nuevo. El anterior quedó en «Mis despieces».')
    window.scrollTo({ top: 0 })
    // Aquí mismo, para que el teléfono abra el teclado; si venía de «Mis despieces», al pintarse la caja.
    alCuadro(); setFoco((n) => n + 1)
  }
  const abreGuardado = (d: Lista) => {
    if (d.id === real(p.id)) return setMis(false)
    void suelta(); abierto(d); pon(conSobras(alAbrir(d)))
    window.scrollTo({ top: 0 })
  }
  const borra = async (d: Lista) => {
    const suyo = d.id === real(p.id)
    await suelta(); olvida(d.id)
    await removeProject(business.id, d.id)
    if (suyo) { pon(nuevo()); setMis(true) }
    say(`Se borró «${d.name || 'Sin nombre'}».`, () => void restoreDoc(business.id, d.id).then(() => say('Listo, regresó a «Mis despieces».'), () => say('No se pudo regresar. Búscalo en la papelera.')))
  }

  // ── Cambios de la lista ──
  const setMat = (id: string, patch: Partial<CutMaterial>) => { if (p.cortadas?.[id]?.length && Object.keys(patch).some((k) => k !== 'name' && k !== 'price')) return say(`Ya cortaste hojas de este material. ${porQue(p.cortadas[id], 'Quítales la marca para cambiarlo.')}`); setP({ ...p, materials: p.materials.map((x) => (x.id === id ? { ...x, ...patch } : x)) }) }
  /** Lo que mueve todas las medidas no se cambia con hojas ya cortadas. */
  const general = (patch: Partial<Lista>) => (cortadas ? say(`Ya cortaste hojas de esta lista. ${porQue(hechas, 'Quítales la marca para cambiarlo.')}`) : setP({ ...p, ...patch }))
  const setStock = (id: string, stock: StockSheet[]) => setP({ ...p, materials: p.materials.map((x) => (x.id === id ? { ...x, stock } : x)) })
  const acciones = {
    cambia: (id: string, patch: Partial<CutPiece>) => {
      const ya = yaCortadas(p).get(id) ?? 0
      if (ya && ('l' in patch || 'a' in patch || 'materialId' in patch || (p.descCanto && ['c1', 'c2', 'l1', 'l2'].some((k) => k in patch)))) return say(`Esa pieza ya está en una hoja cortada. ${porQue(deEsa(id), 'Quita la marca de la hoja para cambiarla.')}`)
      if (ya && patch.qty !== undefined && patch.qty < ya) { say(`Ya cortaste ${ya} de esa pieza.`); patch = { ...patch, qty: ya } }
      // Al corregir la medida a mano, el largo y el ancho se quedan como se escribieron.
      const antes = p.pieces.find((x) => x.id === id), lados = antes && ('l' in patch || 'a' in patch) && !antes.fiel ? { l: ladosDe(antes).L, a: ladosDe(antes).A, fiel: true as const } : {}
      setP({ ...p, pieces: p.pieces.map((x) => (x.id === id ? { ...x, ...lados, ...patch } : x)) })
    },
    abre: setOpen,
    marca: (id: string) => setSel((s) => (s === id ? '' : id)),
    otra: (id: string) => { const i = p.pieces.findIndex((x) => x.id === id); setP({ ...p, pieces: [...p.pieces.slice(0, i + 1), { ...p.pieces[i], id: newPiece('').id }, ...p.pieces.slice(i + 1)] }, true) },
    quita: (id: string) => {
      if (yaCortadas(p).get(id)) return say(`Esa pieza ya está en una hoja cortada. ${porQue(deEsa(id), 'Quita la marca de la hoja para quitarla.')}`)
      const antes = p
      setP({ ...p, pieces: p.pieces.filter((x) => x.id !== id) }, true)
      say('Se quitó la pieza.', () => vuelve(antes))
    },
  }
  const hace = useRef(acciones)
  useEffect(() => { hace.current = acciones })

  // Las cajas que ya no están en la lista de materiales no cuentan como elegidas.
  const matDe = p.materials.find((m) => m.id === matNueva) ?? p.materials.find((m) => !esFondo(m)) ?? p.materials[0]
  /** Las piezas ya revisadas entran a la lista. */
  const entra = (filas: Nueva[]) => {
    const mats = [...p.materials]
    const donde = (x: Nueva) => {
      if (!x.material) return matDe.id
      const m = materialLeido(x.material, mats, matDe, cfg, x.fondo)
      if (!mats.includes(m)) mats.push(m)
      return m.id
    }
    const nuevas = filas.map((x) => newPiece(donde(x), { name: x.n, l: x.l, a: x.a, qty: Math.min(MAX_QTY, x.q), ...x.cantos, fiel: true, ...(x.lock && { giro: 'largo' as const }) }))
    setP({ ...p, materials: mats, pieces: [...p.pieces, ...nuevas] }, true)
    const n = nuevas.reduce((s, x) => s + x.qty, 0)
    const otros = mats.filter((m) => !p.materials.includes(m) && !(esFondo(m) && /^(fondo )?mdf$/i.test(m.name))).map((m) => `«${m.name}»`)
    const aviso = otros.length ? ` ${otros.join(' y ')} ${otros.length > 1 ? 'son materiales nuevos: revisa su grueso, su precio y si llevan veta.' : 'es un material nuevo: revisa su grueso, su precio y si lleva veta.'}` : ''
    if (filas.length > 1 || aviso) say(`${n === 1 ? 'Se agregó 1 pieza.' : `Se agregaron ${n} piezas.`}${aviso}`, () => vuelve(p))
  }
  /** Un mueble con sus cantos: cada tablero y el fondo van en su material. */
  function meteMueble(pcs: BPiece[], titulo: string, color?: string, fresh?: { veta?: boolean } & Partial<Lista>, veta?: boolean, empezadas: HojaEmpezada[] = [], falta?: string) {
    const base: Lista = fresh ? { ...nuevo(), name: titulo } : p
    const { veta: suVeta, ...resto } = fresh ?? {}
    const board = base.materials.find((m) => m.id === matNueva && !esFondo(m)) ?? base.materials.find((m) => !esFondo(m))
    const x = materialesDeMueble(pcs, { mats: base.materials, pieces: base.pieces, board }, cfg, { color, nueva: !!fresh, veta: fresh ? suVeta : veta, plan: fresh?.sheetPlan })
    const disco = slotsDe(fresh?.sheetPlan).find((y) => y?.hoja && y !== fresh?.sheetPlan?.fondo)?.hoja
    setP(conEmpezadas({ ...base, ...(disco && { sierra: disco.sierra, refile: disco.refile }), ...resto, ...(falta && { falta }), name: base.name || titulo, materials: x.mats, pieces: [...base.pieces, ...x.pieces] }, x.pieces.map((y) => y.id), empezadas, cfg.sierra, cfg.refile), true, !!fresh)
  }
  const propone = (pcs: BPiece[], titulo: string, extra: { color?: string; obra?: string; veta?: boolean; falta?: string; empezadas?: HojaEmpezada[] } = {}) => {
    if (!pcs.some((x) => x.q > 0)) return say(extra.falta || 'Eso no tiene despiece de tablero (se cotizó sin medidas o es de madera sólida).')
    setPorEntrar({ titulo, mueble: true, ...extra, filas: pcs.filter((x) => x.q > 0).map((x) => ({ n: x.n, l: x.l, a: x.a, q: x.q, cantos: edgesOf(x.e), ...(x.mdf && { mdf: true }), ...(x.ranura && { ranura: true }), ...(x.fiel && { fiel: true }), ...(x.mat && { mat: x.mat }), ...(x.giro && { giro: x.giro }) })) })
  }
  const revisado = (filas: Nueva[]) => {
    if (!porEntrar) return
    if (porEntrar.mueble) {
      meteMueble(filas.map((x) => ({ n: x.n, l: x.l, a: x.a, q: x.q, e: ['c1', 'c2', 'l1', 'l2'].map((k) => x.cantos[k as 'c1'] || '-').join('') as Edges, ...(x.mdf && { mdf: true }), ...(x.ranura && { ranura: true }), ...(x.fiel && { fiel: true as const }), ...(x.mat && { mat: x.mat }), ...(x.giro && { giro: x.giro }) })), porEntrar.titulo, porEntrar.color, undefined, porEntrar.veta, filas.length === porEntrar.filas.length ? porEntrar.empezadas : [], porEntrar.falta)
      say(`Se agregaron ${filas.reduce((s, x) => s + x.q, 0)} piezas de «${porEntrar.titulo}».`)
    } else entra(filas)
    if (porEntrar.obra) setObraId(porEntrar.obra)
    setPorEntrar(undefined)
  }

  // Un mueble mandado desde el Cotizador o la obra: abre una lista nueva con sus piezas y el acomodo que ya traía (lo anterior queda guardado y en «Deshacer»).
  useEffect(() => {
    const x = takeCutInbox()
    if (!x) return
    // Con varios tableros, cada uno trae la suya.
    const veta = x.veta ?? (tablerosDe(x.pieces).length > 1 ? undefined : [false, true].find((v) => { const idx = x.pieces.flatMap((y, i) => (!y.mdf && y.q > 0 ? [i] : [])); return !!lectorPlan(x.pieces, idx, { l: cfg.hojaL, a: cfg.hojaA, sierra: cfg.sierra, refile: cfg.refile }, { veta: v }).guardado(x.plan) }) ?? false)
    const habia = p.pieces.length > 0
    void suelta()
    meteMueble(x.pieces, x.title, x.color, { veta, ...(x.plan && { sheetPlan: x.plan }), ...(x.volver && { vuelta: { a: x.volver, pieces: x.pieces, ...(veta !== undefined && { veta }) } }), ...(x.obra && { obra: x.obra.id }) }, undefined, x.empezadas, x.falta)
    if (habia) say(`Aquí está ${x.title.trim() ? `«${x.title}»` : 'el despiece'}. Lo que tenías antes está en «Mis despieces».`)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const leeArchivo = async (file?: File) => {
    if (!file) return
    const t = await file.text(), sct = readSct(t), nombre = file.name.replace(/\.\w+$/, '')
    if (sct) return propone(sct.pieces, nombre)
    if (/\.sct$/i.test(file.name)) return say('Ese archivo no es un proyecto de SketchCut (.sct).')
    const r = readPieces(t, { veta: matDe.veta, actual: matDe.name, materiales: p.materials.map((m) => m.name), ...(u !== 'mm' && { unidad: u === 'cm' ? 'cm' as const : 'pulgada' as const }) })
    if (!r.piezas.length) return say('No encontré piezas en ese archivo (largo, ancho, cantidad, nombre).')
    setPorEntrar({ titulo: nombre, malas: r.malas, filas: r.piezas.map((x) => ({ n: x.n, l: x.l, a: x.a, q: x.q, cantos: edgesOf(x.e), fiel: true, ...(x.lock && { lock: true }), ...(x.material && { material: x.material }), ...(x.duda && { duda: x.duda }) })) })
  }
  const products = useMemo(() => {
    const groups: Record<string, { k: string; n: string }[]> = { 'Por medidas': (Object.keys(DEFAULT_SPECS) as FurnitureKind[]).map((k) => ({ k: `med:${k}`, n: KIND_LABEL[k] })) }
    for (const t of TEMPLATES) if (t.key !== 'cocina' && t.key !== 'disenador') (groups[t.group] ??= []).push({ k: `base:${t.key}`, n: t.name })
    return Object.entries(groups)
  }, [])
  const opciones = useMemo(() => products.map(([g, list]) => <optgroup key={g} label={g}>{list.map((x) => <option key={x.k} value={x.k}>{x.n}</option>)}</optgroup>), [products])
  const vivas = (jobs ?? []).filter((j) => j.job.stage !== 'liquidado')
  const openQuotes = (quotes ?? []).filter((x) => x.quoter && !jobs?.some((j) => j.id === x.id)).slice(0, 40)
  function fromProduct(k: string) {
    const [kind, key] = k.split(':')
    if (kind === 'med') return propone(fromCutPieces(cutList(DEFAULT_SPECS[key as FurnitureKind])), KIND_LABEL[key as FurnitureKind])
    const t = TEMPLATES.find((x) => x.key === key)
    if (t) propone(calcBase({ key: t.key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, cfg).built.pieces, t.name)
  }
  function fromJob(id: string) {
    const j = jobs?.find((x) => x.id === id), x = j?.quote ?? quotes?.find((y) => y.id === id)
    if (j) { const data = shopData(x, business, j.job, j.title), { pieces } = data, conf = cutPlan(x, business, j.job, j.title); propone(pieces, nombreObra(j), { obra: j.id, falta: data.source === 'guardado' ? '' : avisoPuertas(x?.quoter), color: x?.color, empezadas: hojasEmpezadas(j.job, data), ...((tablerosDe(pieces).length < 2 || j.job.rotate != null) && { veta: conf.veta }) }) }
    else if (x) propone(shopData(x, business).pieces, x.title || `Cotización ${x.number}`, { color: x.color, falta: avisoPuertas(x.quoter) })
  }

  // ── Hojas ya cortadas ──
  /** Marca (o desmarca) esos lugares como cortados y lo guarda. Marcar no mueve nada: el acomodo que se ve se queda tal cual. */
  const marca = async (lugares: { id: string; si: number; j: number }[], ya: boolean): Promise<SobraAviso | undefined> => {
    if (q.pieces !== p.pieces || q.materials !== p.materials) { say('Se están acomodando las hojas. Vuelve a tocar en un momento.'); return undefined }
    let next = p, deAlla = false
    const hojas = lugares.filter((x, k) => lugares.findIndex((y) => y.id === x.id && y.si === x.si) === k)
    for (const { id, si } of hojas) {
      const js = lugares.filter((x) => x.id === id && x.si === si)
      const g = gruposDe(next, cfg.sierra, cfg.refile).find((x) => x.id === id), plan = planes[id], s = plan?.sheets[si]
      if (!g || !s) continue
      const antes = next.cortadas?.[id] ?? [], at = lasCortadas(plan, g.cortadas).get(si), h = at === undefined ? undefined : antes[at], van = lugaresHechos(s, at === undefined ? undefined : g.cortadas![at])
      // Lo que la obra ya traía cortado no se suelta desde aquí.
      const fijos = h?.deObra ? new Set(h.deAlla ?? (h.parte ? [] : h.sheet.placed.map((_, k) => k))) : undefined
      const enSuya = (j: number) => (h ? h.sheet.placed.findIndex((x) => x.x === s.placed[j].x && x.y === s.placed[j].y) : j)
      for (const { j } of js) { if (ya) van.add(j); else if (fijos?.has(enSuya(j))) deAlla = true; else van.delete(j) }
      const base: HojaCortada = h ?? { n: si, sheet: s, ids: s.placed.map((x) => g.ids[x.i]), num: numeroDe(plan, si, antes) }, { parte: _p, hechas: _h, ...entera } = base
      const nueva = van.size >= s.placed.length ? entera : { ...entera, parte: true as const, hechas: [...van].map(enSuya).sort((a, b) => a - b) }
      const mias = !van.size && !h?.deObra ? antes.filter((_, k) => k !== at) : h ? antes.map((x, k) => (k === at ? nueva : x)) : [...antes, nueva]
      next = { ...next, cortadas: { ...next.cortadas, [id]: mias } }
      const suyo = gruposDe(next, cfg.sierra, cfg.refile).find((x) => x.id === id)!
      if (guardado[id]) next = { ...next, planes: { ...next.planes, [id]: lectorDe(suyo).paraGuardar(plan) } }
    }
    if (deAlla) say('Esta hoja ya se empezó en la obra: lo que allá se cortó se queda marcado.')
    if (next === p) return undefined
    setP(next, true)
    return guarda(next)
  }
  const cortada = (id: string, si: number, ya: boolean) => { void marca((planes[id]?.sheets[si]?.placed ?? []).map((_, j) => ({ id, si, j })), ya) }

  // ── Regresar a la cotización con el acomodo ──
  const regresar = () => {
    const v = p.vuelta
    if (!v) return
    const out: SavedPlan = { at: new Date().toISOString() }, tabs = tablerosDe(v.pieces), varios = tabs.length > 1, listos: PlanSlot[] = []
    const lados = [...tabs.map((t) => ({ idx: t.idx, veta: v.veta ?? t.veta, mat: t.key, fondo: false })), { idx: v.pieces.flatMap((x, i) => (x.mdf ? [i] : [])), veta: false, mat: '', fondo: true }].map((t) => ({ ...t, idx: t.idx.filter((i) => v.pieces[i].q > 0) }))
    // Con las mismas piezas en dos tableros, primero el que se llama igual.
    const usados = new Set<string>(), tablas = tablasDe(grupos.map((x) => x.mat)), suTabla = (x: (typeof grupos)[number]) => { const y = tablas.get(x.id); return y ? tablaKey(y) : '' }
    for (const t of lados) {
      const g = [...grupos].sort((x, y) => Number(suTabla(y) === t.mat) - Number(suTabla(x) === t.mat)).find((x) => !usados.has(x.id) && esFondo(x.mat) === t.fondo && t.idx.length === x.pieces.length && t.idx.every((i, n) => { const a = v.pieces[i], y = x.pieces[n]; return Math.abs((a.fiel ? a.l : Math.max(a.l, a.a)) - y.l) < 0.05 && Math.abs((a.fiel ? a.a : Math.min(a.l, a.a)) - y.a) < 0.05 && a.q === y.q }))
      if (!g) continue
      usados.add(g.id)
      const suyo = lectorPlan(v.pieces, t.idx, g.spec, { veta: t.veta }), slot = suyo.paraGuardar(suyo.deGuardado(planes[g.id]))
      if (t.fondo) out.fondo = slot
      else listos.push({ ...slot, ...(varios && { mat: t.mat }) })
    }
    if (listos.length) out.tablero = listos[0]
    if (listos.length > 1) out.otros = listos.slice(1)
    if (out.tablero || out.fondo) putCutReturn({ volver: v.a, plan: out })
    navigate(v.a)
  }
  const cambiaronPiezas = !!p.vuelta && p.vuelta.pieces.filter((x) => x.q > 0).reduce((s, x) => s + x.q, 0) !== p.pieces.reduce((s, x) => s + x.qty, 0)

  // ── Guardar, imprimir y archivos ──
  const obra = vivas.find((j) => j.id === (obraId || p.obra))
  const guardaObra = async () => {
    if (!obra) return
    if (q !== p) return say('Se están acomodando las hojas. Vuelve a tocar en un momento.')
    // Cada pieza se va con su tablero y con cómo va en la hoja, y las hojas como se ven aquí.
    const suyas = p.pieces.filter(enLista), at = new Map(suyas.map((x, i) => [x.id, i])), tableros = grupos.filter((g) => !esFondo(g.mat)), tablas = tablasDe(tableros.map((g) => g.mat)), varios = tableros.length > 1
    const piezas = suyas.map((x): BPiece => {
      const m = p.materials.find((y) => y.id === x.materialId), { caz: _c, ...b } = aBase(p, x, m), giro = x.giro ?? (x.fijo ? 'largo' as const : undefined)
      return { ...b, ...(!b.mdf && m && (varios || m.tabla) && { mat: tablas.get(m.id) }), ...(!b.mdf && giro && { giro }), ...(((m?.veta && !b.mdf) || giro) && { fiel: true as const }) }
    })
    const hojas = grupos.map((g): HojasLista => ({ de: g.ids.map((id) => at.get(id)!), plan: planes[g.id], hoja: g.spec, cortadas: [...lasCortadas(planes[g.id], g.cortadas)].flatMap(([si, c]) => (g.cortadas![c].parte ? [] : [si])), partes: [...lasCortadas(planes[g.id], g.cortadas)].flatMap(([si, c]) => (g.cortadas![c].parte ? [{ si, hechas: [...lugaresHechos(planes[g.id].sheets[si], g.cortadas![c])], ...(p.cortadas?.[g.id]?.[c]?.deObra && { deObra: true as const }) }] : [])) }))
    try {
      // Lo que ya dejaron sus hojas pasa a la obra: allá no se guarda otra vez.
      if (!p.obra) await guarda(p)
      const suelto = p.obra ? undefined : { id: real(p.id), hojas: hojasDe(p).map((h) => { const t = tablas.get(h.k.split('|')[1]); return { k: h.k, hoja: h.hoja, ...(t && { mat: tablaKey(t) }) } }) }
      const { acomodo, igual } = await guardarLista(obra.id, piezas, { grupos: hojas, dir: p.dir, ...(!varios && { rotate: !tableros.some((g) => g.mat.veta) }), retazos: p.retazos, suelto }, shopData(obra.quote, business, obra.job, obra.title), obra.quote, business)
      setGuardada(obra.id)
      toca(p.id)
      setPRaw((x) => ({ ...x, obra: obra.id }))
      say(acomodo ? `Las piezas y las hojas quedaron en «${nombreObra(obra)}».` : igual ? `«${nombreObra(obra)}» ya tenía hojas empezadas y aquí se movieron, así que se quedó con las suyas.` : `Las piezas quedaron en «${nombreObra(obra)}». Esa obra ya tenía piezas cortadas: sus hojas empezadas se quedan como estaban y lo demás se acomoda allá.`)
    } catch { say('No se pudo guardar en la obra. Vuelve a intentar.') }
  }
  const offKey = quote.plans.map((pl) => pl.offcuts.map((o) => `${o.w}x${o.h}`).join(',')).join('|')
  const keepOffcuts = async () => {
    // Los de una obra se guardan solos al cortarla: aquí no se repiten, y la obra anota los que se guardan desde aquí.
    const suya = vivas.find((j) => j.id === (guardada || p.obra))
    const son = quote.plans.flatMap((pl) => pl.offcuts.map((o) => ({ l: o.w, a: o.h, ...(pl.material.veta && { veta: true as const }), esp: pl.material.esp, color: colorLimpio(pl.material.name) || 'Sin color', kind: (esFondo(pl.material) ? 'fondo' : 'tablero') as 'fondo' | 'tablero', from: titulo })))
    const { nuevos, ids } = await guarda(p).then(async () => guardaDeLista(business.id, suya?.id, son, p.retazos, suya ? undefined : (await despieceDe<Lista>(real(p.id)))))
    say(nuevos.length || !son.length ? `${nuevos.length === 1 ? 'Se guardó 1 retazo' : `Se guardaron ${nuevos.length} retazos`} en Mis retazos.` : 'Esos retazos ya se habían guardado en Mis retazos.')
    setKept(offKey)
    toca(p.id)
    setPRaw((x) => ({ ...x, retazos: ids }))
  }
  const file = async (text: string, name: string, type: string) => {
    const x = new File([text], name, { type })
    if (canShareFiles()) await shareFile(x, name, p.name || 'Despiece').catch(() => downloadBlob(x, name))
    else await downloadBlob(x, name)
  }
  /** Hojas y retazos van en archivos aparte: el de SketchCut solo lleva hojas de un tamaño. */
  const bajaSct = async (pl: CutQuote['plans'][number]) => {
    const list = planSct(pl, esFondo(pl.material) ? 0 : refile, `${nombre}-${pl.material.name.replace(/[^\w-]+/g, '-')}`).map((x) => new File([x.text], x.name, { type: 'application/octet-stream' }))
    let mandado = false
    if (list.length && canShareFiles()) mandado = await navigator.share({ files: list, title: p.name || 'Despiece' }).then(() => true, (e) => e instanceof DOMException && e.name === 'AbortError')
    if (!mandado) for (const x of list) await downloadBlob(x, x.name)
    if (list.length > 1) say(`Son ${list.length} archivos: ${pl.sheets ? `las hojas y ${pl.stockUsed === 1 ? '1 retazo' : `${pl.stockUsed} retazos`}, cada uno con su medida` : 'uno por retazo, con su medida'}.`)
  }
  const nombre = (p.name || 'despiece').replace(/[^\w-]+/g, '-')
  // El archivo lleva la misma letra que la lista y las hojas (solo se escribe como texto).
  const letra = (pi: number, i: number) => cods.get(quote.plans[pi].ids[i]) ?? ''
  const printPlan = () => {
    const rows = p.pieces.filter(enLista).map((x) => { const { L, A } = ladosDe(x), c = cutSize(p, x); return `<tr><td><b>${cods.get(x.id)}</b></td><td>${escHtml(x.name || 'Pieza')}</td><td>${f(L)} × ${f(A)}${p.descCanto ? `<br><small>corte ${f(c.l)} × ${f(c.a)}</small>` : ''}</td><td>${x.qty}</td><td>${escHtml(p.materials.find((m) => m.id === x.materialId)?.name ?? '')}</td><td>${escHtml(edgeText(edgeDe(x)))}${x.groove ? ' · ranura' : ''}${x.drills35 ? ` · ${x.drills35} cazoletas` : ''}${x.note ? ` · ${escHtml(x.note)}` : ''}</td><td class="chk"></td></tr>` }).join('')
    const maps = grupos.map((g) => { const plan = planes[g.id], ya = lasCortadas(plan, g.cortadas); return plan.sheets.map((s, i) => {
      const pasos = sawSteps(s, g.spec).filter((x) => x.guia > 0)
      return `<div class="hoja"><p><b>${escHtml(g.nombre)}</b> · ${nombreHoja(plan, i)} de ${plan.sheets.filter((y) => !!y.size === !!s.size).length} · ${f(s.size?.l ?? g.spec.l)} × ${f(s.size?.a ?? g.spec.a)} ${UNIT_LABEL[u]} · aprovecha ${s.usedPct} %${ya.has(i) ? (g.cortadas![ya.get(i)!].parte ? ' · ya empezada' : ' · ya cortada') : ''}</p>${sheetSvg({ material: { ...g.mat, id: `i${g.id}` }, pieces: g.pieces, layout: plan }, i, g.cods, { fmt: f, min: 36, cortada: ya.has(i) })}<ol>${pasos.map((x) => `<li>${x.tipo === 'refila' ? `Refilar ${f(x.guia)}` : `Guía <b>${f(x.guia)}</b> ${x.sentido === 'largo' ? 'a lo largo' : 'a lo ancho'}: ${[...new Set(x.piezas.map((j) => g.cods[s.placed[j].i]))].join(', ')}`}</li>`).join('')}</ol></div>` }).join('') }).join('')
    void openPrint(`Plan de corte · ${p.name || 'Despiece'}`, `<style>.chk{width:8mm}.hoja{break-inside:avoid;margin:0 0 6mm}.hoja p{margin:0 0 1mm}.hoja svg{width:100%;height:auto}.hoja ol{columns:3;font-size:11px}</style><p>${p.customer ? `Cliente: ${escHtml(p.customer)} · ` : ''}${quote.pieceCount} piezas · ${cuantasHojas}${quote.tooBigCount ? ` · ${quote.tooBigCount} ${quote.tooBigCount === 1 ? 'pieza no cabe' : 'piezas no caben'} en la hoja` : ''} · medidas en ${UNIT_LABEL[u]}${p.descCanto ? ' · canto descontado' : ''} · disco ${sierra} mm${refile ? ` · refilado ${refile} mm` : ''} · ${quote.cutM} m de corte</p><p><span style="color:#1f8a4c">▬</span> canto delgado · <span style="color:#d2691e">▬</span> canto grueso · azul = ranura y cazoletas · rayado = retazo</p><table><tr><th></th><th>Pieza</th><th>Medida (${UNIT_LABEL[u]})</th><th>Cant.</th><th>Material</th><th>Cantos y notas</th><th>✓</th></tr>${rows}</table>${maps}`)
  }
  const labels = () => {
    const una = (g: (typeof grupos)[number], i: number, hoja: string) => {
      const x = p.pieces.find((y) => y.id === g.ids[i])
      if (!x) return ''
      const { L, A } = ladosDe(x), c = cutSize(p, x)
      return `<div class="lab et"><div class="cod">${g.cods[i]}</div><div><b>${escHtml(x.name || 'Pieza')}</b><br><b>${f(L)} × ${f(A)}</b> ${UNIT_LABEL[u]}<br><small>Corte: ${f(c.l)} × ${f(c.a)}<br>${hoja} · ${escHtml(g.nombre)}${x.groove ? '<br>Ranura' : ''}${x.drills35 ? `<br>${x.drills35} cazoletas` : ''}${x.note ? `<br>${escHtml(x.note)}` : ''}</small></div>${pieceSvg({ l: c.l, a: c.a, e: edgeDe(x) })}</div>`
    }
    const todas = grupos.flatMap((g) => planes[g.id].sheets.flatMap((s, si) => s.placed.map((y) => una(g, y.i, nombreHoja(planes[g.id], si)))))
    void openPrint(`Etiquetas · ${p.name || 'Despiece'}`, `<style>.et{display:grid;grid-template-columns:auto 1fr;gap:1mm 2.5mm}.cod{font-size:34px;font-weight:800;line-height:1;min-width:12mm;text-align:center}.et svg{grid-column:1/-1;justify-self:center;height:14mm;width:auto}</style><p><small>Raya delgada = canto delgado; raya gruesa = canto grueso.</small></p><div class="grid">${todas.join('')}</div>`)
  }
  // El aviso de abajo se quita para que no tape los botones de la hoja.
  const verHojas = (id: string, si: number) => { say(''); setVisor({ id, si }) }
  const dibujos = useMemo(() => tarjetas.map(({ g, plan, ya, svgs }) => (
                <div key={g.id} className="cut-plan">
                  {grupos.length > 1 && <strong>{g.nombre}</strong>}
                  {plan.tooBig.length > 0 && <p className="note-box bad">No {plan.tooBig.length === 1 ? 'cabe' : 'caben'} en la hoja: {plan.tooBig.map((i) => `${g.cods[i]} (${f(g.pieces[i].l)} × ${f(g.pieces[i].a)})`).join(', ')}. La hoja útil mide {f(g.spec.l - 2 * g.spec.refile)} × {f(g.spec.a - 2 * g.spec.refile)} {UNIT_LABEL[u]}{g.opts.veta ? ' y con veta las piezas no se giran' : ''}.</p>}
                  {svgs.map((html, si) => (
                    <button key={si} type="button" className="hoja-tarjeta" aria-label={`Ver en grande: ${nombreHoja(plan, si)}, ${plan.sheets[si].placed.length} piezas`} onClick={() => verHojas(g.id, si)}>
                      <span className="hoja-nombre"><strong>{nombreHoja(plan, si)}</strong> <small className="muted">{plan.sheets[si].usedPct} % · {plan.sheets[si].placed.length} {plan.sheets[si].placed.length === 1 ? 'pieza' : 'piezas'}</small>{ya.has(si) && <span className="hoja-ya"><Lock aria-hidden /> {g.cortadas![ya.get(si)!].parte ? 'Empezada' : 'Cortada'}</span>}</span>
                      <span dangerouslySetInnerHTML={{ __html: html }} />
                    </button>
                  ))}
                </div>
              )), [tarjetas, f, u, grupos.length])
  const vacia = !quote.pieceCount

  // ── Cortar paso a paso: lo mismo que en una obra, con las hojas de aquí ──
  const guia = useMemo(() => {
    const tablas = tablasDe(grupos.map((g) => g.mat))
    return hojasSueltas(grupos.map((g) => ({ id: g.id, pieces: g.pieces, cods: g.cods, spec: g.spec, plan: planes[g.id], mat: tablas.get(g.id) ?? tablaDe(g.mat), veta: !!g.mat.veta && !esFondo(g.mat), fondo: esFondo(g.mat) })))
  }, [grupos, planes])
  const vivos = useMemo(() => new Map(gruposDe(p, cfg.sierra, cfg.refile).map((g) => { const plan = planes[g.id], ya = plan && lasCortadas(plan, g.cortadas); return [g.id, plan ? plan.sheets.map((s, si) => lugaresHechos(s, g.cortadas?.[ya!.get(si) ?? -1])) : []] })), [p, planes, cfg.sierra, cfg.refile])
  const yaNo = (no: number) => { const x = guia.lugar.get(no); return !!x && !!vivos.get(x.id)?.[x.si]?.has(x.j) }
  const lleva = [...guia.lugar.keys()].filter(yaNo).length, todas = guia.lugar.size, listas = guia.sheets.filter((s) => s.steps.every((x) => yaNo(x.no))).length
  const acomodando = buscando || q.pieces !== p.pieces || q.materials !== p.materials
  const abreGuia = (id?: string, si = 0) => { say(''); let n = 0; for (const g of grupos) { if (g.id === id) break; n += planes[g.id].sheets.length } setGuiado(id ? n + si : Math.max(0, guia.sheets.findIndex((s) => s.steps.some((x) => !yaNo(x.no))))) }
  const ligada = p.obra ? jobs?.find((j) => j.id === p.obra) : undefined

  if (mis) return (
    <>
      <MisDespieces items={saved ?? []} abierto={real(p.id)} timezone={business.timezone} onCerrar={() => setMis(false)} onAbrir={abreGuardado}
        onNombre={(d, name) => void suelta().then(() => renombraDespiece(d.id, name)).catch(() => say('No se pudo cambiar el nombre.'))}
        onCopia={(d) => void duplicaDespiece(business.id, d).then(() => say(`Listo, se hizo una copia de «${d.name || 'Sin nombre'}».`), () => say('No se pudo copiar.'))}
        onBorra={(d) => void borra(d).catch(() => say('No se pudo borrar.'))} onNuevo={empieza} />
      {toast}
    </>
  )

  return (
    <>
      {p.vuelta && <div className="corte-vuelta">
        <button type="button" className="btn ghost" onClick={regresar}><ArrowLeft aria-hidden /> Regresar a la cotización</button>
        <small className="muted">{cambiaronPiezas ? 'Cambiaste piezas aquí: la cotización se queda con las suyas.' : 'Se lleva este acomodo.'}</small>
      </div>}
      <div className="despiece-top">
        <h1>Despiece</h1>
        <span className="quick">
          <button type="button" className="btn ghost small" onClick={() => { void suelta(); say(''); setMis(true); window.scrollTo({ top: 0 }) }}>Mis despieces{saved?.length ? ` (${saved.length})` : ''}</button>
          <button type="button" className="btn primary small" onClick={empieza}><Plus size={16} aria-hidden /> Nuevo</button>
        </span>
      </div>
      {p.pieces.length > 0 && <div className="despiece-nombre">
        <input aria-label="Nombre del despiece" value={p.name} placeholder={titulo} onChange={(e) => setP({ ...p, name: e.target.value })} />
        <small className={sinGuardar ? 'despiece-error' : 'muted'} role="status">{sinGuardar ? 'No se pudo guardar en este teléfono. Se intenta otra vez con el siguiente cambio.' : ligada ? <>Es de la obra <Link to={`/taller/${ligada.id}`}>{nombreObra(ligada)}</Link>. Lo que cambies aquí pasa allá con «Guardar en la obra».</> : p.obra ? 'Se guarda solo.' : 'Se guarda solo en «Mis despieces». No necesita obra.'}</small>
      </div>}

      {p.falta && <p className="note-box warn" role="note">{p.falta} <button type="button" className="link-btn" onClick={() => setP({ ...p, falta: undefined })}>Ya quedó</button></p>}

      <div className="cortes-fijo" role="status" aria-label="Resumen del corte">
        {vacia ? <span className="muted">Agrega piezas y aquí salen tus hojas.</span> : <>
          <span className="cortes-suma"><strong className="num">{cuantasHojas} · {usado} % · {money(quote.totalCents)}</strong><small className="muted">{buscando || q.pieces !== p.pieces ? 'Buscando un acomodo mejor…' : `${quote.pieceCount} ${quote.pieceCount === 1 ? 'pieza' : 'piezas'} · ${quote.cutCount} ${quote.cutCount === 1 ? 'corte' : 'cortes'}`}</small></span>
          <button type="button" className="btn ghost small" onClick={() => verHojas(grupos[0].id, 0)}>Ver hojas</button>
        </>}
      </div>

      <div className="cortes">
        <div className="cortes-lista">
          <section className="card form" ref={captura}>
            <div className="row-between"><h2>Agrega tus piezas</h2>
              <select className="corte-unidad" aria-label="Unidad de las medidas" value={u} onChange={(e) => setP({ ...p, unit: e.target.value as Unit })}><option value="mm">mm</option><option value="cm">cm</option><option value="in">pulgadas</option></select>
            </div>
            {p.materials.length > 1 && <label>Van en<select value={matDe.id} onChange={(e) => setMatNueva(e.target.value)}>{p.materials.map((m) => <option key={m.id} value={m.id}>{m.name} {m.esp} mm</option>)}</select></label>}
            {porEntrar
              ? <VistaPrevia titulo={`${porEntrar.titulo}: ${porEntrar.filas.reduce((s, x) => s + x.q, 0)} piezas.`} filas={porEntrar.filas} malas={porEntrar.malas} unidad={u} onAgregar={revisado} onCancelar={() => setPorEntrar(undefined)} />
              : <Captura unidad={u} veta={matDe.veta} materiales={p.materials.map((m) => m.name).join('\n')} actual={matDe.name} pendiente={pendiente} onAgregar={entra} />}
            <details className="mini-fold"><summary>Traer de una obra, un mueble o un archivo</summary>
              <div className="corte-traer">
                {(vivas.length > 0 || openQuotes.length > 0) && <label>Una obra o cotización<select value="" onChange={(e) => fromJob(e.target.value)}><option value="">Elige…</option>
                  {vivas.length > 0 && <optgroup label="Obras">{vivas.map((j) => <option key={j.id} value={j.id}>{obraYFolio(j)}</option>)}</optgroup>}
                  {openQuotes.length > 0 && <optgroup label="Cotizaciones">{openQuotes.map((x) => <option key={x.id} value={x.id}>#{x.number} · {x.title || 'Sin título'}</option>)}</optgroup>}
                </select></label>}
                <label>Un mueble de medida estándar<select value="" onChange={(e) => fromProduct(e.target.value)}><option value="">Elige…</option>{opciones}</select></label>
                <label className="btn ghost">Abrir archivo (SketchCut, Excel en CSV o texto)<input type="file" accept=".sct,.csv,.txt,.tsv,text/plain,text/csv,*/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; void leeArchivo(x) }} /></label>
              </div>
            </details>
          </section>

          {(p.pieces.length > 0 || past.length > 0) && <section className="card form">
            <div className="row-between"><h2>Piezas <small className="muted">· {p.pieces.reduce((s, x) => s + (enLista(x) ? x.qty : 0), 0)}</small></h2>
              <button type="button" className="btn ghost small" disabled={!past.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
            </div>
            <ul className="corte-filas">
              {p.pieces.map((x) => <Fila key={x.id} x={x} cod={cods.get(x.id) ?? '·'} abierta={open === x.id} marcada={sel === x.id} u={u} mats={p.materials} hace={hace} />)}
            </ul>
          </section>}

          <details className="card form fold-card">
            <summary><h2>Material y sierra <small className="muted">· {p.materials.map((m) => `${m.name} ${m.esp} mm`).join(', ')}</small></h2></summary>
            {p.materials.map((m) => (
              <div key={m.id} className="cut-mat">
                <label><small>Material</small><input value={m.name} onChange={(e) => setMat(m.id, { name: e.target.value })} /></label>
                <div className="cut-mat-nums">
                  <label><small>Grosor</small><NumField value={m.esp} decimals min={2} max={40} unit="mm" onCommit={(n) => setMat(m.id, { esp: n })} /></label>
                  <label><small>Hoja largo</small>{len(m.l, (l) => setMat(m.id, { l }), { min: 100 })}</label>
                  <label><small>Hoja ancho</small>{len(m.a, (a) => setMat(m.id, { a }), { min: 100 })}</label>
                  <label><small>Precio hoja</small><NumField value={m.price} decimals min={0} max={100000} onCommit={(n) => setMat(m.id, { price: n })} /></label>
                </div>
                <div className="row-between">
                  <label className="check"><input type="checkbox" checked={m.veta} onChange={(e) => setMat(m.id, { veta: e.target.checked })} /><span>Con veta (las piezas no se giran)</span></label>
                  {p.materials.length > 1 && !p.cortadas?.[m.id]?.length && <button type="button" className="link danger-link" onClick={() => setP({ ...p, materials: p.materials.filter((x) => x.id !== m.id), pieces: p.pieces.map((x) => (x.materialId === m.id ? { ...x, materialId: p.materials.find((y) => y.id !== m.id)!.id } : x)) }, true)}>Quitar</button>}
                </div>
                <details className="mini-fold"><summary>Retazos u hojas que ya tienes{m.stock?.length ? ` (${m.stock.reduce((a, s) => a + s.q, 0)})` : ''}</summary>
                  <small className="muted">Se llenan primero. No se cobra el tablero, su corte sí. Medidas en {UNIT_LABEL[u]}{m.veta ? '; el largo es por donde corre la veta' : ''}.</small>
                  {m.veta && (m.stock ?? []).map((s, i) => s.duda && <VetaRetazo key={`v${i}`} medida={`${f(s.l)} × ${f(s.a)} ${UNIT_LABEL[u]}`} onResponde={(x) => { const { duda: _d, veta: _v, ...dicho } = conSuVeta(s, x); setStock(m.id, m.stock!.map((y, j) => (j === i ? dicho : y))); if (s.de) void setOffcutVeta(business.id, s.de, x).catch(() => {}) }} />)}
                  {(m.stock ?? []).map((s, i) => (
                    <div key={i} className="cut-stock">
                      <label><small>Largo</small>{len(s.l, (l) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, l, de: undefined } : y))), { empty: true })}</label>
                      <label><small>Ancho</small>{len(s.a, (a) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, a, de: undefined } : y))), { empty: true })}</label>
                      <label><small>Cuántos</small><NumField value={s.q || undefined} min={0} max={99} placeholder="0" onCommit={(n) => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, q: n } : y)))} onClear={() => setStock(m.id, m.stock!.map((y, j) => (j === i ? { ...y, q: 0 } : y)))} /></label>
                      <button type="button" className="icon-btn" aria-label="Quitar retazo" onClick={() => setStock(m.id, m.stock!.filter((_, j) => j !== i))}><X aria-hidden /></button>
                    </div>
                  ))}
                  <div className="chips wrap">
                    <button type="button" className="chip" onClick={() => setStock(m.id, [...(m.stock ?? []), { l: 0, a: 0, q: 1 }])}><Plus size={14} aria-hidden /> Retazo</button>
                    {deRetacera(m).length > 0 && <button type="button" className="chip" onClick={() => { const mine = deRetacera(m); setStock(m.id, [...(m.stock ?? []), ...mine.map((o): StockSheet => ({ l: o.l, a: o.a, q: 1, de: o.id, ...(!sabeVeta(o) && { duda: true }) }))]); say(`Se trajeron ${mine.length} retazos de ${m.esp} mm de tu retacera. Quita los que no sean de este color.`) }}>Traer de mi retacera ({deRetacera(m).length})</button>}
                  </div>
                </details>
              </div>
            ))}
            <div className="chips wrap">
              <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, newMaterial(cfg, 'Otro color')] }, true)}><Plus size={14} aria-hidden /> Material</button>
              <button type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, fondoNuevo(cfg)] }, true)}><Plus size={14} aria-hidden /> Fondo 3 mm</button>
              {shopMats.map((sm) => <button key={sm.id} type="button" className="chip" onClick={() => setP({ ...p, materials: [...p.materials, { ...newMaterial(cfg, sm.name), esp: parseFloat(sm.name.match(/(\d+)\s*mm/)?.[1] ?? '') || cfg.esp, price: (bestPrice(sm)?.priceCents ?? 0) / 100 || cfg.hoja }] }, true)}><Plus size={14} aria-hidden /> {sm.name}</button>)}
            </div>
            <div className="two">
              <label>Grueso del disco<NumField value={sierra} decimals min={0} max={10} unit="mm" onCommit={(n) => general({ sierra: n })} /></label>
              <label>Refilado de orilla<NumField value={refile} decimals min={0} max={50} unit="mm" onCommit={(n) => general({ refile: n })} /></label>
            </div>
            <label className="check"><input type="checkbox" checked={!!p.descCanto} onChange={(e) => general({ descCanto: e.target.checked })} /><span>Descontar el grueso del canto (la medida que pones es la pieza ya con canto)</span></label>
            {p.descCanto && <div className="two">
              <label>Canto delgado<NumField decimals value={p.cantoDmm ?? 0.5} min={0} max={5} unit="mm" onCommit={(n) => general({ cantoDmm: n })} /></label>
              <label>Canto grueso<NumField decimals value={p.cantoGmm ?? 2} min={0} max={5} unit="mm" onCommit={(n) => general({ cantoGmm: n })} /></label>
            </div>}
          </details>
        </div>

        <div className="cortes-hojas">
          <section className="card form">
            <h2>Hojas{listas ? <small className="muted"> · {listas} de {guia.sheets.length} {guia.sheets.length === 1 ? 'cortada' : 'cortadas'}</small> : ''}</h2>
            {vacia ? <p className="muted">Pon tus piezas y aquí ves cómo van acomodadas.</p> : <>
              <EligeAcomodo goal={p.goal} mode={p.dir} onChange={(o) => setP({ ...p, goal: o.goal, dir: o.mode }, true)} />
              {grupos.filter((g) => planes[g.id].aMano).map((g) => <p key={g.id} className="hojas-a-mano"><span className="hoja-mano">A mano</span> <button type="button" className="link-btn" onClick={() => volverApp(g.id)}>Volver al acomodo de la app{grupos.length > 1 ? ` · ${g.nombre}` : ''}</button></p>)}
              {noAhorran.map((g) => <div key={g.id} className="note-box warn" role="note"><span>Tus retazos{grupos.length > 1 ? ` de ${g.nombre}` : ''} no te ahorran hojas: sin ellos también {cuantas(planes[g.id]).hojas === 1 ? 'sale 1' : `salen ${cuantas(planes[g.id]).hojas}`}, y cada retazo cobra su corte.</span> <button type="button" className="btn ghost small" onClick={() => { const antes = p; setP({ ...p, materials: p.materials.map((x) => (x.id === g.id ? { ...x, stock: undefined } : x)) }, true); say('Sin retazos.', () => vuelve(antes)) }}>No usarlos</button></div>)}
              {todas > 0 && <div className="despiece-corta">
                {lleva > 0 && <span className="wm-bar" role="img" aria-label={`${lleva} de ${todas} piezas cortadas`}><i style={{ width: `${(lleva / todas) * 100}%` }} /></span>}
                <button type="button" className={`btn ${lleva >= todas ? 'ghost' : 'primary'}`} disabled={acomodando} onClick={() => abreGuia()}>{acomodando ? 'Acomodando las hojas…' : lleva >= todas ? 'Todo cortado: ver los cortes' : lleva ? `Seguir cortando · ${lleva} de ${todas}` : 'Empezar a cortar'}</button>
              </div>}
              {dibujos}
              <small className="muted cut-legend"><i className="ley-d" /> canto delgado <i className="ley-g" /> canto grueso <i className="hatch" /> retazo</small>
              {quote.plans.some((pl) => pl.offcuts.length > 0) && <small className="muted">Retazos que sirven: {quote.plans.flatMap((pl) => pl.offcuts).slice(0, 5).map((o) => `${f(o.w)} × ${f(o.h)}`).join(', ')}.</small>}
              <div className="quick">
                <button type="button" className="btn ghost" onClick={printPlan}>Imprimir plan</button>
                <button type="button" className="btn ghost" onClick={labels}>Imprimir etiquetas</button>
                {quote.plans.some((pl) => pl.offcuts.length > 0) && <button type="button" className="btn ghost" disabled={kept === offKey} onClick={() => void keepOffcuts()}>{kept === offKey ? 'Retazos guardados' : 'Guardar retazos'}</button>}
              </div>
            </>}
          </section>

          {!vacia && <>
            {!vivas.length && <p className="muted despiece-obra">Si después se vuelve obra, aquí mismo la pasas con sus hojas y lo que ya cortaste.</p>}
            {vivas.length > 0 && <section className="card form">
              <h2>Guardar en la obra</h2>
              {!p.obra && <small className="muted">Solo si es de una obra. Se lleva las piezas, las hojas como las ves y lo que ya cortaste.</small>}
              <label>Obra<select value={obra?.id ?? ''} onChange={(e) => { setObraId(e.target.value); setGuardada('') }}><option value="">Elige…</option>{vivas.map((j) => <option key={j.id} value={j.id}>{obraYFolio(j)}</option>)}</select></label>
              {obra && <small className="muted">Estas piezas se quedan en lugar de las que tiene esa obra.{hasMarks(obra.job) ? ' Las que no cambian conservan su palomita.' : ''}</small>}
              <button type="button" className="btn ghost" disabled={!obra} onClick={() => void guardaObra()}>Guardar en la obra</button>
              {obra && guardada === obra.id && <button type="button" className="link" onClick={() => navigate(`/taller/${obra.id}`)}>Ver la obra en el taller</button>}
            </section>}

            <details className="card form fold-card">
              <summary><h2>Cuánto cuesta <small className="muted">· {money(quote.totalCents)}</small></h2></summary>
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
              <details className="mini-fold">
                <summary>Precios de tu proveedor</summary>
                <div className="two">
                  {([['corteHoja', 'Corte, por hoja'], ['corteM', 'Corte, por metro de sierra'], ['canteadoD', 'Canteado delgado, por m'], ['canteadoG', 'Canteado grueso, por m'], ['perforacion', 'Perforación, c/u'], ['ranuraM', 'Ranura, por m'], ['cantoD', 'Canto delgado, por m'], ['cantoG', 'Canto grueso, por m']] as [keyof CutPrices, string][]).map(([k, l]) => <label key={k}>{l} ($)<NumField value={prices[k] ?? 0} decimals min={0} max={100000} onCommit={(n) => setPrices({ ...prices, [k]: n })} /></label>)}
                </div>
                <button type="button" className="btn ghost small" onClick={() => void saveCutPrices(business.id, prices).then(() => say('Precios guardados.'))}>Guardar precios</button>
              </details>
            </details>
          </>}

          {!vacia && <details className="card form fold-card">
            <summary><h2>Mandar al proveedor</h2></summary>
            <div className="two">
              <label>Cliente<input value={p.customer} onChange={(e) => setP({ ...p, customer: e.target.value })} /></label>
            </div>
            <div className="quick">
              <a className="btn sale" href={whatsappLink(orderText(p, quote, business.name))} target="_blank" rel="noopener noreferrer">Pedir por WhatsApp</a>
              {quote.plans.map((pl) => <button key={pl.material.id} type="button" className="btn ghost" onClick={() => void bajaSct(pl)}>Archivo SketchCut{quote.plans.length > 1 ? ` · ${pl.material.name}` : ''}</button>)}
              <button type="button" className="btn ghost" onClick={() => void file(projectCsv(p), `${nombre}.csv`, 'text/csv')}>Lista en Excel (CSV)</button>
              <button type="button" className="btn ghost" onClick={() => void file(cortecloudJson(p), `${nombre}.json`, 'application/json')}>Archivo para Cortecloud</button>
              <button type="button" className="btn ghost" onClick={() => void file(planDxf(quote, letra), `${nombre}.dxf`, 'application/dxf')}>Plan en DXF (CAD / CNC)</button>
              <button type="button" className="btn ghost" onClick={() => void file(planLightburn(quote, letra), `${nombre}-laser.svg`, 'image/svg+xml')}>Para láser (LightBurn)</button>
            </div>
            <small className="muted">El archivo para Cortecloud se sube en «Importar» de tu proveedor. La primera vez revisa en su pantalla que los cantos y las perforaciones hayan quedado bien.</small>
          </details>}
        </div>
      </div>
      {visor && <VisorHojas titulo="Hojas" grupos={grupos} planes={planes} buscando={buscando} inicio={visor} fmt={f} unidad={UNIT_LABEL[u]} onCortada={cortada} onPieza={(id, si, j, ya) => { void marca([{ id, si, j }], ya) }} onPasos={(id, si) => { setVisor(undefined); abreGuia(id, si) }} onMano={aMano} onVolver={volverApp} onClose={() => setVisor(undefined)} />}
      {guiado !== undefined && guia.sheets.length > 0 && <PasoAPaso id={p.id} sheets={guia.sheets} start={guiado} suelto fmt={f} unidad={UNIT_LABEL[u]} isCut={yaNo} marca={(nos, ya) => marca(nos.flatMap((n) => guia.lugar.get(n) ?? []), ya)} fin={p.obra ? 'Toca «Guardar en la obra» para que allá también quede.' : 'Tu despiece quedó guardado con todo marcado.'} onClose={() => setGuiado(undefined)} />}
      {toast}
    </>
  )
}
