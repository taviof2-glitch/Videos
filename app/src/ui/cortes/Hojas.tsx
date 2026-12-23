import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronLeft, ChevronRight, Lock, Move, Scissors, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { edgeText, type BPiece, type Sheet, type SheetSpec } from '../../data/bases'
import { hojaDe, lectorPlan } from '../../data/cutlist'
import { pieceCodes, slotsPara, soloSlot, type PlanMode, type PlanOpts, type SavedPlan, type SheetPlan } from '../../data/sheetPlan'
import { avisoSobrantes, oyeSobrantes } from '../../data/avisoSobrantes'
import { sheetSvg } from '../sheetSvg'
import SobrantesAviso from '../SobrantesAviso'
import { useAtras } from '../useAtras'
import { aLaVista, BarraMover, conLugares, firma, lugaresEn, lugarTocado, noGira, poner, type Lugar, type Movida } from './Editor'
import Pasos from './Pasos'

export type HojasProps = { pieces: BPiece[]; sheet: SheetSpec; fondo?: SheetSpec; opts?: PlanOpts; plan?: SavedPlan; editable?: boolean; onPlan: (p: SavedPlan) => void; onClose?: () => void; titulo: string }

/** Un material con sus piezas (`idx`: cuáles de la lista son suyas), su hoja y cómo se acomoda. */
export type Grupo = { id: string; nombre: string; pieces: (BPiece & { caz?: number })[]; idx: number[]; spec: SheetSpec; opts: PlanOpts; cods: string[]; /** Hojas que ya se cortaron: no se mueven. */ cortadas?: Cortada[] }
export type Cortada = { /** Su lugar entre las hojas. */ n: number; sheet: Sheet; /** Se empezó y todavía le faltan piezas. */ parte?: true; /** Si va a medias, qué lugares de `sheet` ya se cortaron. */ hechas?: number[] }
export type Slot = { sig: string; plan: SheetPlan }

/** Hojas enteras y retazos: los retazos no se cuentan como hojas. */
export const cuantas = (p: Pick<SheetPlan, 'sheets'>) => { const retazos = p.sheets.filter((s) => s.size).length; return { hojas: p.sheets.length - retazos, retazos } }
/** Lo que se dice al mover una pieza, si cambió el número de hojas o de retazos. */
export const cambioDeHojas = (antes: { hojas: number; retazos: number }, hay: { hojas: number; retazos: number }) => {
  if (antes.hojas === hay.hojas && antes.retazos === hay.retazos) return ''
  const h = hay.hojas === 1 ? '1 hoja' : `${hay.hojas} hojas`, r = hay.retazos ? `${hay.hojas ? ' y ' : ''}${hay.retazos === 1 ? '1 retazo' : `${hay.retazos} retazos`}` : '', d = hay.hojas - antes.hojas
  return ` Ahora ${hay.hojas + hay.retazos === 1 ? 'es' : 'son'} ${hay.hojas ? h : ''}${r}${d === -1 ? ', una hoja menos' : d === 1 ? ', una hoja más' : ''}.`
}
export const lectorDe = (g: Grupo) => lectorPlan(g.pieces, g.idx, g.spec, { ...g.opts, ...(g.cortadas?.length && { fijas: g.cortadas.map((c) => c.sheet) }) })
const huella = (s: Sheet) => s.placed.map((p) => [p.i, p.x, p.y, p.w, p.h].join(',')).sort().join(';')

/** Qué hojas del acomodo son las ya cortadas: lugar de la hoja → lugar en `cortadas`. Con dos hojas iguales, la de su número. */
export function lasCortadas(plan: Pick<SheetPlan, 'sheets'>, cortadas: Cortada[] = []): Map<number, number> {
  const out = new Map<number, number>()
  if (!cortadas.length) return out
  const todas = plan.sheets.map(huella)
  for (const [c, x] of cortadas.entries()) {
    const k = huella(x.sheet), si = todas[x.n] === k && !out.has(x.n) ? x.n : todas.findIndex((t, i) => t === k && !out.has(i))
    if (si >= 0) out.set(si, c)
  }
  return out
}
/** Qué lugares de la hoja, como se ve ahora, ya están cortados. */
export function lugaresHechos(s: Sheet, c?: Cortada): Set<number> {
  if (!c) return new Set()
  const hechas = c.parte ? (c.hechas ?? []).map((k) => c.sheet.placed[k]) : c.sheet.placed
  return new Set(s.placed.flatMap((p, j) => (hechas.some((h) => h && h.i === p.i && h.x === p.x && h.y === p.y) ? [j] : [])))
}
/** Las hojas ya cortadas se quedan en su número: la hoja 3 sigue siendo la 3 aunque se acomoden otras piezas. */
export function enSuLugar(plan: SheetPlan, cortadas: Cortada[] = []): SheetPlan {
  if (!cortadas.length) return plan
  const ya = lasCortadas(plan, cortadas), orden = plan.sheets.map((_, i) => i).filter((i) => !ya.has(i))
  for (const [i, c] of [...ya].sort((a, b) => cortadas[a[1]].n - cortadas[b[1]].n)) orden.splice(Math.min(cortadas[c].n, orden.length), 0, i)
  return { ...plan, sheets: orden.map((i) => plan.sheets[i]), cuts: plan.cuts.length === plan.sheets.length ? orden.map((i) => plan.cuts[i]) : plan.cuts }
}

