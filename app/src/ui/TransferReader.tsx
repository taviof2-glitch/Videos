import { useMemo, useRef, useState } from 'react'
import { ImageUp } from 'lucide-react'
import { formatDay } from '../data/dates'
import { recordIncomingPayment, type IncomingItem } from '../data/incoming'
import { formatMoney, parseMoney } from '../data/money'
import { matchTransfer, transferKey } from '../data/transfer'
import type { Business } from '../data/types'
import { readTransfer, type TransferRead } from '../sync/assistant'
import { useActor } from './actor'
import { celebrate } from './celebrate'
import { notifyPayment } from './jobNotify'
import MoneyInput from './MoneyInput'
import { shrinkPhoto } from './photoShrink'

const SEEN = 'houselite-transfers'
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[] } catch { return [] } }
const remember = (k: string) => { try { localStorage.setItem(SEEN, JSON.stringify([...seen().filter((x) => x !== k), k].slice(-200))) } catch { /* sin memoria */ } }

/**
 * Foto de la transferencia → pago anotado. El asistente lee la captura que mandó el cliente (monto, fecha, quién pagó);
 * aquí se propone a cuál cobro pendiente corresponde y solo se anota al confirmar.
 */
export default function TransferReader({ business, items, names, onDone }: { business: Business; items: IncomingItem[]; names: Map<string, string>; onDone: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const actor = useActor()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const [read, setRead] = useState<TransferRead>()
  const [pick, setPick] = useState('')
  const [amount, setAmount] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  const options = useMemo(() => (read ? matchTransfer(read, items, names) : []), [read, items, names])
  const chosen = options.find((o) => o.item.id === pick)
  const dup = read && transferKey(read) && seen().includes(transferKey(read))

  async function load(file?: File) {
    if (!file) return
    setError('')
    setRead(undefined)
    setBusy(true)
    try {
      const photo = await shrinkPhoto(file, 1600, 0.85)
      setPreview(photo.preview)
      const r = await readTransfer({ image: photo.data })
      if (!r.isReceipt || !r.amountCents) throw new Error('No parece un comprobante de pago, o no se alcanza a leer el monto. Prueba con otra captura.')
      const best = matchTransfer(r, items, names)[0]
      setRead(r)
      setAmount((r.amountCents / 100).toFixed(2))
      setPick(best && best.score > 0 ? best.item.id : '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el comprobante')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function save() {
    if (!read || !chosen) return setError('Elige de quién es el pago')
    const cents = parseMoney(amount) ?? 0
    setError('')
    setBusy(true)
    try {
      const res = await recordIncomingPayment(business.id, chosen.item, cents, 'transfer')
      if (chosen.item.contactId) void notifyPayment(business, chosen.item.contactId, cents, actor, chosen.item.kind === 'aceptada')
      const k = transferKey(read)
      if (k) remember(k)
      celebrate('Pago anotado')
      setRead(undefined)
      setPreview('')
      onDone(`✓ ${chosen.name || 'El cliente'}: se anotó la transferencia de ${money(cents)}${res.settled || cents === chosen.item.cents ? ' y ya quedó liquidado.' : `. Le falta ${money(chosen.item.cents - cents)}.`}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo anotar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="transfer-reader">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void load(e.target.files?.[0])} />
      {!read && (
        <button type="button" className="btn ghost" disabled={busy} onClick={() => input.current?.click()}>
          <ImageUp aria-hidden /> {busy ? 'Leyendo el comprobante…' : 'Me mandaron la transferencia (subir captura)'}
        </button>
      )}
      {preview && busy && <img src={preview} alt="Comprobante" className="ticket-preview" />}
      {read && (
        <div className="transfer-read">
          <p className="transfer-sum"><strong>{money(read.amountCents)}</strong>{read.date ? ` · ${formatDay(read.date)}` : ''}{read.bank ? ` · ${read.bank}` : ''}</p>
          <small className="muted">{read.payer ? `De: ${read.payer}` : 'No se ve quién pagó'}{read.concept ? ` · «${read.concept}»` : ''}{read.reference ? ` · Ref. ${read.reference}` : ''}</small>
          {dup && <p className="note-box warn" role="note">Ojo: un comprobante con esta misma referencia y monto ya lo anotaste en este teléfono.</p>}
          {read.doubts.length > 0 && <ul className="warn-list">{read.doubts.map((d) => <li key={d}>{d}</li>)}</ul>}
          <fieldset className="transfer-pick">
            <legend>¿De quién es?</legend>
            {options.slice(0, 6).map((o) => (
              <label key={o.item.id} className="check">
                <input type="radio" name="transfer-who" checked={pick === o.item.id} onChange={() => setPick(o.item.id)} />
                <span className="grow"><strong>{o.name || 'Cliente'}</strong> · {o.item.title}<small className="muted"> · debe {money(o.item.cents)}{o.why ? ` · ${o.why}` : ''}</small></span>
              </label>
            ))}
            {options.length > 6 && <small className="muted">Si no está aquí, anótalo desde su renglón con «Ya me pagó».</small>}
          </fieldset>
          <label>Monto a anotar<MoneyInput className="amount" value={amount} onChange={setAmount} placeholder="0.00" /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quick">
            <button type="button" className="btn ghost" disabled={busy} onClick={() => { setRead(undefined); setPreview(''); setError('') }}>Descartar</button>
            <button type="button" className="btn sale" disabled={busy || !chosen} onClick={() => void save()}>{busy ? 'Guardando…' : 'Anotar pago'}</button>
          </div>
        </div>
      )}
      {!read && error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
