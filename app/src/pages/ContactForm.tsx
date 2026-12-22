import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, MessageCircle, Phone } from 'lucide-react'
import { createContact, deleteContact, findSimilarContact, getContact, listContacts, mergeContacts, updateContact } from '../data/contacts'
import { contactBalance } from '../data/debts'
import { formatMoney } from '../data/money'
import { whatsappLink, whatsappNumber } from '../data/reminder'
import type { Business, Contact, ContactType } from '../data/types'
import ClientHistory from '../ui/ClientHistory'
import Fold from '../ui/Fold'
import QuickReplies from '../ui/QuickReplies'
import { haptic } from '../ui/celebrate'
import { KINDS } from './contactKinds'

/** El aviso sale donde estaba el botón, que en el teléfono queda junto a la barra de abajo: se sube a la vista al aparecer. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'center' })

/** Nuevo contacto (`/clientes/nuevo`) o su ficha (`/clientes/:id`); igual para proveedores. */
export default function ContactForm({ business, type }: { business: Business; type: ContactType }) {
  const { id } = useParams()
  // undefined = cargando, null = no existe
  const contact = useLiveQuery(async () => (id ? ((await getContact(id)) ?? null) : null), [id])

  if (id && contact === undefined) return <p className="loading">Cargando…</p>
  if (id && !contact) {
    return (
      <section className="card">
        <h1>No encontrado</h1>
        <p className="muted">Puede que se haya borrado.</p>
        <Link to={KINDS[type].base} className="btn primary">Volver</Link>
      </section>
    )
  }
  return <Editor key={id ?? 'nuevo'} business={business} type={type} contact={contact ?? undefined} />
}

