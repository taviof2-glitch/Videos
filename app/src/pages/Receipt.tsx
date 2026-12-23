import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBack } from '../ui/from'
import { getContact } from '../data/contacts'
import { contactDebts } from '../data/debts'
import { formatMoney } from '../data/money'
import { buildReceipt, receiptFileName, receiptImageName, receiptText } from '../data/receipt'
import { whatsappLink } from '../data/reminder'
import { getItems, getTransaction } from '../data/transactions'
import { passToJob } from '../data/accept'
import { listQuotes } from '../data/quotes'
import { warrantyUntil } from '../data/jobs'
import type { Business } from '../data/types'
import ShareFiles, { WhatsAppImage } from '../ui/ShareFiles'
import DocPreview from '../ui/DocPreview'
import InvoicePanel from '../ui/InvoicePanel'
import { receiptDesignedPdf, receiptImage } from '../ui/documents'
import { ChevronLeft } from 'lucide-react'

/** S05: venta registrada y comprobante para compartir por WhatsApp (texto), PDF o imagen. */
export default function Receipt({ business }: { business: Business }) {
  const { id = '' } = useParams()
  const fresh = (useLocation().state as { nueva?: boolean } | null)?.nueva === true
  // undefined = cargando, null = no existe
  const data = useLiveQuery(async () => {
    const sale = await getTransaction(id)
    if (!sale || sale.type !== 'sale') return null
    const contact = sale.contactId ? await getContact(sale.contactId) : undefined
    const debt = sale.status === 'credit' && sale.contactId ? (await contactDebts(sale.contactId)).find((i) => i.txn.id === id) : undefined
    // Si la venta salió de una cotización, lo que sigue es su obra.
    const quote = (await listQuotes(sale.businessId)).find((q) => q.transactionId === id)
    return { sale, items: await getItems(id), contact, paidCents: debt?.paidCents ?? 0, quote }
  }, [id])
  const navigate = useNavigate()
  const { state } = useBack('/balance')
  const [error, setError] = useState('')
  const receipt = useMemo(() => (data ? buildReceipt({ business, ...data, warrantyUntil: (data.quote?.job ?? data.sale.job) && warrantyUntil((data.quote?.job ?? data.sale.job)!) }) : undefined), [business, data])

  if (data === undefined) return <p className="loading">Cargando…</p>
  if (data === null || !receipt) {
    return (
      <section className="card">
        <h1>Venta no encontrada</h1>
        <Link to="/balance" className="btn primary">Volver a movimientos</Link>
      </section>
    )
  }

  const { sale, contact, quote } = data
  const money = (c: number) => formatMoney(c, business.currency)
  const jobId = quote?.job ? quote.id : sale.job ? sale.id : undefined
  const text = receiptText(receipt)

  return (
    <>
      <section className="row-between">
        <Link to={`/venta/${sale.id}`} state={state} className="back" aria-label="Ver detalle de la venta"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{fresh ? '¡Venta registrada!' : 'Enviar comprobante'}</h1>
      </section>
      {fresh && <p className="success">✓ {sale.status !== 'credit' ? `${money(sale.amountCents)} cobrados` : data.paidCents > 0 ? `Anticipo de ${money(data.paidCents)} recibido · resta ${money(sale.amountCents - data.paidCents)}` : `${money(sale.amountCents)} fiados`}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <DocPreview render={() => receiptImage(receipt, business.logo)} label="Vista previa del comprobante" deps={[receipt, business.logo]} />

      <WhatsAppImage title={`Comprobante ${receipt.folio}`} text={text} waLink={whatsappLink(text, contact?.phone ?? '', business.country)} image={async () => ({ blob: await receiptImage(receipt, business.logo), filename: receiptImageName(receipt) })} />
      {contact && !contact.phone && <p className="muted">{contact.name} no tiene teléfono: en WhatsApp elegirás a quién enviarlo.</p>}
      <ShareFiles
        title={`Comprobante ${receipt.folio}`}
        text={text}
        pdf={async () => ({ blob: new Blob([(await receiptDesignedPdf(receipt, business.logo)) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), filename: receiptFileName(receipt) })}
        image={async () => ({ blob: await receiptImage(receipt, business.logo), filename: receiptImageName(receipt) })}
      />
      <InvoicePanel business={business} sale={sale} items={data.items} paidCents={data.paidCents} />
      <div className="quick">
        <Link to={`/venta/${sale.id}`} state={state} className="btn ghost">Ver detalle</Link>
        {jobId ? <Link to={`/obras?abrir=${jobId}`} className="btn primary">Ir a la obra</Link>
          : quote ? <button type="button" className="btn primary" onClick={() => void passToJob(quote.id).then(() => navigate(`/obras?abrir=${quote.id}`), (e) => setError(e instanceof Error ? e.message : 'No se pudo pasar a obra'))}>Pasar a obra</button>
            : <Link to="/venta/nueva" state={state} className="btn primary">Registrar otra venta</Link>}
      </div>
    </>
  )
}
