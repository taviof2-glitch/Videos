import { useState } from 'react'
import type { JobItem } from '../data/jobs'
import { listMaterials } from '../data/materials'
import { applyMaterialUse, boardColor, planMaterialUse, skippedText, undoMaterialUse, materialUseCost, type OffcutDraft, type UseLine } from '../data/materialUse'
import { clashNote } from '../data/materialNeeds'
import { formatMoney } from '../data/money'
import { cantidad, sameUnit } from '../data/quantity'
import type { Business } from '../data/types'
import { explicar } from './forms'

/** Se dijo a propósito que ese renglón no se descuenta (distinto de «falta elegir el color»). */
const NO = 'no'

/** Material de la obra: con su despiece se descuenta del taller y los sobrantes quedan como retazos. */
export default function MaterialUseCard({ business, item }: { business: Business; item: JobItem }) {
  const use = item.job.materialUse
  const plan = item.quote ? planMaterialUse(business, item.quote) : undefined
  const materials = listMaterials(business)
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<(UseLine & { qtyText: string })[]>([])
  const [offcuts, setOffcuts] = useState<(OffcutDraft & { keep: boolean })[]>([])
  const [busy, setBusy] = useState(false)
  // Mientras no se escriba a mano, el color de los retazos sigue a la hoja elegida.
  const [typed, setTyped] = useState<string>()
  const color = typed ?? boardColor(lines, materials, item.quote?.color)
  const [colorFondo, setColorFondo] = useState('Blanco')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  // Los que entraron solos al marcar cortada cada hoja: aquí ya no se ofrecen.
  const solos = Object.values(item.job.sobras ?? {}).flatMap((s) => s.ids ?? []).filter((i) => !i.mio && !use?.offcutIds.includes(i.id)).length
  const yaSolos = solos > 0 && <p className="muted">{solos === 1 ? '1 retazo de esta obra ya se guardó solo' : `${solos} retazos de esta obra ya se guardaron solos`} al cortar.</p>
  const money = (c: number) => formatMoney(c, business.currency)

  if (use) {
    return (
      <section className="note-box">
        <strong>Material descontado del taller</strong>
        <ul className="plain-list">{use.lines.map((l, i) => <li key={i}>{cantidad(l.qty, l.unit)} · {l.name}</li>)}</ul>
        {!!use.skipped?.length && <p>No se descontó: {skippedText(use.skipped)}. Si ya lo tienes en Material del taller, toca «Deshacer» y vuelve a descontar.</p>}
        {materialUseCost(use) > 0 && <p className="muted">Vale aprox. {money(materialUseCost(use))} (al mejor precio de tus proveedores).</p>}
        {use.offcutIds.length > 0 && <p className="muted">Dejó {use.offcutIds.length === 1 ? '1 retazo' : `${use.offcutIds.length} retazos`} en Material del taller.</p>}
        {yaSolos}
        <button type="button" className="link" disabled={busy} onClick={() => { setBusy(true); void undoMaterialUse(business.id, item.id).then(() => setMsg('Listo: el material regresó al taller.'), (e) => setError(explicar(e, 'regresar el material'))).finally(() => setBusy(false)) }}>Deshacer (regresar al taller)</button>
        {msg && <p className="success" role="status">{msg}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    )
  }
  if (!plan) return <p className="muted">Esta obra no tiene despiece guardado: el material se descuenta a mano en «Material del taller».</p>

  if (!open) {
    return (
      <button type="button" className="btn ghost" onClick={() => {
        setLines(plan.lines.map((l) => ({ ...l, qtyText: String(l.qty) })))
        setOffcuts(plan.offcuts.map((o) => ({ ...o, keep: true })))
        setOpen(true)
        setMsg('')
      }}>Descontar material del taller (según el despiece)</button>
    )
  }

  async function save() {
    setError('')
    if (lines.some((l) => l.choose && !l.materialId)) return setError('Elige el color de los tableros marcados, o «No descontar».')
    setBusy(true)
    try {
      // Lo que no está en el taller también va: queda anotado en la obra que no se descontó.
      const chosen = lines.map((l) => ({ ...l, qty: parseFloat(l.qtyText.replace(',', '.')) || 0 })).filter((l, i) => l.qty > 0 && l.materialId !== NO && (l.materialId || !plan?.lines[i]?.materialId))
      const van = (keep: boolean) => offcuts.filter((o) => o.keep === keep).map(({ keep: _k, ...o }) => ({ ...o, color: (o.kind === 'fondo' ? colorFondo : o.color || color).trim() || 'Sin color' }))
      await applyMaterialUse(business.id, item.id, chosen, van(true), van(false))
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descontar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card form">
      <h3>Material que lleva esta obra</h3>
      <p className="muted">Sale del despiece. Revisa a qué material del taller corresponde cada cosa; lo que no tengas registrado no se descuenta.</p>
      <ul className="ticket-lines">
        {lines.map((l, i) => {
          const shop = materials.find((m) => m.id === l.materialId)
          return (
          <li key={i}>
            <strong>{l.name}</strong>
            <div className="two">
              <label>Del taller
                <select value={l.materialId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, materialId: e.target.value } : x)))}>
                  {l.choose ? <><option value="">Elige el color…</option><option value={NO}>No descontar</option></> : <option value="">No descontar</option>}
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.name} (hay {cantidad(m.stock, m.unit)})</option>)}
                </select>
              </label>
              <label>Cantidad ({l.unit})<input value={l.qtyText} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qtyText: e.target.value } : x)))} inputMode="decimal" /></label>
            </div>
            {l.choose && !l.materialId && <p className="notice warn">No se sabe qué color lleva: elige la hoja que se usó. Si no está en la lista, pon «No descontar».</p>}
            {shop && !sameUnit(l.unit, shop.unit) && <p className="notice warn">{clashNote(l.unit, shop.unit)} No se va a descontar.</p>}
          </li>
          )
        })}
      </ul>
      {yaSolos}
      {offcuts.length > 0 && (
        <>
          <h3>Retazos que sobran</h3>
          <p className="muted">Lo que queda de cada hoja según el acomodo del corte (aproximado). Se guardan en la retacera con su color y grosor; desmarca los que no vayas a guardar.</p>
          <div className="two">
            <label>Color del tablero<input value={color} onChange={(e) => setTyped(e.target.value)} placeholder="Ej. Blanco, Nogal Tzalam" /></label>
            {offcuts.some((o) => o.kind === 'fondo') && <label>Color del fondo<input value={colorFondo} onChange={(e) => setColorFondo(e.target.value)} /></label>}
          </div>
          <ul className="plain-list">
            {offcuts.map((o, i) => (
              <li key={i}><label className="check"><input type="checkbox" checked={o.keep} onChange={(e) => setOffcuts(offcuts.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))} /><span>Hoja {o.sheet} · {o.kind === 'fondo' ? 'Fondo' : 'Tablero'} {o.esp} mm: <strong>{o.l / 10} × {o.a / 10} cm</strong>{o.color ? ` · ${o.color}` : ''}</span></label></li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>Cancelar</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : 'Descontar del taller'}</button>
      </div>
    </section>
  )
}
