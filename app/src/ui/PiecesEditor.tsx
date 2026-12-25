import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPaste, Plus, Trash2 } from 'lucide-react'
import { edgeText, type BPiece } from '../data/bases'
import type { JobItem } from '../data/jobs'
import { cmTexto } from '../data/medida'
import { readPieces, type ReadPiece } from '../data/piecesReader'
import type { Business } from '../data/types'
import { avisoPuertas, dejarPiezas, guardaPiezas, hasMarks, obraAvisos, saveJobPieces, usarPiezas, type ShopData } from '../data/workshop'
import { explicar } from './forms'

type Row = { n: string; l: string; a: string; q: string; e: string; mdf: boolean; rest: Partial<BPiece> }
const EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GGGG', '4 lados grueso']]
const toRow = (p: BPiece): Row => { const { n, l, a, q, e, mdf, ...rest } = p; return { n, l: String(l), a: String(a), q: String(q), e: e || '----', mdf: !!mdf, rest } }
const num = (s: string) => Number(s.replace(',', '.')) || 0

/** Un fondo de 18 mm no es de los de 3. */
const grueso = (p: ReadPiece) => Number(p.material?.match(/(\d+(?:[.,]\d+)?) ?mm/i)?.[1].replace(',', '.') ?? 0) > 6
const esDeFondo = (p: ReadPiece) => !grueso(p) && (!!p.fondo || /fondo|(^|\s)3 ?mm|fibracel|macocel/i.test(p.material ?? ''))
/** Los materiales leídos que la obra no guarda: usa su propio tablero, y sus fondos son de 3 mm. */
export function noSeGuardan(ps: ReadPiece[]): string[] {
  const lista = (s: Set<string>) => [...s].map((x) => `«${x}»`).join(', ').replace(/, ([^,]*)$/, ' y $1')
  const de = (fondo: boolean) => new Set(ps.filter((p) => p.material && esDeFondo(p) === fondo).map((p) => p.material!))
  const tab = de(false), fon = new Set([...de(true)].filter((m) => !/^(fondos?|respaldos?|((fondo )?(de )?(mdf|fibracel|macocel)))( (de )?3 ?mm)?$/i.test(m)))
  const que = (s: Set<string>) => (s.size > 1 ? 'no se guardan' : 'no se guarda')
  return [...(tab.size ? [`La obra usa su propio tablero; ${lista(tab)} ${que(tab)}.`] : []), ...(fon.size ? [`Los fondos van como fondo de 3 mm; ${lista(fon)} ${que(fon)}.`] : [])]
}

/** Una pieza leída del texto, como renglón de la tabla. El orden en que se escribió se respeta. */
export const leida = (p: ReadPiece): Row => ({ n: p.n || 'Pieza', l: String(p.l), a: String(p.a), q: String(p.q), e: p.e || '----', mdf: esDeFondo(p), rest: { fiel: true } })

/** Lo que cambió, en renglones; si son muchos, los demás quedan plegados. */
function Notas({ notas }: { notas: string[] }) {
  const ver = notas.slice(0, 4), mas = notas.slice(4)
  return <>
    <ul className="aviso-lista">{ver.map((n) => <li key={n}>{n}</li>)}</ul>
    {mas.length > 0 && <details><summary>Ver {mas.length} más</summary><ul className="aviso-lista">{mas.map((n) => <li key={n}>{n}</li>)}</ul></details>}
  </>
}