function Editor({ business, type, contact }: { business: Business; type: ContactType; contact?: Contact }) {
  const kind = KINDS[type]
  const navigate = useNavigate()
  const [name, setName] = useState(contact?.name ?? '')
  const [phone, setPhone] = useState(contact?.phone ?? '')
  const [documentId, setDocumentId] = useState(contact?.documentId ?? '')
  const [notes, setNotes] = useState(contact?.notes ?? '')
  const [address, setAddress] = useState(contact?.address ?? '')
  const [referredBy, setReferredBy] = useState(contact?.referredBy ?? '')
  const [birthday, setBirthday] = useState(contact?.birthday ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  // Al crear: uno que ya existe con ese nombre o teléfono. Se avisa y la persona decide.
  const [similar, setSimilar] = useState<Contact>()

  async function save(force = false) {
    setError('')
    setSaved(false)
    setSaving(true)
    try {
      const input = { name, phone, documentId, notes, address, referredBy, birthday }
      if (contact) {
        await updateContact(contact.id, input)
        haptic()
        setSaved(true)
        setEditOpen(false)
        setSaving(false)
        return
      }
      const twin = force ? undefined : await findSimilarContact(business.id, type, { name, phone })
      if (twin) {
        setSimilar(twin)
        setSaving(false)
        return
      }
      await createContact(business.id, type, input)
      haptic()
      navigate(kind.base, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  async function remove() {
    if (!contact) return
    try {
      await deleteContact(contact.id)
      navigate(kind.base, { replace: true })
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'No se pudo borrar')
      setConfirmDelete(false)
    }
  }

  const form = (
    <form onSubmit={(e) => { e.preventDefault(); void save() }} className={contact ? 'form' : 'card form'} noValidate>
      <label>
        Nombre *
        <input value={name} onChange={(e) => { setName(e.target.value); setSimilar(undefined) }} autoFocus={!contact} />
      </label>
      <label>
        Teléfono
        <input value={phone} onChange={(e) => { setPhone(e.target.value); setSimilar(undefined) }} inputMode="tel" placeholder="Para WhatsApp (opcional)" />
      </label>
      <label>
        Dirección
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={type === 'customer' ? 'Calle, número, colonia' : 'Opcional'} autoComplete="street-address" />
        {type === 'customer' && <small className="hint">Para ir a medir o instalar.</small>}
      </label>
      {type === 'customer' && (
        <div className="two">
          <label>¿Quién lo recomendó?<input value={referredBy} onChange={(e) => setReferredBy(e.target.value)} placeholder="Opcional" /></label>
          <label>Cumpleaños<input type="date" value={birthday ? `2000-${birthday}` : ''} onChange={(e) => setBirthday(e.target.value.slice(5))} /></label>
        </div>
      )}
      <label>
        RFC u otro documento
        <input value={documentId} onChange={(e) => setDocumentId(e.target.value)} placeholder="Opcional" />
      </label>
      <label>
        Notas
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder={type === 'customer' ? 'Ej. medidas de la cocina, dirección de entrega' : 'Ej. días de entrega, condiciones de pago'}
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {similar ? (
        <div className="notice warn dup-notice" role="alert" ref={intoView}>
          <p>Ya tienes a <strong>{similar.name}</strong>{similar.phone ? ` (${similar.phone})` : ''}. ¿Es la misma persona?</p>
          <div className="quick">
            <Link to={`${kind.base}/${similar.id}`} className="btn primary">Abrir su ficha</Link>
            <button type="button" className="btn ghost" disabled={saving} onClick={() => void save(true)}>Guardar de todos modos</button>
          </div>
        </div>
      ) : (
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : contact ? 'Guardar cambios' : `Guardar ${kind.one}`}
        </button>
      )}
    </form>
  )

  if (!contact) {
    return (
      <>
        <section className="row-between">
          <Link to={kind.base} className="back" aria-label={`Volver a ${kind.title.toLowerCase()}`}><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
          <h1 className="grow">Nuevo {kind.one}</h1>
        </section>
        {form}
      </>
    )
  }

  const hasPhone = !!whatsappNumber(contact.phone, business.country)
  return (
    <>
      <section className="row-between">
        <Link to={kind.base} className="back" aria-label={`Volver a ${kind.title.toLowerCase()}`}><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{contact.name}</h1>
      </section>

      {hasPhone ? (
        <div className="quick contact-actions">
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="btn ghost"><Phone className="i-inline" aria-hidden /> Llamar</a>
          <a href={whatsappLink('', contact.phone, business.country)} target="_blank" rel="noopener noreferrer" className="btn sale"><MessageCircle className="i-inline" aria-hidden /> WhatsApp</a>
        </div>
      ) : (
        <p className="muted">Sin teléfono. <button type="button" className="link" onClick={() => setEditOpen(true)}>Agregar teléfono</button></p>
      )}
      {saved && <p className="success" role="status">✓ Guardado</p>}

      <Balance business={business} contact={contact} />
      {(contact.address || contact.notes) && (
        <section className="card contact-facts">
          {contact.address && <p><small className="muted">Dirección</small>{contact.address}</p>}
          {contact.notes && <p><small className="muted">Notas</small>{contact.notes}</p>}
        </section>
      )}
      {type === 'customer' && <ClientHistory business={business} contact={contact} />}
      {type === 'customer' && <section className="card"><QuickReplies business={business} phone={contact.phone ?? ''} context={{ customer: contact.name }} /></section>}

      <Fold title="Editar datos" hint="nombre, teléfono, dirección y notas" open={editOpen} onToggle={setEditOpen}>
        {form}
        <Merge business={business} contact={contact} />
        {deleteError && <p className="error" role="alert">{deleteError}</p>}
        {confirmDelete ? (
          <div className="confirm">
            <p>¿Borrar a <strong>{contact.name}</strong>? Desaparece de la agenda. Sus ventas y cotizaciones se conservan.</p>
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button type="button" className="btn expense" onClick={() => void remove()}>Sí, borrar</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn danger-text" onClick={() => setConfirmDelete(true)}>Borrar {kind.one}</button>
        )}
      </Fold>
    </>
  )
}

/** Lo que debe el cliente (o lo que se le debe al proveedor), con paso directo a sus cuentas. Sin saldo no sale nada. */
function Balance({ business, contact }: { business: Business; contact: Contact }) {
  const balance = useLiveQuery(() => contactBalance(contact.id), [contact.id])
  if (!balance) return null
  const customer = contact.type === 'customer'
  return (
    <Link to={`/deudas/${contact.id}`} className="card contact-balance">
      <span className="grow"><strong>{customer ? 'Te debe' : 'Le debes'}</strong><small className="muted">Ver sus cuentas y {customer ? 'abonos' : 'pagos'}</small></span>
      <strong className={`money ${customer ? 'pos' : 'neg'}`}>{formatMoney(balance, business.currency)}</strong>
    </Link>
  )
}

/** Para cuando la misma persona quedó guardada dos veces: todo lo de esta ficha pasa a la otra y esta se borra. */
function Merge({ business, contact }: { business: Business; contact: Contact }) {
  const kind = KINDS[contact.type]
  const navigate = useNavigate()
  const others = useLiveQuery(async () => (await listContacts(business.id, contact.type)).filter((c) => c.id !== contact.id), [business.id, contact.type, contact.id])
  const [intoId, setIntoId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!others?.length) return null
  const into = others.find((c) => c.id === intoId)

  async function merge() {
    setError('')
    setBusy(true)
    try {
      await mergeContacts(contact.id, intoId)
      navigate(`${kind.base}/${intoId}`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron juntar')
      setBusy(false)
    }
  }

  return (
    <details className="mini-fold">
      <summary>¿Está repetido? Juntar con otro {kind.one}</summary>
      <div className="form">
        <label>
          ¿Con cuál se junta?
          <select value={intoId} onChange={(e) => { setIntoId(e.target.value); setError('') }}>
            <option value="">Elige…</option>
            {others.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ''}</option>)}
          </select>
        </label>
        {into && (
          <div className="confirm">
            <p>Todo lo de <strong>{contact.name}</strong> ({contact.type === 'customer' ? 'ventas, abonos, cotizaciones y citas' : 'compras y pagos'}) pasa a <strong>{into.name}</strong>, y esta ficha se borra.</p>
            <div className="quick">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setIntoId('')}>Cancelar</button>
              <button type="button" className="btn expense" disabled={busy} onClick={() => void merge()}>{busy ? 'Juntando…' : 'Sí, juntar'}</button>
            </div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </details>
  )
}
