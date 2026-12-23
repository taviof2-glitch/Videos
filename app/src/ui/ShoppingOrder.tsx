import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { listContacts } from '../data/contacts'
import { orderMessage, orderRows, type BuyLine } from '../data/purchaseList'
import { cantidad } from '../data/quantity'
import { whatsappLink } from '../data/reminder'
import { listShop, sameSupplier } from '../data/shoppingNotes'
import { matchSupplier } from '../data/ticket'
import type { Business } from '../data/types'
import { useAtras } from './useAtras'
import { useOverlay } from './useOverlay'

/**
 * Pedido por WhatsApp con lo apuntado y lo que calculó la app: se elige a quién y qué va. Lo que parece repetido sale sin
 * marcar y se dice por qué. Solo abre WhatsApp con el mensaje escrito: lo manda la persona.
 */
export default function ShoppingOrder({ business, calc = [], supplier: first = '', onClose }: { business: Business; calc?: BuyLine[]; supplier?: string; onClose: () => void }) {
  const [supplier, setSupplier] = useState(first)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [copied, setCopied] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useOverlay(true, onClose, box)
  useAtras(true, onClose)
  const mine = useLiveQuery(() => listShop(business.id), [business.id])
  const contacts = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id]) ?? []
  const names: string[] = []
  for (const s of [first, ...calc.map((l) => l.supplier), ...(mine ?? []).map((l) => (l.done ? '' : l.supplier ?? '')), ...contacts.map((c) => c.name)]) if (s && !names.some((x) => sameSupplier(x, s))) names.push(s)
  const rows = orderRows(supplier, calc, mine ?? []).map((r) => ({ ...r, on: picked[`${supplier}|${r.key}`] ?? r.on }))
  const go = rows.filter((r) => r.on)
  const text = orderMessage(business.name, go.flatMap((r) => (r.calc ? [r.calc] : [])), go.flatMap((r) => (r.calc ? [] : [r.text])))
  const contact = supplier ? matchSupplier(supplier, contacts) : undefined
  const copy = () => { void navigator.clipboard.writeText(text).then(() => setCopied('Copiado.'), () => setCopied('No se pudo copiar en este teléfono.')) }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Pedido por WhatsApp" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className="sheet shop-sheet">
        <h2>Pedido por WhatsApp</h2>
        {names.length > 0 && (
          <div className="chips" role="group" aria-label="A quién se le pide">
            <button type="button" className={`chip ${supplier ? '' : 'on'}`} aria-pressed={!supplier} onClick={() => setSupplier('')}>Elegir en WhatsApp</button>
            {names.map((s) => <button key={s} type="button" className={`chip ${sameSupplier(s, supplier) ? 'on' : ''}`} aria-pressed={sameSupplier(s, supplier)} onClick={() => setSupplier(s)}>{s}</button>)}
          </div>
        )}
        {mine && rows.length === 0 && <p className="empty-line">No hay nada pendiente para {supplier || 'pedir'}.</p>}
        <ul className="shop-order">
          {rows.map((r) => (
            <li key={r.key}>
              <label className="check">
                <input type="checkbox" checked={r.on} onChange={(e) => { setCopied(''); setPicked((p) => ({ ...p, [`${supplier}|${r.key}`]: e.target.checked })) }} />
                <span>{r.text}<small className="muted">{r.from === 'obras' ? `${r.calc?.need ? 'Para las obras' : 'Queda poco en el taller'}${supplier && !r.calc?.supplier ? ', sin proveedor' : ''}` : 'Lo apuntaste tú'}</small></span>
              </label>
              {r.alike && <small className="shop-alike">Se parece a lo que la app ya puso: {cantidad(r.alike.buy, r.alike.unit)} de «{r.alike.name}». Márcalo solo si es aparte.</small>}
            </li>
          ))}
        </ul>
        {supplier && !contact?.phone && <small className="muted">{supplier} no tiene teléfono guardado: en WhatsApp eliges a quién mandarlo.</small>}
        {copied && <p className="notice" role="status">{copied}</p>}
        {go.length > 0
          ? <a className="btn sale" href={whatsappLink(text, contact?.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp con {go.length === 1 ? '1 cosa' : `${go.length} cosas`}</a>
          : <button type="button" className="btn sale" disabled>Marca lo que vas a pedir</button>}
        <div className="quick">
          <button type="button" className="btn ghost" onClick={onClose}>Cerrar</button>
          <button type="button" className="btn ghost" disabled={!go.length} onClick={copy}>Copiar el texto</button>
        </div>
      </div>
    </div>
  )
}
