import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { formatMoney, parseMoney } from '../data/money'
import { formatQuantity, parseQuantity, roundQty } from '../data/quantity'
import type { Business, Product, ProductVariant } from '../data/types'
import { ATTR_PRESETS, hasKnownFactors, suggestedPrice, variantFactor, WOODS } from '../data/woods'
import { cleanAttributes, listVariants, removeVariants, setVariantAttributes, updateVariants, variantCombos, type VariantChanges } from '../data/variants'
import { haptic } from '../ui/celebrate'

type AttrRow = { name: string; values: string }
const toAttrs = (rows: AttrRow[]) => rows.map((r) => ({ name: r.name, values: r.values.split(',') }))
const centsToInput = (c?: number) => (c === undefined ? '' : (c / 100).toFixed(2))

/** Pestaña «Variantes» de un producto: atributos, combinaciones y los datos de cada una. */
export default function ProductVariants({ business, product }: { business: Business; product: Product }) {
  const variants = useLiveQuery(() => listVariants(product.id), [product.id])
  const [rows, setRows] = useState<AttrRow[]>(() => product.variantAttributes?.map((a) => ({ name: a.name, values: a.values.join(', ') })) ?? [{ name: '', values: '' }])
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)

  let preview = ''
  try {
    const n = variantCombos(cleanAttributes(toAttrs(rows))).length
    preview = n === 1 ? '1 variante' : `${n} variantes`
  } catch {
    preview = ''
  }

  async function generate() {
    setBusy(true)
    setMessage(undefined)
    try {
      const r = await setVariantAttributes(product.id, toAttrs(rows))
      const parts = [r.created ? `${r.created} nuevas` : '', r.removed ? `${r.removed} quitadas` : ''].filter(Boolean)
      setMessage({
        ok: true,
        text: `Variantes listas${parts.length ? ` (${parts.join(', ')})` : ''}.${r.movedStock ? ` Las ${formatQuantity(r.movedStock)} piezas que tenía el producto quedaron en la primera variante: repártelas abajo.` : ''}`,
      })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudieron crear las variantes' })
    }
    setBusy(false)
  }

  async function remove() {
    setMessage(undefined)
    try {
      await removeVariants(product.id)
      setRows([{ name: '', values: '' }])
      setMessage({ ok: true, text: 'El producto ya no tiene variantes.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudieron quitar' })
    }
    setConfirmRemove(false)
  }

  return (
    <>
      <section className="card form">
        <h2>Atributos</h2>
        <p className="muted">Por ejemplo <strong>Acabado</strong>: Natural, Nogal y <strong>Tamaño</strong>: Chico, Grande. Se crea una variante por combinación, cada una con sus existencias.</p>
        {rows.map((r, i) => (
          <div key={i} className="attr-row">
            <label>
              Atributo {i + 1}
              <input value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={i === 0 ? 'Ej. Acabado' : 'Ej. Tamaño'} />
            </label>
            <label>
              Valores, separados por coma
              <input value={r.values} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))} placeholder={i === 0 ? 'Natural, Nogal' : 'Chico, Grande'} />
            </label>
            {rows.length > 1 && (
              <button type="button" className="btn danger-text small" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Quitar atributo</button>
            )}
          </div>
        ))}
        {rows.length < 2 && <button type="button" className="btn ghost small" onClick={() => setRows([...rows, { name: '', values: '' }])}>+ Otro atributo</button>}
        <div className="chips wrap" aria-label="Atajos">
          {ATTR_PRESETS.filter((p) => !rows.some((r) => r.name.trim().toLowerCase() === p.name.toLowerCase())).map((p) => (
            <button key={p.name} type="button" className="chip" disabled={rows.every((r) => r.name.trim()) && rows.length >= 2} onClick={() => {
              const row = { name: p.name, values: p.values.join(', ') }
              const empty = rows.findIndex((r) => !r.name.trim() && !r.values.trim())
              setRows(empty >= 0 ? rows.map((r, j) => (j === empty ? row : r)) : [...rows, row].slice(0, 2))
            }}>+ {p.label}</button>
          ))}
        </div>
        {rows.some((r) => /madera/i.test(r.name)) && <small className="muted">Maderas que conozco (puedes escribir otras): {WOODS.map(([n]) => n).join(', ')}.</small>}
        <button type="button" className={product.hasVariants ? 'btn ghost' : 'btn primary'} disabled={busy} onClick={() => void generate()}>
          {product.hasVariants ? 'Actualizar variantes' : 'Crear variantes'}{preview ? ` (${preview})` : ''}
        </button>
        {message && <p className={message.ok ? 'success-text' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      </section>

      {product.hasVariants && variants && <VariantList business={business} product={product} variants={variants} />}

      {product.hasVariants &&
        (confirmRemove ? (
          <section className="card confirm">
            <p>¿Quitar todas las variantes? Solo se puede si todas están en 0; el producto vuelve a llevar una sola cantidad.</p>
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setConfirmRemove(false)}>Cancelar</button>
              <button type="button" className="btn expense" onClick={() => void remove()}>Sí, quitar</button>
            </div>
          </section>
        ) : (
          <button type="button" className="btn danger-text" onClick={() => setConfirmRemove(true)}>Quitar variantes</button>
        ))}
    </>
  )
}