/** Aviso de dónde salió el despiece de la obra, lo que haya cambiado desde que se empezó y botón para corregirlo. */
export function PiecesSource({ item, business, data, onEdit }: { item: JobItem; business: Business; data: ShopData; onEdit: () => void }) {
  const avisos = useMemo(() => obraAvisos(data, item.quote, business, item.job, item.hint ?? item.title), [data, item.quote, business, item.job, item.hint, item.title])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const run = (p: Promise<unknown>) => { setBusy(true); setErr(''); void p.catch((e) => setErr(explicar(e, 'cambiar las piezas'))).finally(() => setBusy(false)) }
  // Lo corregido a mano ya trae lo que el dueño quiso: ahí no se repite.
  const puerta = data.source === 'guardado' ? '' : avisoPuertas(item.quote?.quoter as Parameters<typeof avisoPuertas>[0])
  const text = data.source === 'guardado' ? 'Despiece guardado por ti.'
    : data.source === 'propuesto' ? `Despiece propuesto con medidas normales (${data.from}). Revísalo: si algo no es así, corrígelo y guárdalo.`
    : data.source === 'medidas' ? 'Despiece sacado de las medidas de la cotización.'
    : puerta ? puerta : 'Esta obra no trae despiece: no se supo qué mueble es. Agrega sus piezas y queda guardado.'
  return (
    <>
      <p className={`note-box ${data.source === 'propuesto' || data.source === 'vacio' || puerta ? 'warn' : ''}`}>
        {text}{puerta && puerta !== text && ` ${puerta}`} <button type="button" className="link-btn" onClick={onEdit}>{data.source === 'vacio' ? 'Agregar piezas' : 'Corregir despiece'}</button>
      </p>
      {avisos.patas && item.quote && (
        <div className="note-box warn aviso-obra" role="status">
          <strong>¿El alto ya incluye las patas?</strong>
          <p>Lleva patas de madera y falta decirlo. Aquí el mueble se corta de {avisos.patas.map(cmTexto).join(' y ')} cm y las patas van aparte. Revísalo antes de cortar.</p>
          <div className="aviso-botones"><Link to={`/cotizaciones/${item.quote.id}`} className="btn ghost">Ver la cotización</Link></div>
        </div>
      )}
      {avisos.revisa3D && (
        <div className="note-box warn aviso-obra" role="status">
          <strong>Revisa las piezas antes de cortar</strong>
          <p>Lleva un mueble hecho en 3D y la obra se empezó en un teléfono sin actualizar, que puede enseñar otras piezas. Las buenas son las de aquí.</p>
          <div className="aviso-botones"><button type="button" className="btn primary" disabled={busy} onClick={() => run(guardaPiezas(item.id, data))}>Ya las revisé</button></div>
        </div>
      )}
      {avisos.cambio && (
        <div className="note-box warn aviso-obra" role="status">
          <strong>{avisos.cambio.otro ? 'Estas piezas no son las del mueble en 3D' : 'La cotización cambió después de empezar esta obra'}</strong>
          <p>{avisos.cambio.otro ? 'Las guardó un teléfono sin actualizar. Lo que sería distinto:' : 'Aquí siguen las piezas con las que empezaste. Lo que sería distinto:'}</p>
          <Notas notas={avisos.cambio.notas} />
          <div className="aviso-botones">
            <button type="button" className="btn primary" disabled={busy} onClick={() => run(usarPiezas(item.id, avisos.cambio!.nuevas, data))}>Usar las piezas nuevas</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => run(dejarPiezas(item.id, data))}>Dejarla como está</button>
          </div>
          {hasMarks(item.job) && <small>Si las usas, las hojas empezadas no se mueven y cada pieza que no cambió conserva su palomita.</small>}
        </div>
      )}
      {avisos.corrige && (
        <div className="note-box info aviso-obra" role="status">
          <strong>Este mueble se corrigió después de hacer la cotización</strong>
          <Notas notas={avisos.corrige.notas} />
          {avisos.corrige.corregidas ? <button type="button" className="btn primary" disabled={busy} onClick={() => run(usarPiezas(item.id, avisos.corrige!.corregidas!, data))}>Usar las piezas corregidas</button>
            : <small>Ya hay piezas marcadas, así que la obra sigue con las de antes. Tenlo en cuenta al armar.</small>}
        </div>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </>
  )
}

/** Tabla para corregir el despiece de una obra: medidas en mm, cantidad, canto y si es fondo de 3 mm. */
export default function PiecesEditor({ item, data, onClose }: { item: JobItem; data: ShopData; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => data.pieces.map(toRow))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const medida = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch, rest: { ...x.rest, fiel: true } } : x)))
  const [paste, setPaste] = useState(false)
  const [texto, setTexto] = useState('')
  const lista = useMemo(() => (texto.trim() ? readPieces(texto) : undefined), [texto])
  const avisos = useMemo(() => noSeGuardan(lista?.piezas ?? []), [lista])
  const cuantas = lista?.piezas.reduce((t, p) => t + p.q, 0) ?? 0
  const meter = (todas: boolean) => {
    if (!lista?.piezas.length) return
    const nuevas = lista.piezas.map(leida)
    setRows((r) => (todas ? nuevas : [...r.filter((x) => x.n.trim() || x.l || x.a), ...nuevas]))
    // Lo que no se entendió se queda escrito para corregirlo.
    setTexto(lista.malas.map((m) => m.texto).join('\n')); if (!lista.malas.length) setPaste(false)
  }
  const total = rows.reduce((t, r) => t + Math.max(0, Math.round(num(r.q))), 0)
  const run = (pieces: BPiece[] | undefined) => {
    setBusy(true)
    void saveJobPieces(item.id, pieces, data).then(onClose, (e) => { setErr(e instanceof Error ? e.message : 'No se pudo guardar'); setBusy(false) })
  }
  const save = () => {
    const bad = rows.findIndex((r) => r.n.trim() && !(num(r.l) > 0 && num(r.a) > 0 && num(r.q) > 0))
    if (bad >= 0) return setErr(`Al renglón ${bad + 1} («${rows[bad].n}») le falta largo, ancho o cantidad.`)
    const pieces = rows.filter((r) => r.n.trim()).map((r) => ({ ...r.rest, n: r.n, l: num(r.l), a: num(r.a), q: num(r.q), e: r.mdf ? '----' : r.e, ...(r.mdf && { mdf: true }) }) as BPiece)
    if (!pieces.length) return setErr('Agrega al menos una pieza.')
    run(pieces)
  }
  return (
    <div className="pz-edit">
      <div className="row-between"><strong>Corregir despiece</strong><span className="muted">{total} {total === 1 ? 'pieza' : 'piezas'}</span></div>
      <small className="muted">Medidas en milímetros.{hasMarks(item.job) && ' Las piezas que no cambies conservan su palomita y las hojas ya empezadas no se mueven. Si cambias la medida de una pieza ya cortada, vuelve a quedar por cortar.'}</small>
      {!paste ? <button type="button" className="btn ghost" onClick={() => setPaste(true)}><ClipboardPaste size={18} aria-hidden /> Pegar o dictar una lista</button> : (
        <div className="pz-pega">
          <label><span>Escribe, pega o dicta con el micrófono de tu teclado</span>
            <textarea rows={5} value={texto} placeholder={'2 costados 720 x 560 canto 1 largo\n1 repisa 764 x 540'} onChange={(e) => setTexto(e.target.value)} /></label>
          {lista && <>
            <strong>{cuantas} {cuantas === 1 ? 'pieza leída' : 'piezas leídas'}</strong>
            {lista.piezas.length > 0 && <ul className="pz-leidas">{lista.piezas.map((p, i) => <li key={i} className={p.duda ? 'duda' : ''}><span>{p.q} × {p.n || 'Pieza'}</span><b>{p.l} × {p.a} mm</b><small>{[edgeText(p.e) || 'Sin canto', esDeFondo(p) && 'fondo 3 mm', p.material].filter(Boolean).join(' · ')}</small>{p.duda && <em>Revisa: {p.duda}</em>}</li>)}</ul>}
            {avisos.length > 0 && <div className="note-box warn" role="status">{avisos.map((a) => <p key={a}>{a}</p>)}</div>}
            {lista.malas.length > 0 && <div className="note-box warn"><strong>No se entendió:</strong><ul className="aviso-lista">{lista.malas.map((m) => <li key={m.fila}>Renglón {m.fila}: «{m.texto}». {m.motivo}</li>)}</ul></div>}
          </>}
          <div className="aviso-botones">
            <button type="button" className="btn primary" disabled={!lista?.piezas.length} onClick={() => meter(false)}>Agregar a la lista</button>
            {rows.length > 0 && <button type="button" className="btn ghost" disabled={!lista?.piezas.length} onClick={() => meter(true)}>Cambiar toda la lista</button>}
            <button type="button" className="btn ghost" onClick={() => setPaste(false)}>Cerrar</button>
          </div>
        </div>
      )}
      <ul className="pz-rows">
        {rows.map((r, i) => (
          <li key={i}>
            <div className="pz-top">
              <input aria-label={`Nombre de la pieza ${i + 1}`} value={r.n} placeholder="Nombre de la pieza" onChange={(e) => set(i, { n: e.target.value })} />
              <button type="button" className="icon-btn" aria-label={`Quitar ${r.n || 'pieza'}`} onClick={() => setRows((x) => x.filter((_, k) => k !== i))}><Trash2 aria-hidden /></button>
            </div>
            <div className="pz-nums">
              <label><span>Largo</span><input inputMode="decimal" value={r.l} onChange={(e) => medida(i, { l: e.target.value })} /></label>
              <label><span>Ancho</span><input inputMode="decimal" value={r.a} onChange={(e) => medida(i, { a: e.target.value })} /></label>
              <label><span>Cant.</span><input inputMode="numeric" value={r.q} onChange={(e) => set(i, { q: e.target.value })} /></label>
            </div>
            <div className="pz-opts">
              <select aria-label={`Canto de ${r.n || 'la pieza'}`} value={r.e} disabled={r.mdf} onChange={(e) => set(i, { e: e.target.value })}>
                {!EDGES.some(([v]) => v === r.e) && <option value={r.e}>{edgeText(r.e)}</option>}
                {EDGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label className="check"><input type="checkbox" checked={r.mdf} onChange={(e) => set(i, { mdf: e.target.checked })} /><span>Fondo 3 mm</span></label>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn ghost" onClick={() => setRows((r) => [...r, { n: '', l: '', a: '', q: '1', e: '----', mdf: false, rest: { fiel: true } }])}><Plus aria-hidden /> Agregar pieza</button>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-end">
        <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>Guardar despiece</button>
      </div>
      {data.source === 'guardado' && <button type="button" className="link-btn" disabled={busy} onClick={() => run(undefined)}>Borrar mis cambios y volver al despiece automático</button>}
    </div>
  )
}
