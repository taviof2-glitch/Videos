import { useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import {
  angleCut, boardFeet, closetHeights, diagonal, drawerStack, edgeBanding, finishLiters, inchToMm, ledPower, mmToInch, piecesPerSheet,
  SHELF_BOARD, SHELF_LOAD, shelfSag, slats, slidingDoors, type EdgeRow, type ShelfBoard, type ShelfLoad,
} from '../data/shopCalc2'
import type { Business } from '../data/types'
import { Calc3, CALCS3 } from './ToolsCalc3'
import { useDraft } from '../ui/useDraft'
import { useTilt, useWakeLock } from '../ui/useTilt'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0

/** Campos de texto numéricos con su etiqueta. */
function useFields<T extends Record<string, string>>(init: T) {
  const [v, setV] = useState(init)
  const field = (k: keyof T, label: string) => <label key={String(k)}>{label}<input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} inputMode="decimal" /></label>
  return { v, field, n: (k: keyof T) => num(v[k]) }
}

const Big = ({ small, children, after }: { small: string; children: ReactNode; after?: ReactNode }) => <div className="note-box"><small>{small}</small><div className="result-big">{children}</div>{after}</div>
const Bad = ({ children }: { children: ReactNode }) => <p className="note-box bad">{children}</p>

function Stack() {
  const f = useFields({ alto: '720', n: '4', luz: '3', extra: '0' })
  const r = drawerStack({ alto: f.n('alto'), cajones: f.n('n'), luz: f.n('luz'), extraAbajo: f.n('extra') })
  return (<>
    <p className="muted">Alto total que van a tapar los cajones, de arriba a abajo.</p>
    <div className="two">{f.field('alto', 'Alto del hueco (mm)')}{f.field('n', 'Cajones')}{f.field('luz', 'Luz entre tapas (mm)')}{f.field('extra', 'El de abajo, mm de más')}</div>
    {r ? <><Big small="Cada tapa mide de alto" after={r.bottom !== r.each ? `La de abajo: ${r.bottom} mm.` : undefined}>{r.each} mm</Big><ul className="notes-list"><li>Cada tapa empieza, midiendo desde arriba, en: <strong>{r.tops.join(', ')} mm</strong>.</li></ul></> : <Bad>No caben tantos cajones en ese alto.</Bad>}
  </>)
}

function Sliding() {
  const f = useFields({ ancho: '2400', alto: '2400', hojas: '3', traslape: '50', desc: '40' })
  const r = slidingDoors({ ancho: f.n('ancho'), alto: f.n('alto'), hojas: f.n('hojas'), traslape: f.n('traslape'), descAlto: f.n('desc') })
  return (<>
    <p className="muted">Hueco libre del closet. El descuento de alto es lo que pide tu riel y tus carretillas.</p>
    <div className="two">{f.field('ancho', 'Ancho del hueco (mm)')}{f.field('alto', 'Alto del hueco (mm)')}{f.field('hojas', 'Hojas')}{f.field('traslape', 'Traslape (mm)')}{f.field('desc', 'Descuento de alto (mm)')}</div>
    {r ? <Big small={`Corta ${Math.max(2, Math.round(f.n('hojas')))} hojas de`} after={`Riel: ${r.riel} mm arriba y ${r.riel} mm abajo.`}>{r.w} × {r.h} mm</Big> : <Bad>Revisa las medidas.</Bad>}
  </>)
}

function Square() {
  const f = useFields({ a: '900', b: '720' })
  return (<>
    <p className="muted">Mide de esquina a esquina: si las dos diagonales dan esto, el mueble está a escuadra.</p>
    <div className="two">{f.field('a', 'Ancho (mm)')}{f.field('b', 'Alto (mm)')}</div>
    <Big small="Cada diagonal debe medir" after="Si una mide más que la otra, empuja la esquina de la diagonal larga hasta que queden iguales.">{diagonal(f.n('a'), f.n('b'))} mm</Big>
  </>)
}