/** Lo que se está escribiendo en una variante. `base` = existencias que había cuando se empezó a cambiar la cantidad. */
type Draft = { stock: string; min: string; price: string; cost: string; barcode: string; base: number }
const draftOf = (v: ProductVariant): Draft => ({ stock: String(v.stock), min: v.minStock ? String(v.minStock) : '', price: centsToInput(v.priceCents), cost: centsToInput(v.costCents), barcode: v.barcode, base: v.stock })
const stockTouched = (d: Draft) => d.stock.trim() !== String(d.base)
const isDirty = (d: Draft, v: ProductVariant) => { const o = draftOf(v); return stockTouched(d) || d.min !== o.min || d.price !== o.price || d.cost !== o.cost || d.barcode !== o.barcode }

/** Lo que cambió en una variante, listo para guardar; lanza si algo no es un número. */
function changesOf(d: Draft, v: ProductVariant): VariantChanges {
  const o = draftOf(v)
  const out: VariantChanges = {}
  if (stockTouched(d)) {
    const qty = parseQuantity(d.stock)
    if (qty === null) throw new Error('la cantidad debe ser un número (0 o más)')
    out.stockDelta = roundQty(qty - d.base)
  }
  if (d.min !== o.min) {
    const min = d.min.trim() ? parseQuantity(d.min) : 0
    if (min === null) throw new Error('el mínimo debe ser un número (0 o más)')
    out.minStock = min
  }
  for (const [key, text, was, what] of [['priceCents', d.price, o.price, 'el precio'], ['costCents', d.cost, o.cost, 'el costo']] as const) {
    if (text === was) continue
    const cents = text.trim() ? parseMoney(text) : null
    if (text.trim() && cents === null) throw new Error(`${what} no es válido`)
    out[key] = cents
  }
  if (d.barcode !== o.barcode) out.barcode = d.barcode
  return out
}