/** «Hoja 2» o «Retazo 1»: los retazos propios se cuentan aparte. */
export function nombreHoja(plan: Pick<SheetPlan, 'sheets'>, si: number): string {
  const r = !!plan.sheets[si]?.size
  return `${r ? 'Retazo' : 'Hoja'} ${plan.sheets.slice(0, si + 1).filter((s) => !!s.size === r).length}`
}

/**
 * El acomodo de cada material: enseña al momento el guardado, el ya buscado o uno rápido, y busca uno mejor sin detener la
 * pantalla. Con uno guardado de estas mismas piezas no vuelve a buscar.
 */
export function useAcomodo(grupos: Grupo[], guardado: Record<string, Slot | undefined>, onSlot: (id: string, s: Slot) => void): { planes: Record<string, SheetPlan>; buscando: boolean } {
  const lectores = useMemo(() => grupos.map((g) => ({ g, lector: lectorDe(g) })), [grupos])
  const [previo, setPrevio] = useState(guardado)
  // El mismo contenido cuenta como lo mismo, aunque llegue en otro objeto.
  const igual = grupos.every((g) => previo[g.id] === guardado[g.id])
  if (!igual) setPrevio(guardado)
  const usa = igual ? previo : guardado
  const planes = useMemo(() => Object.fromEntries(lectores.map(({ g, lector }) => [g.id, enSuLugar(lector(soloSlot(usa[g.id])), g.cortadas)])), [lectores, usa])
  const falta = lectores.find(({ g, lector }) => !lector.guardado(soloSlot(guardado[g.id])))
  const clave = falta ? `${falta.g.id} ${falta.lector.huella()}` : ''
  const ahora = useRef({ falta, onSlot })
  useEffect(() => { ahora.current = { falta, onSlot } })
  useEffect(() => {
    if (!clave) return
    const alto = new AbortController()
    // Un respiro: mientras se siguen agregando piezas no se empieza a buscar.
    const t = setTimeout(() => {
      const x = ahora.current.falta
      if (!x) return
      const listo = (p: SheetPlan) => { if (!alto.signal.aborted) ahora.current.onSlot(x.g.id, x.lector.paraGuardar(enSuLugar(p, x.g.cortadas))) }
      void x.lector.mejora(undefined, alto.signal).then(listo, () => listo(x.lector()))
    }, 300)
    return () => { clearTimeout(t); alto.abort() }
  }, [clave])
  return { planes, buscando: !!clave }
}

/** Lo único que se escoge a la vista: menos hojas o más fácil de cortar. Las tiras van en Opciones. */
export function EligeAcomodo({ goal = 'hojas', mode = 'auto', onChange }: { goal?: PlanOpts['goal']; mode?: PlanMode; onChange: (o: { goal: 'hojas' | 'cortes'; mode: 'auto' | 'largo' | 'ancho' }) => void }) {
  const m = mode === 'mixto' ? 'auto' : mode
  return (
    <div className="elige-acomodo">
      <div className="seg" role="group" aria-label="Cómo acomodar">
        {([['hojas', 'Menos hojas'], ['cortes', 'Más fácil de cortar']] as const).map(([k, n]) => <button key={k} type="button" className={goal === k ? 'on' : ''} aria-pressed={goal === k} onClick={() => onChange({ goal: k, mode: m })}>{n}</button>)}
      </div>
      <details className="mini-fold"><summary>Opciones</summary>
        <div className="chips wrap" role="group" aria-label="Sentido de las tiras">
          {([['auto', 'Tiras combinadas'], ['largo', 'Tiras a lo largo'], ['ancho', 'Tiras a lo ancho']] as const).map(([k, n]) => <button key={k} type="button" className={`chip ${m === k ? 'on' : ''}`} aria-pressed={m === k} onClick={() => onChange({ goal, mode: k })}>{n}</button>)}
        </div>
      </details>
    </div>
  )
}