function Shelf({ esp }: { esp: number }) {
  const f = useFields({ largo: '800', fondo: '400', esp: String(esp) })
  const [load, setLoad] = useState<ShelfLoad>('trastes')
  const [board, setBoard] = useState<ShelfBoard>('melamina')
  const r = shelfSag({ largo: f.n('largo'), fondo: f.n('fondo'), esp: f.n('esp') || esp, load, board })
  return (<>
    <div className="two">{f.field('largo', 'Largo entre apoyos (mm)')}{f.field('fondo', 'Fondo (mm)')}{f.field('esp', 'Grosor (mm)')}</div>
    <label>Qué va a cargar<select value={load} onChange={(e) => setLoad(e.target.value as ShelfLoad)}>{(Object.keys(SHELF_LOAD) as ShelfLoad[]).map((k) => <option key={k} value={k}>{SHELF_LOAD[k].label}</option>)}</select></label>
    <label>Tablero<select value={board} onChange={(e) => setBoard(e.target.value as ShelfBoard)}>{(Object.keys(SHELF_BOARD) as ShelfBoard[]).map((k) => <option key={k} value={k}>{SHELF_BOARD[k].label}</option>)}</select></label>
    <p className={`note-box ${r.ok ? '' : 'bad'}`}><strong>{r.ok ? 'Sí aguanta.' : 'Se va a pandear.'}</strong> Con unos {r.kg} kg se cuelga cerca de {r.sag} mm al centro (lo aceptable son {r.limit} mm). Con esa carga, lo más largo que aguanta sin refuerzo son <strong>{r.maxLargo} mm</strong>.</p>
    {!r.ok && <ul className="notes-list"><li>Pon una división al centro, o un refuerzo de 40 mm de canto por abajo al frente, o atorníllala también al fondo.</li></ul>}
    <small className="muted">Es un cálculo aproximado para repisas apoyadas solo en los extremos; fija al fondo aguanta más.</small>
  </>)
}

function Edge({ businessId }: { businessId: string }) {
  const [rows, setRows, clear] = useDraft<Record<keyof EdgeRow, string>[]>(businessId, 'canto', [{ largo: '720', ancho: '560', cant: '2', largos: '1', cortos: '0' }])
  const set = (i: number, k: keyof EdgeRow, val: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)))
  const r = edgeBanding(rows.map((x) => ({ largo: num(x.largo), ancho: num(x.ancho), cant: num(x.cant), largos: num(x.largos), cortos: num(x.cortos) })))
  return (<>
    <p className="muted">Una pieza por renglón: medidas en mm y cuántos de sus lados largos y cortos llevan canto (0, 1 o 2).</p>
    {rows.map((x, i) => (
      <div key={i} className="edge-row">
        {(['largo', 'ancho', 'cant', 'largos', 'cortos'] as (keyof EdgeRow)[]).map((k) => <label key={k}><small>{{ largo: 'Largo', ancho: 'Ancho', cant: 'Cant.', largos: 'L. largos', cortos: 'L. cortos' }[k]}</small><input value={x[k]} onChange={(e) => set(i, k, e.target.value)} inputMode="decimal" /></label>)}
        <button type="button" className="btn ghost small" aria-label="Quitar pieza" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={16} aria-hidden /></button>
      </div>
    ))}
    <button type="button" className="btn ghost small" onClick={() => setRows([...rows, { largo: '', ancho: '', cant: '1', largos: '1', cortos: '0' }])}><Plus size={16} aria-hidden /> Agregar pieza</button>
    <button type="button" className="btn ghost small" onClick={clear}>Limpiar la lista</button>
    <Big small="Cubrecanto que necesitas" after={`Son ${r.net} m justos más 10 % de desperdicio.`}>{r.total} m</Big>
  </>)
}

function PerSheet({ business }: { business: Business }) {
  const { cfg } = quoterSettings(business)
  const f = useFields({ largo: '450', ancho: '300', hojaL: String(cfg.hojaL), hojaA: String(cfg.hojaA) })
  const [girar, setGirar] = useState(true)
  const r = piecesPerSheet({ largo: f.n('largo'), ancho: f.n('ancho'), hojaL: f.n('hojaL'), hojaA: f.n('hojaA'), sierra: cfg.sierra, refile: cfg.refile, girar })
  return (<>
    <div className="two">{f.field('largo', 'Largo de la pieza (mm)')}{f.field('ancho', 'Ancho de la pieza (mm)')}{f.field('hojaL', 'Hoja: largo (mm)')}{f.field('hojaA', 'Hoja: ancho (mm)')}</div>
    <label className="check"><input type="checkbox" checked={girar} onChange={(e) => setGirar(e.target.checked)} /><span>Se puede girar (no importa la veta)</span></label>
    {r.n > 0 ? <Big small="Salen de una hoja" after={`${r.cols} × ${r.rows}${r.rotated ? ' con la pieza girada' : ''}${r.extra ? ` y ${r.extra} más en la tira que sobra` : ''}. Se aprovecha el ${r.usedPct} % de la hoja.`}>{r.n} piezas</Big> : <Bad>La pieza no cabe en la hoja.</Bad>}
    <small className="muted">Cuenta {cfg.sierra} mm del disco y {cfg.refile} mm de refilado por orilla (los de «Mis costos»).</small>
  </>)
}