/** Todas las variantes con un solo «Guardar variantes». Lo escrito se queda aunque una venta mueva existencias mientras tanto. */
function VariantList({ business, product, variants }: { business: Business; product: Product; variants: ProductVariant[] }) {
  // Solo las variantes con cambios sin guardar; las demás siguen solas lo que haya en el inventario.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const shown = (v: ProductVariant): Draft => {
    const d = drafts[v.id]
    if (!d) return draftOf(v)
    // Si no se tocó la cantidad, se enseña la de ahora (pudo entrar una venta o una compra).
    return stockTouched(d) ? d : { ...d, stock: String(v.stock), base: v.stock }
  }
  const dirty = variants.filter((v) => drafts[v.id] && isDirty(shown(v), v))

  function change(v: ProductVariant, patch: Partial<Draft>) {
    setMessage(undefined)
    const next = { ...shown(v), ...patch }
    setDrafts((all) => {
      const { [v.id]: _old, ...rest } = all
      return isDirty(next, v) ? { ...rest, [v.id]: next } : rest
    })
  }

  async function save(list: { id: string; changes: VariantChanges }[], done: string) {
    setBusy(true)
    setMessage(undefined)
    try {
      await updateVariants(list)
      setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !list.some((x) => x.id === id))))
      haptic()
      setMessage({ ok: true, text: done })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar' })
    }
    setBusy(false)
  }

  function saveAll() {
    const list: { id: string; changes: VariantChanges }[] = []
    for (const v of dirty) {
      try {
        list.push({ id: v.id, changes: changesOf(shown(v), v) })
      } catch (err) {
        return setMessage({ ok: false, text: `«${v.name}»: ${err instanceof Error ? err.message : 'revisa los datos'}` })
      }
    }
    void save(list, list.length === 1 ? 'Variante guardada.' : `${list.length} variantes guardadas.`)
  }

  return (
    <section className="card">
      <h2>Variantes · {formatQuantity(product.stock)} en total</h2>
      {variants.some((v) => hasKnownFactors(v.values)) && product.priceCents > 0 && (
        <div className="note-box stack">
          <span>Precios sugeridos a partir de {formatMoney(product.priceCents, business.currency)} (pino, mediana): {variants.map((v) => `${v.name} ${formatMoney(suggestedPrice(product.priceCents, v.values), business.currency)}`).join(' · ')}</span>
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => void save(variants.map((v) => ({ id: v.id, changes: { priceCents: variantFactor(v.values) === 1 ? null : suggestedPrice(product.priceCents, v.values) } })), 'Precios puestos. Cámbialos abajo si alguno no te cuadra.')}>Poner estos precios</button>
        </div>
      )}
      <p className="muted">Precio y costo vacíos = los del producto.</p>
      <ul className="variant-list">
        {variants.map((v) => <VariantRow key={v.id} variant={v} draft={shown(v)} onChange={(patch) => change(v, patch)} product={product} currency={business.currency} />)}
      </ul>
      {message && <p className={message.ok ? 'success' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <button type="button" className="btn primary sticky-save" disabled={busy || dirty.length === 0} onClick={saveAll}>
        {busy ? 'Guardando…' : dirty.length > 1 ? `Guardar variantes (${dirty.length})` : 'Guardar variantes'}
      </button>
    </section>
  )
}

function VariantRow({ variant: v, draft: d, onChange, product, currency }: { variant: ProductVariant; draft: Draft; onChange: (patch: Partial<Draft>) => void; product: Product; currency: string }) {
  const label = v.name
  return (
    <li className="form">
      <strong>{label}</strong>
      <div className="two">
        <label>
          Existencias
          <input value={d.stock} onChange={(e) => onChange({ stock: e.target.value })} inputMode="decimal" aria-label={`Existencias de ${label}`} />
        </label>
        <label>
          Precio
          <input value={d.price} onChange={(e) => onChange({ price: e.target.value })} inputMode="decimal" placeholder={formatMoney(product.priceCents, currency)} aria-label={`Precio de ${label}`} />
        </label>
      </div>
      <details className="mini-fold">
        <summary>Mínimo, costo y código</summary>
        <div className="form">
          <div className="two">
            <label>
              Mínimo
              <input value={d.min} onChange={(e) => onChange({ min: e.target.value })} inputMode="decimal" placeholder="0" aria-label={`Mínimo de ${label}`} />
            </label>
            <label>
              Costo
              <input value={d.cost} onChange={(e) => onChange({ cost: e.target.value })} inputMode="decimal" placeholder={formatMoney(product.costCents, currency)} aria-label={`Costo de ${label}`} />
            </label>
          </div>
          <label>
            Código de barras
            <input value={d.barcode} onChange={(e) => onChange({ barcode: e.target.value })} inputMode="numeric" placeholder="Opcional" aria-label={`Código de ${label}`} />
          </label>
        </div>
      </details>
    </li>
  )
}
