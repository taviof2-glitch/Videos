import { useEffect, useRef, useState } from 'react'
import { Camera, ListChecks, Receipt } from 'lucide-react'
import { listMaterials, UNITS } from '../data/materials'
import { formatMoney, parseMoney } from '../data/money'
import { cantidad } from '../data/quantity'
import { applyTicket, matchSupplier } from '../data/ticket'
import { listContacts } from '../data/contacts'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Business, PaymentMethod } from '../data/types'
import { readTicket, type TicketRead } from '../sync/assistant'
import { METHODS } from './forms'
import JobSelect from './JobSelect'
import { shrinkPhoto } from './photoShrink'

type Line = { key: string; include: boolean; materialId: string; name: string; unit: string; qty: string; price: string; text: string }

const toInput = (c: number) => (c > 0 ? (c / 100).toFixed(2) : '')
/** Cantidad escrita con punto o con coma («2,5»). */
const num = (s: string) => parseFloat(s.replace(',', '.'))
const fileBase64 = (file: File) => new Promise<string>((ok, bad) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] ?? '')
  r.onerror = () => bad(new Error('No se pudo leer el archivo'))
  r.readAsDataURL(file)
})

/**
 * Foto del ticket de compra → material del taller y gasto. El asistente lee el ticket; aquí se revisa cada línea
 * (a qué material corresponde, cantidad y precio) y solo se registra al confirmar.
 * Con `prices` lee la lista de precios del proveedor (foto o PDF): solo guarda precios, sin sumar existencia ni gasto.
 * Con `photo` lee esa foto al abrir, sin pedir otra (la que ya se le mandó al asistente).
 * Con `forJob` (se abrió desde una obra) el gasto ya viene cargado a esa obra.
 */