function Angle() {
  const f = useFields({ a: '400', b: '400' })
  const r = angleCut(f.n('a'), f.n('b'))
  return (<>
    <p className="muted">Para esquineros, repisas en diagonal o zoclos: lo que mide un lado y lo que mide el otro.</p>
    <div className="two">{f.field('a', 'Un lado (mm)')}{f.field('b', 'El otro lado (mm)')}</div>
    <Big small="El corte en diagonal mide" after={`Ángulos del corte: ${r.ang}° y ${r.comp}°.`}>{r.largo} mm</Big>
  </>)
}

function Closet() {
  const f = useFields({ alto: '2400' })
  const hs = closetHeights(f.n('alto'))
  return (<>
    <div className="two">{f.field('alto', 'Alto del closet (mm)')}</div>
    <ul className="moves">{hs.map((h) => <li key={h.label}><span>{h.label}</span><strong>{h.mm} mm</strong></li>)}</ul>
    <small className="muted">Alturas medidas desde el piso; son las de costumbre, ajústalas a la estatura de quien lo va a usar.</small>
  </>)
}

function Slats() {
  const f = useFields({ muro: '2400', tab: '40', sep: '20' })
  const r = slats({ muro: f.n('muro'), tablilla: f.n('tab'), separacion: f.n('sep') })
  return (<>
    <div className="two">{f.field('muro', 'Ancho a cubrir (mm)')}{f.field('tab', 'Ancho de la tablilla (mm)')}{f.field('sep', 'Separación que quieres (mm)')}</div>
    {!r ? <Bad>Revisa las medidas: el ancho a cubrir debe ser mayor que la tablilla.</Bad>
      : r.n === 1 ? <Big small="En ese ancho" after="No alcanza para dos tablillas con separación.">Cabe una sola tablilla</Big>
      : <Big small="Van" after={<>Separación exacta para que cierre parejo: <strong>{r.gap} mm</strong>. Hazte un separador de esa medida.</>}>{r.n} tablillas</Big>}
  </>)
}

function Led() {
  const f = useFields({ m: '6', w: '14.4' })
  const [volts, setVolts] = useState<12 | 24>(12)
  const r = ledPower({ metros: f.n('m'), wattsM: f.n('w'), volts })
  return (<>
    <div className="two">{f.field('m', 'Metros de tira')}{f.field('w', 'Watts por metro')}</div>
    <label>Voltaje<select value={volts} onChange={(e) => setVolts(+e.target.value as 12 | 24)}><option value={12}>12 V</option><option value={24}>24 V</option></select></label>
    <Big small="Fuente que necesitas" after={`La tira consume ${r.watts} W; la fuente da ${r.amps} A y queda con 20 % de sobra.`}>{r.fuente} W</Big>
    {r.tramos > 1 && <ul className="notes-list"><li>Aliméntala en {r.tramos} tramos de máximo {r.maxTramo} m cada uno (en paralelo desde la fuente) para que no baje la luz al final.</li></ul>}
    <small className="muted">Los watts por metro vienen en el empaque de la tira (lo común: 4.8, 9.6 o 14.4).</small>
  </>)
}

function Finish() {
  const f = useFields({ m2: '6', manos: '3', rinde: '10' })
  return (<>
    <div className="two">{f.field('m2', 'Metros cuadrados')}{f.field('manos', 'Manos')}{f.field('rinde', 'Rinde (m² por litro)')}</div>
    <Big small="Necesitas" after="Ya con 10 % de más. El rendimiento viene en la lata; cuenta las dos caras si se barnizan.">{finishLiters({ m2: f.n('m2'), manos: f.n('manos'), rinde: f.n('rinde') })} litros</Big>
  </>)
}

function Inches() {
  const [mm, setMm] = useState('19')
  const [inch, setInch] = useState('3/4')
  const back = inchToMm(inch)
  return (<>
    <div className="two">
      <label>Milímetros<input value={mm} onChange={(e) => setMm(e.target.value)} inputMode="decimal" /></label>
      <label>Pulgadas<input value={inch} onChange={(e) => setInch(e.target.value)} placeholder='Ej. 1 1/2' /></label>
    </div>
    <ul className="moves">
      <li><span>{num(mm)} mm son</span><strong>{mmToInch(num(mm))}</strong></li>
      <li><span>{inch || '—'} pulgadas son</span><strong>{back === undefined ? 'escríbelo como 3/4 o 1 1/2' : `${back} mm`}</strong></li>
    </ul>
  </>)
}

