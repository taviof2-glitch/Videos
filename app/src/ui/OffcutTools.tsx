import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { formatMoney } from '../data/money'
import { Lightbulb, Recycle } from 'lucide-react'
import { listOffcuts, offcutColors, planWithOffcuts, setOffcutVeta, applyOffcutPlan, type NeedPiece, type OffcutDraft, type OffcutPlan } from '../data/offcuts'
import { porSobrar } from '../data/sobrantes'
import type { Business, Quote } from '../data/types'
import { explicar } from './forms'
import { useRetazosPropios } from './useRetazosPropios'
import VetaRetazo from './VetaRetazo'

const cm = (mm: number) => Math.round(mm) / 10

/**
 * Retacera desde un despiece: «¿Sale con retacera?» revisa si las piezas caben en los retazos guardados (mismo tipo,
 * grosor y color) y un renglón dice lo que va a sobrar (eso se guarda solo al cortar, ver sobrantes.ts).
 */
export default function OffcutTools({ business, board, fondo, esp, fixed, title, rests: todos, quote, sheetPrice, sheetArea = 2440 * 1220, kerf }: {
  business: Business
  /** Piezas de tablero y de fondo en mm. */
  board: NeedPiece[]
  fondo: NeedPiece[]
  esp: number
  /** Con veta: las piezas no se giran. */
  fixed: boolean
  title: string
  /** La cotización guardada de la que es este mueble. */
  quote?: Quote
  /** Sobrantes aprovechables de todas las hojas: aquí solo se dicen, porque todavía no se corta. Sin esto, no se dicen. */
  rests?: Omit<OffcutDraft, 'color'>[]
  /** Precio de la hoja (pesos) y su área (mm²), para decir cuánto material se ahorra con la retacera. */
  sheetPrice?: number
  sheetArea?: number
  /** Lo que se come el disco en cada corte (mm), el de «Mis costos». */
  kerf: number
}) {
  const propio = useRetazosPropios(business, quote?.job ? quote.id : quote?.transactionId), stock = useMemo(() => listOffcuts(business).filter((o) => !propio(o)), [business, propio])
  // Si ya es obra manda la obra: sus hojas pueden ser otras, y de las que ya se cortaron no va a entrar nada más.
  const esObra = !!todos && !!quote && !!(quote.job || quote.transactionId), deObra = useLiveQuery(() => (esObra ? porSobrar(quote) : null), [esObra, quote, business])
  const rests = (esObra && deObra !== null ? deObra : todos) ?? []
  const colors = offcutColors(stock, 'tablero', esp)
  const [open, setOpen] = useState(false), [medidas, setMedidas] = useState(false)
  const [elegido, setColor] = useState<string>(), color = elegido ?? colors[0] ?? ''
  const [revisa, setRevisa] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  // Sugerencia automática: cuántas piezas de este mueble saldrían de la retacera (de cualquier color) y cuánto se ahorra.
  const hint = useMemo(() => {
    if (!stock.some((o) => o.kind === 'tablero' && o.esp === esp) || !board.length) return undefined
    const p = planWithOffcuts(board, stock, { kind: 'tablero', esp }, { fixed, kerf })
    const pieces = p.used.flatMap((u) => u.pieces)
    if (!pieces.length) return undefined
    const area = pieces.reduce((s, x) => s + x.l * x.a, 0)
    return { count: pieces.length, all: p.fits, savedCents: sheetPrice ? Math.round((area / sheetArea) * sheetPrice * 100) : 0 }
  }, [stock, board, esp, fixed, kerf, sheetPrice, sheetArea])

  // Sale de lo que hay ahora en la retacera: al decir por dónde corre la veta de un retazo se revisa otra vez.
  const plan = useMemo((): { board: OffcutPlan; fondo?: OffcutPlan } | undefined => (revisa ? {
    board: planWithOffcuts(board, stock, { kind: 'tablero', esp, color: color || undefined }, { fixed, kerf }),
    ...(fondo.length > 0 && { fondo: planWithOffcuts(fondo, stock, { kind: 'fondo', esp: 3 }, { kerf }) }),
  } : undefined), [revisa, board, fondo, stock, esp, color, fixed, kerf])
  const check = () => { setMsg(undefined); setRevisa(true) }

  const fail = (e: unknown) => setMsg({ ok: false, text: explicar(e, 'guardar el retazo') })

  async function use() {
    if (!plan) return
    setBusy(true)
    try {
      // Tablero y fondo en un solo guardado: si falla no queda la mitad hecha.
      await applyOffcutPlan(business.id, { used: [...plan.board.used, ...(plan.fondo?.used ?? [])], leftovers: [...plan.board.leftovers, ...(plan.fondo?.leftovers ?? [])] }, title)
      setRevisa(false)
      setMsg({ ok: true, text: 'Listo: se quitaron de la retacera los retazos usados y se guardó lo que les sobra.' })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const result = plan && (
    <div>
      {plan.board.dudosos.map((o) => <VetaRetazo key={o.id} medida={`${cm(o.l)} × ${cm(o.a)} cm`} onResponde={(x) => void setOffcutVeta(business.id, o.id, x).catch(fail)} />)}
      {[['Tablero', plan.board] as const, ...(plan.fondo ? [['Fondo', plan.fondo] as const] : [])].map(([label, p]) => (
        <div key={label}>
          {p.candidates === 0 ? (
            <p className="note-box bad">{label}: no tienes retazos de {label === 'Fondo' ? 'fondo de 3 mm' : `${esp} mm${color ? ` color ${color}` : ''}`} en la retacera.</p>
          ) : p.dudosos.length === p.candidates ? null : p.fits ? (
            <p className="note-box">✓ <strong>{label}: sí sale con retacera.</strong> Usa {p.used.length} {p.used.length === 1 ? 'retazo' : 'retazos'}.</p>
          ) : (
            <p className="note-box bad"><strong>{label}: no sale todo.</strong> Salen {p.used.reduce((a, u) => a + u.pieces.length, 0)} piezas de retazos; faltan {p.missing.length}: {p.missing.slice(0, 6).map((m) => `${m.n} ${cm(m.l)}×${cm(m.a)}`).join(', ')}{p.missing.length > 6 ? '…' : ''}.</p>
          )}
          {p.used.length > 0 && (
            <ul className="plain-list">
              {p.used.map((u) => (
                <li key={u.offcut.id}><strong>Retazo {cm(u.offcut.l)} × {cm(u.offcut.a)} cm</strong>{u.offcut.from ? <small className="muted"> (de {u.offcut.from})</small> : ''}: {u.pieces.map((x) => `${x.n} ${cm(x.l)}×${cm(x.a)}`).join(', ')}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {(plan.board.used.length > 0 || (plan.fondo?.used.length ?? 0) > 0) && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => void use()}>
          {plan.board.fits && (!plan.fondo || plan.fondo.fits) ? 'Hacerlo con retacera (quitar los retazos usados)' : 'Usar estos retazos (el resto, de hoja nueva)'}
        </button>
      )}
    </div>
  )

  return (
    <section className="card form">
      <h2><Recycle className="i-inline" aria-hidden /> Retacera</h2>
      {hint && <p className="note-box"><Lightbulb className="i-inline" aria-hidden /> {hint.all ? 'Todo el tablero de este mueble' : `${hint.count} ${hint.count === 1 ? 'pieza' : 'piezas'} de este mueble`} {hint.all ? 'sale' : 'salen'} de tu retacera de {esp} mm{hint.savedCents ? ` (≈ ${formatMoney(hint.savedCents, business.currency)} de material)` : ''}. Revisa el color con «¿Sale con retacera?».</p>}
      <div className="quick">
        <button type="button" className={`btn ${open ? 'primary' : 'ghost'}`} aria-expanded={open} onClick={() => { setOpen(!open); setRevisa(false) }}>¿Sale con retacera?</button>
      </div>
      {open && (
        <>
          <p className="muted">Revisa si las piezas de este mueble salen de los retazos guardados de {esp} mm.</p>
          <label>Color
            <select value={color} onChange={(e) => { setColor(e.target.value); setRevisa(false) }}>
              <option value="">Cualquier color</option>
              {colors.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost" onClick={check}>Revisar</button>
          {result}
        </>
      )}
      {rests.length > 0 && (
        <>
          <p className="muted">{rests.length === 1 ? 'Sobrará 1 pedazo que sirve. Se guarda solo' : `Sobrarán ${rests.length} pedazos que sirven. Se guardan solos`} cuando marques cortada la hoja en la obra. <button type="button" className="link" aria-expanded={medidas} onClick={() => setMedidas(!medidas)}>{medidas ? 'Ocultar medidas' : 'Ver medidas'}</button></p>
          {medidas && <ul className="plain-list">{rests.map((r, i) => <li key={i}>Hoja {r.sheet} · {r.kind === 'fondo' ? 'Fondo 3 mm' : `Tablero ${r.esp} mm`}: <strong>{cm(r.l)} × {cm(r.a)} cm</strong></li>)}</ul>}
        </>
      )}
      {msg && <p className={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </section>
  )
}