export default function TicketReader({ business, onDone, onClose, prices = false, forJob = '', photo }: { photo?: { data: string; preview: string }; business: Business; onDone?: (msg: string, expenseId?: string) => void; onClose?: () => void; prices?: boolean; forJob?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const materials = listMaterials(business)
  const suppliers = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id])
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [read, setRead] = useState<TicketRead>()
  const [lines, setLines] = useState<Line[]>([])
  const [supplier, setSupplier] = useState('')
  const [total, setTotal] = useState('')
  const [withExpense, setWithExpense] = useState(true)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [jobId, setJobId] = useState(forJob)
  const money = (c: number) => formatMoney(c, business.currency)
  const knownSupplier = supplier.trim() ? matchSupplier(supplier, suppliers ?? []) : undefined

  async function pick(file?: File, tomada?: { data: string; preview: string }) {
    if (!file && !tomada) return
    setError('')
    setRead(undefined)
    setBusy(true)
    try {
      // Más resolución que otras fotos: los tickets tienen letra chica.
      const isPdf = prices && file?.type === 'application/pdf'
      if (isPdf && file.size > 2_900_000) throw new Error('El PDF pesa demasiado. Manda una foto de la hoja que te interesa.')
      const foto = tomada ?? (isPdf ? { data: await fileBase64(file), preview: '' } : await shrinkPhoto(file!, 1800, 0.85))
      setPreview(foto.preview)
      const r = await readTicket({ image: foto.data, ...(isPdf && { mediaType: 'application/pdf' }), ...(prices && { kind: 'lista' as const }), materials: materials.map((m) => ({ id: m.id, name: m.name, unit: m.unit })), suppliers: (suppliers ?? []).map((c) => c.name) })
      setRead(r)
      setSupplier(r.supplier)
      setTotal(toInput(r.totalCents))
      setLines(r.lines.map((l, i) => ({ key: String(i), include: l.isMaterial, materialId: l.materialId, name: l.name, unit: UNITS.includes(l.unit) ? l.unit : 'piezas', qty: prices ? '1' : String(l.quantity || ''), price: toInput(l.unitCents), text: l.text })))
    } catch (e) {
      setError(e instanceof Error ? e.message : prices ? 'No se pudo leer la lista' : 'No se pudo leer el ticket')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  // La foto que ya venía se lee una sola vez, cuando ya se sabe quiénes son los proveedores.
  const leida = useRef<string>(undefined)
  useEffect(() => {
    if (!photo || !suppliers || leida.current === photo.data) return
    leida.current = photo.data
    void pick(undefined, photo)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, suppliers])

  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  async function save() {
    setError('')
    const chosen = lines.filter((l) => l.include)
    const parsed = chosen.map((l) => ({ ...l, q: num(l.qty), c: l.price.trim() ? parseMoney(l.price) : 0 }))
    const bad = parsed.find((l) => (prices ? !l.c : !(l.q > 0) || l.c === null))
    if (bad) return setError(`Revisa ${prices ? 'el precio' : 'la cantidad y el precio'} de «${bad.name || bad.text}»`)
    if (prices) {
      if (!parsed.length) return setError('Marca al menos un artículo')
      setBusy(true)
      try {
        const r = await applyTicket(business.id, { supplier, date: read?.date || undefined, pricesOnly: true, lines: parsed.map((l) => ({ materialId: l.materialId, name: l.name, unit: l.unit, quantity: 0, unitCents: l.c ?? 0 })) })
        const n = r.updated + r.created
        setRead(undefined); setLines([]); setPreview('')
        onDone?.(`✓ Lista guardada: ${n} precio${n === 1 ? '' : 's'}${supplier.trim() ? ` de ${supplier.trim()}` : ''} al día${r.created ? ` (${r.created} material${r.created === 1 ? '' : 'es'} nuevo${r.created === 1 ? '' : 's'})` : ''}.${r.prices.length ? ` Precios del cotizador al día: ${r.prices.join('; ')}.` : ''}`)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo guardar')
      } finally {
        setBusy(false)
      }
      return
    }
    // Si el ticket no traía total legible, el gasto es la suma de lo marcado.
    const lineSum = parsed.reduce((s, l) => s + Math.round(l.q * (l.c ?? 0)), 0)
    const amount = (total.trim() ? parseMoney(total) : 0) || lineSum
    if (withExpense && !amount) return setError('Escribe el total del ticket para anotar el gasto')
    setBusy(true)
    try {
      const r = await applyTicket(business.id, {
        supplier, date: read?.date || undefined,
        lines: parsed.map((l) => ({ materialId: l.materialId, name: l.name, unit: l.unit, quantity: l.q, unitCents: l.c ?? 0 })),
        ...(withExpense && amount && { expense: { amountCents: amount, method, jobId: jobId || undefined } }),
      })
      const mats = `${r.updated ? `${r.updated} material${r.updated === 1 ? '' : 'es'} sumado${r.updated === 1 ? '' : 's'}` : ''}${r.updated && r.created ? ', ' : ''}${r.created ? `${r.created} nuevo${r.created === 1 ? '' : 's'}` : ''}`
      const msg = `✓ Ticket registrado${mats ? `: ${mats} al material del taller` : ''}.${r.expense ? ` Gasto de ${money(r.expense.amountCents)} anotado en Gastos (categoría Material).` : ''}${r.prices.length ? ` Precios del cotizador al día: ${r.prices.join('; ')}.` : ''}`
      setRead(undefined)
      setLines([])
      setPreview('')
      onDone?.(msg, r.expense?.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar')
    } finally {
      setBusy(false)
    }
  }

  const sum = lines.filter((l) => l.include).reduce((s, l) => s + Math.round((num(l.qty) || 0) * (parseMoney(l.price) ?? 0)), 0)

  return (
    <section className="card form ticket-reader" aria-label={prices ? 'Leer lista de precios' : 'Leer ticket de compra'}>
      <div className="row-between">
        <h2>{prices ? <ListChecks className="i-inline" aria-hidden /> : <Receipt className="i-inline" aria-hidden />} {prices ? 'Lista de precios del proveedor' : 'Ticket de compra'}</h2>
        {onClose && <button type="button" className="link" onClick={onClose}>Cerrar</button>}
      </div>
      {!read && prices && <p className="muted">Toma la foto de la lista de precios de tu proveedor, o sube la captura o el PDF que te mandó. El asistente saca cada precio y deja al día tu material y el cotizador. No suma existencia ni anota gastos. Tú revisas antes de guardar.</p>}
      {!read && !prices && !(photo && busy) && <p className="muted">Toma la foto del ticket de la maderería o ferretería. El asistente lo lee, suma lo que compraste al material del taller y anota el gasto. Tú revisas antes de guardar.</p>}
      <input ref={input} type="file" {...(prices ? { accept: 'image/*,application/pdf' } : { accept: 'image/*', capture: 'environment' as const })} hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {!read && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
          <Camera aria-hidden /> {prices ? (busy ? 'Leyendo la lista…' : 'Foto o archivo de la lista') : busy ? 'Leyendo el ticket…' : preview ? 'Tomar otra foto' : 'Tomar foto del ticket'}
        </button>
      )}
      {preview && busy && <img src={preview} alt="Ticket" className="ticket-preview" />}

      {read && (
        <>
          <label>Proveedor<input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Ej. Maximaderas" list="ticket-suppliers" /></label>
          <datalist id="ticket-suppliers">{(suppliers ?? []).map((c) => <option key={c.id} value={c.name} />)}</datalist>
          {supplier.trim() && <small className="muted">{knownSupplier ? `Se anota con tu proveedor «${knownSupplier.name}».` : 'Proveedor nuevo: se dará de alta en Proveedores.'}</small>}
          {read.doubts.length > 0 && <ul className="warn-list">{read.doubts.map((d) => <li key={d}>{d}</li>)}</ul>}
          <h3>{prices ? 'Precios que encontró' : 'Lo que compraste'}</h3>
          <ul className="ticket-lines">
            {lines.map((l) => (
              <li key={l.key} className={l.include ? '' : 'off'}>
                <label className="check"><input type="checkbox" checked={l.include} onChange={(e) => set(l.key, { include: e.target.checked })} /><span>{l.text}</span></label>
                {l.include && (
                  <>
                    <label>
                      Es el material
                      <select value={l.materialId} onChange={(e) => set(l.key, { materialId: e.target.value })}>
                        <option value="">Nuevo: {l.name}</option>
                        {materials.map((m) => <option key={m.id} value={m.id}>{m.name} (hay {cantidad(m.stock, m.unit)})</option>)}
                      </select>
                    </label>
                    {!l.materialId && (
                      <div className="two">
                        <label>Nombre<input value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} /></label>
                        <label>Unidad<select value={l.unit} onChange={(e) => set(l.key, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
                      </div>
                    )}
                    <div className={prices ? '' : 'two'}>
                      {!prices && <label>Cantidad<input value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} inputMode="decimal" /></label>}
                      <label>Precio c/u<input value={l.price} onChange={(e) => set(l.key, { price: e.target.value })} inputMode="decimal" placeholder="0.00" /></label>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          {lines.length === 0 && <p className="muted">{prices ? 'No se encontraron artículos en la lista.' : 'No se encontraron artículos en el ticket.'}</p>}
          {!prices && <p className="muted">Suma de lo marcado: {money(sum)}</p>}
          {prices && lines.length > 0 && <p className="muted">{lines.filter((l) => l.include).length} de {lines.length} marcados. Desmarca lo que no uses.</p>}

          {!prices && <label className="check"><input type="checkbox" checked={withExpense} onChange={(e) => setWithExpense(e.target.checked)} /><span>Anotar el gasto en Gastos (categoría Material)</span></label>}
          {!prices && withExpense && (
            <>
              <div className="two">
                <label>Total del ticket<input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" /></label>
                <label>Método<select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
              </div>
              <JobSelect businessId={business.id} value={jobId} onChange={setJobId} />
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quick">
            <button type="button" className="btn ghost" disabled={busy} onClick={() => { setRead(undefined); setLines([]); setPreview('') }}>Descartar</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : prices ? 'Guardar precios' : 'Registrar ticket'}</button>
          </div>
        </>
      )}
      {!read && error && <p className="error" role="alert">{error}</p>}
      {!read && error && photo && !busy && <button type="button" className="btn ghost" onClick={() => void pick(undefined, photo)}>Volver a leer la misma foto</button>}
    </section>
  )
}