function BoardFeet({ business }: { business: Business }) {
  const f = useFields({ g: '1', a: '8', l: '8', n: '1', p: '35' })
  const [cm, setCm] = useState(false)
  const fc = useFields({ g: '2.5', a: '20', l: '250' })
  const input = cm ? { gruesoIn: fc.n('g') / 2.54, anchoIn: fc.n('a') / 2.54, largoFt: fc.n('l') / 30.48 } : { gruesoIn: f.n('g'), anchoIn: f.n('a'), largoFt: f.n('l') }
  const r = boardFeet({ ...input, piezas: f.n('n'), precioPt: f.n('p') })
  const money = (x: number) => formatMoney(Math.round(x * 100), business.currency)
  return (<>
    <p className="muted">Pie tablar = grueso (pulgadas) × ancho (pulgadas) × largo (pies) ÷ 12.</p>
    <label className="check"><input type="checkbox" checked={cm} onChange={(e) => setCm(e.target.checked)} /><span>Tengo las medidas en centímetros</span></label>
    {cm
      ? <div className="two">{fc.field('g', 'Grueso (cm)')}{fc.field('a', 'Ancho (cm)')}{fc.field('l', 'Largo (cm)')}</div>
      : <div className="two">{f.field('g', 'Grueso (pulgadas)')}{f.field('a', 'Ancho (pulgadas)')}{f.field('l', 'Largo (pies)')}</div>}
    <div className="two">{f.field('n', 'Tablas')}{f.field('p', 'Precio por pie tablar ($)')}</div>
    <Big small={f.n('n') > 1 ? `${f.n('n')} tablas son ${r.total} pies tablares y cuestan` : `La tabla tiene ${r.each} pies tablares y cuesta`} after={f.n('n') > 1 ? `Cada tabla: ${r.each} pies tablares, ${money(r.costEach)}.` : undefined}>{money(r.cost)}</Big>
    <small className="muted">Los madereros cobran con la medida nominal (antes de cepillar): si la tabla se vende como de 1", usa 1" aunque mida menos.</small>
  </>)
}

const CALCS: [string, string][] = [
  ['pie', 'Pie tablar (precio de una tabla)'], ['cajones', 'Cajones repartidos en una torre'], ['corredizas', 'Puertas corredizas'], ['escuadra', 'Escuadra por diagonal'],
  ['lambrin', 'Lambrín y tablillas'], ['repisa', 'Repisa: ¿se pandea?'], ['hoja', '¿Cuántas piezas salen de una hoja?'], ['canto', 'Cubrecanto de una lista de piezas'],
  ['angulo', 'Corte en ángulo'], ['closet', 'Alturas de un closet'], ['led', 'Tira LED: qué fuente lleva'], ['barniz', 'Barniz o pintura: litros'], ['pulgadas', 'Pulgadas y milímetros'],
]