const ZOOMS = [1, 1.7, 2.6, 4]
const MAX_ZOOM = 5
/** El tamaño de la ventana, para saber cuántos milímetros tapa una letra que se lea. */
function useVentana() {
  const [v, setV] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => { const f = () => setV({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return v
}

export type VisorProps = {
  titulo: string; grupos: Grupo[]; planes: Record<string, SheetPlan>; buscando?: boolean
  /** Con qué hoja abre. */ inicio?: { id: string; si: number }
  fmt?: (mm: number) => string; unidad?: string
  /** Marca o desmarca una hoja como ya cortada. Sin esto no sale el botón. */ onCortada?: (id: string, si: number, ya: boolean) => void
  /** Marca o desmarca una sola pieza de la hoja (`j`: su lugar). Sin esto no sale el botón. */ onPieza?: (id: string, si: number, j: number, ya: boolean) => void
  /** Abre los cortes guiados en esa hoja, en lugar del orden de cortes de aquí. */ onPasos?: (id: string, si: number) => void
  /** Sin el botón de los cortes (cuando no se sabe el grueso del disco). */ sinPasos?: boolean
  /** El acomodo con una pieza movida a mano (o el de antes, al deshacer). Sin esto las piezas no se mueven. */ onMano?: (id: string, plan: SheetPlan) => void
  /** Olvida lo movido a mano y vuelve a buscar. */ onVolver?: (id: string) => void
  onClose?: () => void; pie?: ReactNode
}

/** Las hojas a pantalla completa: de pie en el teléfono, se pasa de una a otra con el dedo y se acercan. */
export function VisorHojas({ titulo, grupos, planes, buscando, inicio, fmt = (mm) => String(Math.round(mm * 10) / 10), unidad = 'mm', onCortada, onPieza, onPasos, sinPasos, onMano, onVolver, onClose, pie }: VisorProps) {
  const todas = useMemo(() => grupos.flatMap((g) => { const plan = planes[g.id], ya = plan && lasCortadas(plan, g.cortadas); return (plan?.sheets ?? []).map((s, si) => ({ g, si, s, plan, ya: ya.has(si), parte: !!g.cortadas?.[ya.get(si) ?? -1]?.parte, hechas: lugaresHechos(s, g.cortadas?.[ya.get(si) ?? -1]) })) }), [grupos, planes])
  const [quiere, setAt] = useState(() => Math.max(0, inicio ? todas.findIndex((t) => t.g.id === inicio.id && t.si === inicio.si) : 0))
  const [zoom, setZoom] = useState(1)
  const [pasos, setPasos] = useState(false)
  const [sel, setSel] = useState<{ id: string; i: number; j: number }>()
  const [movida, setMovida] = useState<Movida & { id: string; firma: string }>()
  const [aviso, setAviso] = useState<{ t: string; mal?: boolean }>()
  // Cómo estaba antes de cada movimiento. `sig`: solo sirve con las mismas piezas, opciones y hojas cortadas.
  const [pila, setPila] = useState<{ id: string; sig: string; plan: SheetPlan }[]>([])
  const [salto, setSalto] = useState(0)
  const tira = useRef<HTMLDivElement>(null), dedos = useRef<{ d: number; z: number }>(undefined), toque = useRef(0), aqui = useRef(quiere), enfoca = useRef(''), yendo = useRef(false)
  const { w, h } = useVentana()
  const parada = h > w, at = Math.min(quiere, Math.max(0, todas.length - 1)), hoja = todas[at]

  // Si el acomodo cambió por otro lado, lo que se iba a mover ya no está en el mismo lugar.
  const planM = movida && planes[movida.id], firmaM = useMemo(() => planM && firma(planM), [planM])
  const mov = movida && firmaM === movida.firma ? movida : undefined, gm = mov && grupos.find((g) => g.id === mov.id)
  const lugares = useMemo(() => new Map<number, Lugar[]>(mov && gm && planM ? planM.sheets.map((_, si) => [si, lugaresEn(gm, planM, mov, si)]) : []), [mov, gm, planM])
  const delMov = !!mov && hoja?.g.id === mov.id

  const hayAqui = (delMov && lugares.get(hoja.si)) || [], girada = hayAqui[0]?.girar ?? !!mov?.girar
  const dejar = (tecla = false) => { if (tecla && mov) enfoca.current = `.hojas-una [data-j="${mov.j}"]`; setMovida(undefined); setAviso(undefined) }
  const ir = (n: number, suave = true) => { const to = Math.min(todas.length - 1, Math.max(0, n)); aqui.current = to; yendo.current = suave; setAt(to); setZoom(1); setAviso(undefined); if (!mov) setSel(undefined); tira.current?.scrollTo({ left: to * tira.current.clientWidth, behavior: suave ? 'smooth' : 'instant' }) }
  // Al abrir, al regresar de los pasos o al girar el teléfono, la tira se para en la hoja que toca.
  useEffect(() => { if (!pasos) tira.current?.scrollTo({ left: aqui.current * tira.current.clientWidth, behavior: 'instant' }) }, [pasos, w, salto])
  // Con el teclado, el foco sigue a la pieza aunque el dibujo se haya vuelto a hacer.
  useEffect(() => { if (!enfoca.current) return; const x = [...document.querySelectorAll<HTMLElement>(enfoca.current)].find((e) => !e.closest('[aria-hidden=true]')); enfoca.current = ''; x?.focus({ preventScroll: true }) })
  // Lo de atrás no se alcanza con el teclado ni con el lector de pantalla mientras están abiertas.
  // Al cerrar, el foco regresa al botón que las abrió.
  const [de] = useState(() => document.activeElement as HTMLElement | null)
  useAtras(true, () => onClose?.())
  // Dentro de los pasos, «atrás» regresa a las hojas; luego las cierra.
  useAtras(!!pasos, () => setPasos(false))
  useEffect(() => { const r = document.getElementById('root'), habia = r?.inert; if (r && !habia) r.inert = true; return () => { if (r && !habia) r.inert = false; if (de?.isConnected) de.focus({ preventScroll: true }) } }, [de])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (pasos) setPasos(false); else if (mov) dejar(true); else onClose?.() }
      else if (!pasos && e.key === 'ArrowRight') ir(at + 1)
      else if (!pasos && e.key === 'ArrowLeft') ir(at - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const dibujos = useMemo(() => todas.map((t, n) => {
    if (Math.abs(n - at) > 1) return ''
    const L = t.s.size?.l ?? t.g.spec.l, A = t.s.size?.a ?? t.g.spec.a, [W, H] = parada ? [A, L] : [L, A]
    // 12 px en la pantalla, con lo que está acercado.
    const min = Math.max(18, Math.min(140, (12 * Math.max((W + 120) / (w - 16), (H + 60) / Math.max(200, h - 230))) / (n === at ? zoom : 1)))
    const suya = !!mov && t.g.id === mov.id
    const svg = sheetSvg({ material: { id: `v${n}`, l: t.g.spec.l, a: t.g.spec.a, veta: !!t.g.opts.veta }, pieces: t.g.pieces, layout: t.plan }, t.si, t.g.cods, { fmt, parada, min, sel: !mov && sel?.id === t.g.id ? sel.i : -1, cortada: t.ya, ...(mov && { corte: { n: 0, piezas: suya && mov.de === t.si ? [mov.j] : [] } }) })
    // Solo la hoja que se ve se toca con el teclado.
    return onMano && n === at ? conLugares(svg, mov && aLaVista((suya && lugares.get(t.si)) || []), { parada, ancho: A, hoja: nombreHoja(t.plan, t.si), fmt, unidad }) : svg
  }), [todas, at, parada, w, h, zoom, fmt, unidad, sel, mov, lugares, onMano])

  const lejos = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const huellaDe = (g: Grupo) => lectorDe(g).huella()
  /** Guarda el acomodo nuevo, deja cómo volver y se para en la hoja `n` de su material. */
  const queda = (g: Grupo, antes: SheetPlan | undefined, plan: SheetPlan, si: number) => {
    if (antes) setPila((p) => [...p.slice(-29), { id: g.id, sig: huellaDe(g), plan: antes }])
    onMano?.(g.id, plan)
    aqui.current = todas.findIndex((t) => t.g.id === g.id) + si
    setAt(aqui.current); setSalto((n) => n + 1); setZoom(1); setMovida(undefined); toque.current = 0
  }
  const ponla = (a: number, s: Pick<Lugar, 'x' | 'y' | 'girar'>, tecla = false) => {
    if (!mov || !gm || !planM) return
    const r = poner(gm, planM, mov, a, s)
    if ('error' in r) return setAviso({ t: r.error, mal: true })
    const antes = cuantas(planM), hay = cuantas(r.plan), donde = nombreHoja(r.plan, r.si)
    queda(gm, planM, r.plan, r.si)
    setSel({ id: gm.id, i: planM.sheets[mov.de].placed[mov.j].i, j: r.j })
    if (tecla) enfoca.current = `.hojas-una [data-j="${r.j}"]`
    setAviso({ t: `Listo, quedó en la ${donde}.${cambioDeHojas(antes, hay)}` })
  }
  /** Dónde se tocó, en mm de la hoja, y cuántos mm tapa la punta del dedo. */
  const enMm = (e: React.MouseEvent) => {
    const m = e.currentTarget.querySelector('svg')?.getScreenCTM()
    if (!m) return undefined
    const d = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { ...(parada ? { x: d.y, y: (hoja.s.size?.a ?? hoja.g.spec.a) - d.x } : { x: d.x, y: d.y }), dedo: 14 / m.a }
  }
  /** Tocar la hoja mientras se mueve: el lugar más cercano al dedo, o por qué ahí no se puede. */
  const tocarLugar = (e: React.MouseEvent) => {
    if (!mov || !planM) return
    if (!delMov) return setAviso({ t: 'Esta hoja es de otro material.', mal: true })
    const d = enMm(e), A = hoja.s.size?.a ?? hoja.g.spec.a
    if (!d) return
    const { x, y } = d, hay = lugares.get(hoja.si) ?? [], s = lugarTocado(hay, x, y, d.dedo)
    if (s) return ponla(hoja.si, s)
    const q = planM.sheets[mov.de].placed[mov.j]
    if (hoja.si === mov.de && x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h) return dejar()
    const girar = girada, [pw, ph] = girar ? [q.h, q.w] : [q.w, q.h], r = hoja.s.size ? 0 : hoja.g.spec.refile, L = hoja.s.size?.l ?? hoja.g.spec.l
    const centro = { x: Math.max(r, Math.min(L - r - pw, x - pw / 2)), y: Math.max(r, Math.min(A - r - ph, y - ph / 2)), girar }
    const p = poner(hoja.g, planM, mov, hoja.si, centro)
    // Suelta en medio sí se podría, pero se cortaría de más: va pegada en el lugar más cercano.
    if ('plan' in p) return ponla(hoja.si, lugarTocado(hay, x, y, Infinity) ?? centro)
    setAviso({ t: p.error, mal: true })
  }
  const mover = (tecla: boolean) => {
    if (!sel || !hoja) return
    setMovida({ id: hoja.g.id, de: hoja.si, j: sel.j, girar: false, firma: firma(hoja.plan) }); setAviso(undefined)
    if (tecla) enfoca.current = '.hojas-una .lugar, .hojas-hace .btn'
  }
  const girar = () => {
    if (!mov || !gm || !planM) return
    const no = noGira(gm, planM, mov)
    if (no) return setAviso({ t: no, mal: true })
    // Se gira respecto a como se está viendo: si ya salió girada porque así cabe, vuelve a su sentido.
    setAviso(undefined); setMovida({ ...mov, girar: !girada })
  }
  const teclaEnHoja = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const x = (e.target as Element).closest('[data-lugar], [data-j]')
    if (!x) return
    e.preventDefault()
    const n = x.getAttribute('data-lugar'), s = n != null && aLaVista(lugares.get(hoja.si) ?? [])[Number(n)]
    if (s) ponla(hoja.si, s, true)
    else if (n == null && !mov) { escoge(Number(x.getAttribute('data-j'))); enfoca.current = `.hojas-una [data-j="${x.getAttribute('data-j')}"]` }
  }
  const escoge = (j?: number) => {
    const i = j === undefined ? undefined : hoja.s.placed[j]?.i
    setAviso(undefined)
    setSel(i === undefined || j === undefined || (sel?.i === i && sel.j === j && sel.id === hoja.g.id) ? undefined : { id: hoja.g.id, i, j })
  }
  const tocar = (e: React.MouseEvent) => {
    if (mov) return tocarLugar(e)
    // Dos toques seguidos acercan y alejan.
    const now = e.timeStamp
    if (now - toque.current < 300) { toque.current = 0; setZoom(zoom > 1 ? 1 : 2.6); return }
    toque.current = now
    // Las tiras angostas casi no se atinan: también valen su letra del margen y la pieza más cercana al dedo.
    const x = (e.target as Element).closest('[data-j], [data-cod], [data-guia]'), n = x?.getAttribute('data-j') ?? x?.getAttribute('data-cod') ?? x?.getAttribute('data-guia'), d = enMm(e)
    const cerca = n == null && d ? lugarTocado(hoja.s.placed.map((q) => ({ ...q, girar: false })), d.x, d.y, d.dedo) : undefined
    escoge(n != null ? Number(n) : cerca && hoja.s.placed.findIndex((q) => q.x === cerca.x && q.y === cerca.y))
  }
  /** El aviso de los retazos va aquí dentro: abajo taparía las flechas. */
  const sobra = useSyncExternalStore(oyeSobrantes, avisoSobrantes)
  // Una hoja a medias tampoco se mueve, pero todavía se puede terminar.
  const ya = !!hoja?.ya, lista = ya && !hoja.parte
  const nombre = hoja ? nombreHoja(hoja.plan, hoja.si) : ''
  const delMaterial = hoja ? hoja.plan.sheets.filter((s) => !!s.size === !!hoja.s.size).length : 0
  const p = sel && hoja && sel.id === hoja.g.id ? hoja.g.pieces[sel.i] : undefined
  const mueve = !!onMano && !!p && !ya, suya = !!sel && !!hoja && hoja.hechas.has(sel.j)
  const ultima = hoja && pila[pila.length - 1]?.id === hoja.g.id ? pila[pila.length - 1] : undefined
  const antes = ultima && ultima.sig === huellaDe(hoja.g) ? ultima : undefined
  const deshacer = () => {
    if (!antes) return
    setPila(pila.slice(0, -1)); setSel(undefined)
    queda(hoja.g, undefined, antes.plan, Math.min(hoja.si, antes.plan.sheets.length - 1))
    setAviso({ t: 'Listo, se deshizo.' })
  }
  const volver = () => {
    if (!hoja) return
    setPila([...pila.slice(-29), { id: hoja.g.id, sig: huellaDe(hoja.g), plan: hoja.plan }]); setSel(undefined); setAviso(undefined)
    onVolver?.(hoja.g.id)
  }
  const cerca = ZOOMS.find((z) => z > zoom + 0.05), menos = [...ZOOMS].reverse().find((z) => z < zoom - 0.05)

  const nav = todas.length > 1 && <div className="hojas-nav"><button type="button" className="icon-btn" aria-label="Hoja anterior" disabled={at === 0} onClick={() => ir(at - 1)}><ChevronLeft aria-hidden /></button><span className="num">{at + 1} / {todas.length}</span><button type="button" className="icon-btn" aria-label="Hoja siguiente" disabled={at === todas.length - 1} onClick={() => ir(at + 1)}><ChevronRight aria-hidden /></button></div>

  return createPortal(
    <div className="hojas" role="dialog" aria-modal="true" aria-label={titulo}>
      <header>
        <div className="grow"><strong>{pasos ? 'Cortes · ' : ''}{nombre || titulo}{hoja && delMaterial > 1 ? ` de ${delMaterial}` : ''}{ya && <span className="hoja-ya"><Lock aria-hidden /> {lista ? 'Cortada' : hoja.hechas.size ? `Empezada: ${hoja.hechas.size} de ${hoja.s.placed.length}` : 'Empezada'}</span>}{hoja?.plan.aMano && !pasos && <span className="hoja-mano">A mano</span>}</strong><small className="muted">{hoja ? `${grupos.length > 1 ? `${hoja.g.nombre} · ` : ''}${hoja.s.usedPct} % · medidas en ${unidad}` : titulo}</small></div>
        {!pasos && <><button type="button" className="icon-btn" aria-label="Alejar" disabled={!menos} onClick={() => setZoom(menos ?? 1)}><ZoomOut aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Acercar" disabled={!cerca} onClick={() => setZoom(cerca ?? MAX_ZOOM)}><ZoomIn aria-hidden /></button></>}
        {(pasos || onClose) && <button type="button" className="icon-btn" aria-label={pasos ? 'Regresar a la hoja' : 'Cerrar'} autoFocus onClick={() => (pasos ? setPasos(false) : onClose?.())}><X aria-hidden /></button>}
      </header>
      {!hoja ? <p className="empty-line">Todavía no hay piezas con medidas.</p> : pasos ? (
        <Pasos key={`${hoja.g.id}${hoja.si}`} hoja={hoja.s} spec={hoja.g.spec} cuts={hoja.plan.cuts[hoja.si]} pieces={hoja.g.pieces} cods={hoja.g.cods} veta={!!hoja.g.opts.veta} fmt={fmt} unidad={unidad} min={w >= 900 ? 40 : 88} cortada={ya}
          onListo={() => { setPasos(false); if (!lista) onCortada?.(hoja.g.id, hoja.si, true); aqui.current = Math.min(todas.length - 1, at + 1); setAt(aqui.current) }} />
      ) : <>
        <div className={`hojas-tira ${zoom > 1 ? 'cerca' : ''}`} ref={tira}
          onScroll={(e) => { if (zoom > 1) return; const n = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth))
            // Mientras la tira corre a la hoja pedida, las que pasan de largo no cuentan.
            if (yendo.current) { if (n === aqui.current) yendo.current = false; return }
            if (n !== aqui.current && n < todas.length) { aqui.current = n; setAt(n); setAviso(undefined); if (!mov) setSel(undefined) } }}
          onWheel={() => { yendo.current = false }} onPointerDown={() => { yendo.current = false }}
          onTouchStart={(e) => { yendo.current = false; dedos.current = e.touches.length === 2 ? { d: lejos(e.touches), z: zoom } : undefined }}
          onTouchMove={(e) => { const x = dedos.current; if (x && e.touches.length === 2) setZoom(Math.min(MAX_ZOOM, Math.max(1, Math.round(((x.z * lejos(e.touches)) / x.d) * 10) / 10))) }}>
          {todas.map((t, n) => (
            <div key={`${t.g.id}${t.si}`} className="hojas-una" aria-hidden={n !== at}>
              <div style={n === at && zoom > 1 ? { width: `${zoom * 100}%`, height: `${zoom * 100}%` } : undefined} onClick={n === at ? tocar : undefined} onKeyDown={n === at && onMano ? teclaEnHoja : undefined} dangerouslySetInnerHTML={{ __html: dibujos[n] }} />
            </div>
          ))}
        </div>
        <footer>
          {mov && gm && planM ? <BarraMover titulo={<>Mover <b>{gm.cods[planM.sheets[mov.de].placed[mov.j].i]}</b> {gm.pieces[planM.sheets[mov.de].placed[mov.j].i].n}</>}
            dice={aviso?.t ?? (!delMov ? 'Esta hoja es de otro material.' : hayAqui.length ? `${girada !== mov.girar ? `${mov.girar ? 'Girada' : 'Sin girar'} no cabe en esta hoja. ` : ''}Toca un lugar marcado para ponerla${girada ? ' girada' : ''}.` : ya ? (lista ? 'Esta hoja ya la cortaste.' : 'Esta hoja ya se empezó a cortar.') : `En esta hoja no cabe${mov.de === hoja.si ? ' en otro lugar' : ''}.`)} mal={aviso?.mal} girada={girada}
            hojas={[...lugares].filter(([, l]) => l.length).map(([si]) => ({ si, nombre: nombreHoja(planM, si) }))} aqui={delMov ? hoja.si : -1}
            onHoja={(si) => ir(todas.findIndex((t) => t.g.id === mov.id) + si)} onGirar={girar} onCancelar={() => dejar(true)}
            onNueva={planM.sheets[mov.de].placed.length > 1 || planM.sheets[mov.de].size ? () => { const s = lugaresEn(gm, planM, mov, planM.sheets.length)[0]; if (s) ponla(planM.sheets.length, s); else setAviso({ t: 'No cabe en una hoja nueva.', mal: true }) } : undefined}>{nav}</BarraMover>
          : sobra ? <SobrantesAviso dentro />
          : <p className="hojas-dice" role="status">{aviso ? aviso.t : p ? <><b>{hoja.g.cods[sel!.i]}</b> {p.n} · {fmt(p.l)} × {fmt(p.a)} {unidad} · {hoja.s.placed.filter((q) => q.i === sel!.i).length} en esta hoja · {edgeText(p.e)}{p.ranura ? ' · ranura' : ''}{suya ? ' · ya cortada' : ''}</> : buscando ? 'Buscando un acomodo mejor…' : hoja?.parte && hoja.hechas.size ? `Ya cortadas: ${[...new Set([...hoja.hechas].map((j) => hoja.g.cods[hoja.s.placed[j].i]))].join(', ')}. Toca una pieza para marcarla.` : onMano && !ya ? 'Toca una pieza para verla o moverla.' : 'Toca una pieza para ver cuál es.'}</p>}
          {!mov && nav}
          {!mov && !(sinPasos && !onCortada && !mueve) && <div className="hojas-hace">
            {!sinPasos && <button type="button" className="btn primary" onClick={() => { if (onPasos) return onPasos(hoja.g.id, hoja.si); setZoom(1); setPasos(true) }}><Scissors aria-hidden /> Cortar paso a paso</button>}
            {mueve ? <button type="button" className="btn ghost" disabled={buscando} onClick={(e) => mover(e.detail === 0)}><Move aria-hidden /> Mover</button> : onCortada && <button type="button" className="btn ghost" aria-pressed={lista} onClick={() => onCortada(hoja.g.id, hoja.si, !lista)}><Lock aria-hidden /> {lista ? 'Quitar la marca' : 'Ya la corté'}</button>}
          </div>}
          {!mov && onPieza && p && sel && hoja.s.placed.length > 1 && <div className="hojas-hace"><button type="button" className="btn ghost" disabled={buscando} aria-pressed={suya} onClick={() => onPieza(hoja.g.id, hoja.si, sel.j, !suya)}><Check aria-hidden /> {suya ? 'Quitar la marca de la pieza' : 'Ya corté esta pieza'}</button></div>}
          {!mov && onMano && (antes || hoja.plan.aMano) && <div className="hojas-hace">
            {antes && <button type="button" className="btn ghost small" onClick={deshacer}><Undo2 aria-hidden /> Deshacer</button>}
            {hoja.plan.aMano && onVolver && <button type="button" className="btn ghost small wrap" onClick={volver}>Volver al acomodo de la app</button>}
          </div>}
          {!mov && pie}
        </footer>
      </>}
    </div>, document.body)
}

/** Las hojas de un mueble o una lista, encima de la pantalla que las pide. Lo que se acomode regresa por `onPlan`. */
export function Hojas({ pieces, sheet, fondo, opts, plan, editable = false, onPlan, onClose, titulo }: HojasProps) {
  const [mio, setMio] = useState<{ goal?: 'hojas' | 'cortes'; mode?: PlanMode }>({})
  // El que se traía al abrir se queda para poder regresar a él.
  const [traia] = useState(plan)
  // `null`: el guardado se soltó para volver al de la app.
  const [hechos, setHechos] = useState<Record<string, Slot | null>>({})
  const base = useMemo((): Grupo[] => {
    const cods = pieceCodes(pieces), de = (mdf: boolean) => pieces.flatMap((p, i) => (!!p.mdf === mdf && p.q > 0 ? [i] : []))
    const { stock: _s, stockRefile: _r, fijas: _f, ...delFondo } = opts ?? {}
    return [
      { id: 'tablero', nombre: 'Tablero', pieces, idx: de(false), spec: sheet, opts: opts ?? {}, cods },
      { id: 'fondo', nombre: 'Fondo 3 mm', pieces, idx: de(true), spec: fondo ?? hojaDe('fondo', sheet), opts: { ...delFondo, veta: false }, cods },
    ].filter((g) => g.idx.length)
  }, [pieces, sheet, fondo, opts])
  const grupos = useMemo(() => (mio.goal ? base.map((g) => ({ ...g, opts: { ...g.opts, ...mio } })) : base), [base, mio])
  /** El que ya se tiene para estas opciones: el buscado aquí o el que se traía. */
  const tengo = (g: Grupo): Slot | undefined => { const l = lectorDe(g), h = hechos[`${g.id} ${l.huella()}`]; return h !== undefined ? h ?? undefined : slotsPara(traia, { fondo: g.id === 'fondo' }).find((x) => l.guardado(soloSlot(x))) }
  const guardado = Object.fromEntries(grupos.map((g) => [g.id, tengo(g)]))
  const ultimo = useRef<SavedPlan | undefined>(plan)
  // La pantalla que abre las hojas conoce sus piezas con sus opciones de siempre: con esa huella se le regresa.
  const regresa = (id: string, p: SheetPlan) => {
    const g = base.find((x) => x.id === id)
    if (!g) return
    ultimo.current = { ...ultimo.current, at: new Date().toISOString(), [id]: lectorDe(g).paraGuardar(p) }
    onPlan(ultimo.current)
  }
  const guarda = (id: string, s: Slot) => {
    const g = grupos.find((x) => x.id === id)!
    setHechos((h) => ({ ...h, [`${id} ${s.sig}`]: s }))
    regresa(id, lectorDe(g).deGuardado(s.plan))
  }
  // Lo que se movió a mano manda: una búsqueda que apenas va terminando no lo cambia.
  const { planes, buscando } = useAcomodo(grupos, guardado, (id, s) => { if (!hechos[`${id} ${s.sig}`]?.plan.aMano) guarda(id, s) })
  const volver = (id: string) => {
    const g = grupos.find((x) => x.id === id)!
    setHechos((h) => ({ ...h, [`${id} ${lectorDe(g).huella()}`]: null }))
    // Mientras se busca, quien abrió las hojas ya no se queda con el de a mano.
    ultimo.current = { ...ultimo.current, at: new Date().toISOString(), [id]: undefined }
    onPlan(ultimo.current)
  }
  const elegir = (o: { goal: 'hojas' | 'cortes'; mode: 'auto' | 'largo' | 'ancho' }) => {
    setMio(o)
    // Uno ya buscado con esas opciones se usa de una vez; si no, se busca y se regresa al terminar.
    for (const g of base) { const c = { ...g, opts: { ...g.opts, ...o } }, s = tengo(c); if (s) regresa(g.id, lectorDe(c).deGuardado(s.plan)) }
  }
  return <VisorHojas titulo={titulo} grupos={grupos} planes={planes} buscando={buscando} onClose={onClose} {...(editable && { onMano: (id: string, plan: SheetPlan) => guarda(id, lectorDe(grupos.find((x) => x.id === id)!).paraGuardar(plan)), onVolver: volver })} pie={editable ? <EligeAcomodo goal={mio.goal ?? opts?.goal} mode={mio.mode ?? opts?.mode} onChange={elegir} /> : undefined} />
}