/** Más cálculos de taller: se escoge uno de la lista. */
export function MoreCalcs({ business }: { business: Business }) {
  // Se acuerda del último cálculo que abriste.
  const [k, setK] = useDraft(business.id, 'calculo', 'pie')
  const { cfg } = quoterSettings(business)
  return (
    <section className="card form">
      <label>Qué quieres calcular<select value={k} onChange={(e) => setK(e.target.value)}>{[...CALCS.slice(0, 1), ...CALCS3.slice(1, 3), ...CALCS.slice(1), ...CALCS3.slice(3), CALCS3[0]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {k === 'pie' && <BoardFeet business={business} />}
      {k === 'cajones' && <Stack />}
      {k === 'corredizas' && <Sliding />}
      {k === 'escuadra' && <Square />}
      {k === 'lambrin' && <Slats />}
      {k === 'repisa' && <Shelf esp={cfg.esp} />}
      {k === 'hoja' && <PerSheet business={business} />}
      {k === 'canto' && <Edge businessId={business.id} />}
      {k === 'angulo' && <Angle />}
      {k === 'closet' && <Closet />}
      {k === 'led' && <Led />}
      {k === 'barniz' && <Finish />}
      {k === 'pulgadas' && <Inches />}
      <Calc3 k={k} business={business} />
    </section>
  )
}

/** Nivel de burbuja con el sensor del teléfono: acostado nivela una superficie; de canto, una orilla (a nivel o a plomo). */
export function Level() {
  const { on, err, a, start } = useTilt()
  const [zero, setZero] = useState({ x: 0, y: 0, roll: 0 })
  const [mode, setMode] = useState<'nivel' | 'angulo'>('nivel')
  const [held, setHeld] = useState<number>()
  useWakeLock(on)

  const x = a.x - zero.x, y = a.y - zero.y, roll = a.roll - zero.roll
  const off = a.flat ? Math.max(Math.abs(x), Math.abs(y)) : Math.abs(roll)
  const ok = off <= 0.3
  const clamp = (v: number) => Math.max(-1, Math.min(1, v / 10))
  // De canto sobre el lado largo (teléfono acostado de lado) y con la pantalla sin girar: el nivel se acuesta para quedar a lo largo.
  const turned = on && !a.flat && a.edge < 45 && (typeof window === 'undefined' || window.innerHeight >= window.innerWidth)
  // La burbuja va al lado más alto. iPhone y Android reportan la gravedad con el signo al revés.
  const sign = /iPhone|iPad|iPod/.test(navigator.userAgent) ? -1 : 1
  return (
    <section className="card form">
      <h2>Nivel</h2>
      {!on ? (
        <>
          <p className="muted">Pon el teléfono acostado sobre la superficie para nivelarla, o de canto sobre una orilla para ver si está a nivel o a plomo.</p>
          <button type="button" className="btn primary" onClick={() => void start()}>Encender el nivel</button>
        </>
      ) : (
        <>
          <div className="tabs" role="tablist">{(['nivel', 'angulo'] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} className={`tab-btn ${mode === m ? 'on' : ''}`} onClick={() => setMode(m)}>{m === 'nivel' ? 'Nivel' : 'Medir ángulo'}</button>)}</div>
          {mode === 'angulo' && (() => {
            const ang = held ?? (a.flat ? a.slope : a.edge)
            return (
              <>
                <div className="result-big" style={{ textAlign: 'center', fontSize: '3.2rem' }}>{ang.toFixed(1)}°</div>
                <p className="muted" style={{ textAlign: 'center' }}>{a.flat ? 'Acostado: inclinación de la superficie contra el piso.' : `De canto: el lado largo del teléfono está a ${ang.toFixed(1)}° del piso y a ${(90 - ang).toFixed(1)}° del plomo.`} Equivale a {Math.round(Math.tan((ang * Math.PI) / 180) * 1000)} mm por metro.</p>
                <button type="button" className={`btn ${held === undefined ? 'primary' : 'ghost'}`} onClick={() => setHeld(held === undefined ? (a.flat ? a.slope : a.edge) : undefined)}>{held === undefined ? 'Congelar la medida' : 'Soltar y seguir midiendo'}</button>
                <small className="muted">Apoya el lado largo del teléfono en el corte, la pata o el muro. Para un muro fuera de escuadra, mide un muro, luego el otro y resta.</small>
              </>
            )
          })()}
          {mode === 'nivel' && <>
          <div className={`level ${ok ? 'ok' : ''} ${turned ? 'turned' : ''}`} role="img" aria-label={ok ? 'A nivel' : `Desnivel de ${off.toFixed(1)} grados`}>
            {a.flat ? (
              <div className="level-round"><span className="level-ring" /><span className="level-bubble" style={{ transform: `translate(${sign * clamp(x) * 90}px, ${-sign * clamp(y) * 90}px)` }} /></div>
            ) : (
              <div className="level-turn" style={turned ? { transform: `rotate(${a.side * 90}deg)` } : undefined}>
                <div className="level-bar"><span className="level-mark" /><span className="level-mark r" /><span className="level-bubble" style={{ transform: `translateX(${clamp(roll) * (turned ? 150 : 110)}px)` }} /></div>
                {turned && <div className="result-big level-deg">{off.toFixed(1)}°</div>}
              </div>
            )}
          </div>
          {!turned && <div className="result-big" style={{ textAlign: 'center' }}>{off.toFixed(1)}°</div>}
          <p className="muted" style={{ textAlign: 'center' }}>{ok ? '✓ A nivel' : a.flat ? `Inclinado ${Math.abs(x).toFixed(1)}° a los lados y ${Math.abs(y).toFixed(1)}° al frente. La burbuja se va al lado más alto.` : 'De canto: la burbuja se va al lado más alto.'}</p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setZero({ x: a.x, y: a.y, roll: a.roll })}>Poner en cero aquí</button>
            <button type="button" className="btn ghost" onClick={() => setZero({ x: 0, y: 0, roll: 0 })}>Quitar el cero</button>
          </div>
          <small className="muted">Para afinarlo: ponlo en una superficie, anota los grados, gíralo media vuelta en el mismo lugar y, si cambia, usa «Poner en cero» sobre algo que sepas que está a nivel. La funda y el bulto de la cámara lo desvían un poco: es para darte una idea, no sustituye un nivel de verdad.</small>
          </>}
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  )
}
