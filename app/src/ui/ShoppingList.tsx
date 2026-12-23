import { useLiveQuery } from 'dexie-react-hooks'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mic, Plus, Square } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { findJob, listJobs } from '../data/jobs'
import type { BuyLine } from '../data/purchaseList'
import { cantidad } from '../data/quantity'
import { addShop, alikeCalc, changeShop, doneShop, groupShop, listShop, pendingShop, readShop, removeShop, restoreShop, sameSupplier, shopAmount, splitLines, splitSpoken, tickShop, unpaidShop, type ShopLine } from '../data/shoppingNotes'
import type { Business } from '../data/types'
import '../styles/lista.css'
import { useCan } from './actor'
import { canDictate, useDictation, useVerLoUltimo } from './dictation'
import { explicar } from './forms'
import JobSelect from './JobSelect'
import { lazyPage } from './lazyPage'
import { useToast } from './Toast'

const ShoppingOrder = lazyPage(() => import('./ShoppingOrder'))
const ShoppingBought = lazyPage(() => import('./ShoppingBought'))

type By = 'all' | 'supplier' | 'job'
/** Lo que se quedó escrito sin agregar: sigue ahí aunque se cierre la app. */
const draftKey = (businessId: string) => `houselite-apuntar-${businessId}`
const readDraft = (businessId: string) => { try { return localStorage.getItem(draftKey(businessId)) ?? '' } catch { return '' } }
const keepDraft = (businessId: string, t: string) => { try { if (t) localStorage.setItem(draftKey(businessId), t); else localStorage.removeItem(draftKey(businessId)) } catch { /* sin espacio: sigue en pantalla */ } }

/**
 * «Lo que yo apunté»: la lista de compras a mano, tan rápida como el blog de notas. Enter agrega y deja el cursor listo;
 * pegar varios renglones los agrega todos; cada cambio se guarda solo. `calc` (lo que calculó la app) solo sirve para avisar
 * si algo ya está en lo de las obras.
 */
export default function ShoppingList({ business, calc, autoFocus = false }: { business: Business; calc?: BuyLine[]; autoFocus?: boolean }) {
  const can = useCan()
  const { toast, say } = useToast()
  const [text, setText] = useState(() => readDraft(business.id))
  const [by, setBy] = useState<By>('all')
  const [open, setOpen] = useState('')
  const [sheet, setSheet] = useState<'order' | 'bought'>()
  const [error, setError] = useState('')
  const [spent, setSpent] = useState<{ text: string; expenseId?: string }>()
  /** Lo palomeado en esta visita se queda en su lugar, tachado: nada se mueve bajo el dedo y se deshace ahí mismo. */
  const [here, setHere] = useState<string[]>([])
  const input = useRef<HTMLTextAreaElement>(null), list = useRef<HTMLElement>(null), back = useRef<string>(undefined)
  const lines = useLiveQuery(() => listShop(business.id), [business.id])
  const seeSuppliers = can('expenses') || can('inventory')
  const contacts = useLiveQuery(async () => (seeSuppliers ? (await listContacts(business.id, 'supplier')).map((c) => c.name) : []), [business.id, seeSuppliers]) ?? []
  const withJobs = !!lines?.some((l) => l.jobId)
  // El nombre de cada obra solo se busca si algún renglón es de una obra.
  const jobs = useLiveQuery(async () => (withJobs ? listJobs(business.id) : []), [business.id, withJobs]) ?? []
  useEffect(() => { if (autoFocus) input.current?.focus() }, [autoFocus])

  const write = (t: string) => { setText(t); keepDraft(business.id, t) }
  const fail = (e: unknown) => setError(explicar(e, 'guardar la lista'))
  const run = (p: Promise<unknown>) => { setError(''); p.catch(fail) }

  /** Agrega y vacía la caja al momento, para seguir escribiendo; si no se pudo guardar, el texto regresa. */
  function add(items: string[], back: string) {
    if (!items.length) return
    setError('')
    write('')
    addShop(business.id, items).then(
      (ids) => { if (ids.length > 1) say(`Apunté ${ids.length} cosas.`, () => run(removeShop(ids))) },
      (e) => { fail(e); setText((now) => { const t = [back, now].filter(Boolean).join('\n'); keepDraft(business.id, t); return t }) },
    )
  }
  // Un salto de línea en la caja es un Enter del teclado del teléfono o varios renglones pegados: todo se agrega.
  const typed = (t: string) => (/[\r\n]/.test(t) ? (splitLines(t).length ? add(splitLines(t), t) : write('')) : write(t))
  const voice = useDictation(write, (t) => add(splitSpoken(t), t))
  useVerLoUltimo(input, text, voice.listening)
  // Lo que ya estaba escrito se apunta antes, para que no se pegue con lo dictado.
  const dictate = () => { if (!voice.listening && text.trim()) add(splitLines(text), text); voice.toggle('') }

  const pending = useMemo(() => pendingShop(lines ?? []), [lines])
  const shown = useMemo(() => (lines ?? []).filter((l) => !l.done || here.includes(l.id)), [lines, here])
  const done = useMemo(() => doneShop(lines ?? []).filter((l) => !here.includes(l.id)), [lines, here])
  // Al ponerle proveedor, el renglón puede cambiar de grupo y volver a pintarse: el cursor regresa a él.
  useEffect(() => {
    if (!back.current) return
    const x = list.current?.querySelector<HTMLElement>(`[data-line="${back.current}"] .shop-edit .chip.on`)
    if (x) { back.current = undefined; x.focus() }
  }, [lines])
  const unpaid = can('expenses') ? unpaidShop(lines ?? []) : []
  const jobName = (id: string) => findJob(jobs, id)?.title ?? ''
  const suppliers: string[] = []
  for (const s of [...(lines ?? []).map((l) => l.supplier ?? ''), ...contacts]) if (s && !suppliers.some((x) => sameSupplier(x, s))) suppliers.push(s)
  const canGroup = shown.some((l) => l.supplier || l.jobId)
  const groups = by === 'all' || !canGroup ? [{ key: 'all', title: '', lines: shown }] : groupShop(shown, by, jobName)

  // El aviso con «Deshacer» sale encima de todo: se quita para que no tape la hoja.
  const show = (s: 'order' | 'bought') => { say(''); setSheet(s) }
  const tick = (l: ShopLine) => { run(tickShop([l.id], !l.done)); setHere((x) => (x.includes(l.id) ? x : [...x, l.id])); setSpent(undefined); setOpen('') }
  const remove = (ids: string[], what: string) => { run(removeShop(ids)); setOpen(''); say(what, () => run(restoreShop(business.id, ids))) }

  return (
    <>
      <section ref={list} className="card shop-list" aria-label="Lo que yo apunté">
        <div className="row-between"><h2>Lo que yo apunté</h2>{pending.length > 0 && <small className="muted">{pending.length} por comprar</small>}</div>
        <form className="shop-add" onSubmit={(e) => { e.preventDefault(); add(splitLines(text), text) }}>
          <textarea
            ref={input} rows={1} value={text} readOnly={voice.listening} enterKeyHint="enter" autoCapitalize="sentences" autoComplete="off"
            aria-label="Apuntar algo por comprar" placeholder={voice.listening ? 'Te escucho…' : 'Ej. 10 pijas 2 pulgadas'}
            onChange={(e) => { voice.clearError(); typed(e.target.value) }}
            // Enter a media palabra agrega el renglón completo, no lo parte. Mientras el teclado propone una palabra, no se toca.
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(splitLines(text), text) } }}
          />
          {canDictate() && <button type="button" className="icon-btn" aria-pressed={voice.listening} aria-label={voice.listening ? 'Terminar de dictar' : 'Dictar'} onClick={dictate}>{voice.listening ? <Square aria-hidden /> : <Mic aria-hidden />}</button>}
          {/* Sin quitarle el foco a la caja: el teclado no se cierra entre uno y otro. */}
          <button type="submit" className="icon-btn shop-plus" aria-label="Agregar a la lista" disabled={!text.trim() || voice.listening} onPointerDown={(e) => e.preventDefault()}><Plus aria-hidden /></button>
        </form>
        {(voice.error || error) && <p className="notice bad" role="alert">{error || voice.error}</p>}

        {canGroup && (
          <div className="seg three" role="group" aria-label="Cómo ver la lista">
            {([['all', 'Todo'], ['supplier', 'Proveedor'], ['job', 'Obra']] as [By, string][]).map(([k, l]) => <button key={k} type="button" className={by === k ? 'on' : ''} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}
          </div>
        )}
        {lines && shown.length === 0 && <p className="empty-line">{done.length ? 'Ya compraste todo lo apuntado.' : 'Escribe lo que hace falta y dale Enter. También puedes pegar varios renglones.'}</p>}
        {groups.map((g) => (
          <div key={g.key}>
            {g.title && <h3 className="shop-group">{g.title}</h3>}
            <ul className="shop-lines">
              {g.lines.map((l) => (
                <Row
                  key={l.id} line={l} calc={calc} businessId={business.id} suppliers={suppliers} open={open === l.id}
                  meta={[by === 'supplier' ? '' : l.supplier, by === 'job' || !l.jobId ? '' : jobName(l.jobId)].filter(Boolean).join(' · ')}
                  onOpen={() => setOpen(open === l.id ? '' : l.id)} onTick={() => tick(l)} onChange={(patch) => run(changeShop([l.id], patch))} onSupplier={(s) => { back.current = l.id; run(changeShop([l.id], { supplier: s })) }}
                  onRemove={() => remove([l.id], `Quité: ${l.text}`)}
                />
              ))}
            </ul>
          </div>
        ))}
        {pending.length > 0 && <button type="button" className="btn ghost" onClick={() => show('order')}>Pedir por WhatsApp</button>}

        {/* Abajo de la lista: arriba la movería justo al ir palomeando. */}
        {spent && <p className="notice ok" role="status">{spent.text}{spent.expenseId && <> <Link to={`/gasto/${spent.expenseId}`} state={{ from: '/material-necesario' }} className="link">Ver el gasto</Link></>}</p>}
        {unpaid.length > 0 && (
          <div className="shop-paid" role="status">
            <span>Ya compraste {unpaid.length === 1 ? `«${unpaid[0].text}»` : `${unpaid.length} cosas`}. ¿Anotas el gasto?</span>
            <div className="shop-btns">
              <button type="button" className="btn ghost small" onClick={() => show('bought')}>Anotar el gasto</button>
              <button type="button" className="btn ghost small" onClick={() => run(changeShop(unpaid.map((l) => l.id), { noExpense: true }))}>No</button>
            </div>
          </div>
        )}

        {done.length > 0 && (
          <details className="mini-fold">
            <summary>Ya comprado ({done.length})</summary>
            <ul className="shop-lines">
              {done.slice(0, 50).map((l) => (
                <li key={l.id}>
                  <label className="shop-line done"><input type="checkbox" checked aria-label={`Comprado: ${l.text}. Quitar la paloma`} onChange={() => run(tickShop([l.id], false))} /><span>{l.text}</span></label>
                </li>
              ))}
            </ul>
            {done.length > 50 && <small className="muted">Y {done.length - 50} más de antes.</small>}
            <button type="button" className="btn ghost small" onClick={() => remove(done.map((l) => l.id), done.length === 1 ? 'Quité lo ya comprado.' : `Quité ${done.length} cosas ya compradas.`)}>Quitar lo ya comprado</button>
          </details>
        )}
      </section>
      <Suspense fallback={null}>
        {sheet === 'order' && <ShoppingOrder business={business} calc={calc} supplier={groupShop(pending, 'supplier').find((g) => g.key)?.title} onClose={() => setSheet(undefined)} />}
        {sheet === 'bought' && <ShoppingBought business={business} lines={unpaid} onClose={() => setSheet(undefined)} onDone={(t, expenseId) => { setSheet(undefined); setSpent({ text: t, expenseId }) }} />}
      </Suspense>
      {toast}
    </>
  )
}

function Row({ line, calc, businessId, suppliers, meta, open, onOpen, onTick, onChange, onSupplier, onRemove }: {
  line: ShopLine; calc?: BuyLine[]; businessId: string; suppliers: string[]; meta: string; open: boolean
  onOpen: () => void; onTick: () => void; onChange: (patch: Partial<ShopLine>) => void; onSupplier: (s: string) => void; onRemove: () => void
}) {
  const like = calc && !line.done && alikeCalc(line, calc)
  return (
    <li data-line={line.id}>
      <div className={`shop-line${line.done ? ' done' : ''}`}>
        <label className="shop-tick"><input type="checkbox" checked={!!line.done} onChange={onTick} aria-label={line.done ? `Comprado: ${line.text}. Quitar la paloma` : `Ya compré: ${line.text}`} /></label>
        {line.done ? <span>{line.text}</span> : <button type="button" className="shop-text" aria-expanded={open} onClick={onOpen}><span>{line.text}</span>{meta && <small className="muted">{meta}</small>}</button>}
      </div>
      {like && !open && (
        <div className="shop-alike">
          <span>Se parece a lo que la app ya puso por comprar: {cantidad(like.buy, like.unit)} de «{like.name}».</span>
          <div className="shop-btns">
            <button type="button" className="btn ghost small" onClick={onRemove}>Es lo mismo, quitarlo</button>
            <button type="button" className="btn ghost small" onClick={() => onChange({ apart: true })}>Es aparte</button>
          </div>
        </div>
      )}
      {line.other && !open && (
        <div className="shop-alike">
          <span>En otro teléfono lo cambiaron a «{line.other}».</span>
          <div className="shop-btns">
            <button type="button" className="btn ghost small" onClick={() => onChange({ text: line.other, other: undefined, apart: undefined })}>Usar ese</button>
            <button type="button" className="btn ghost small" onClick={() => onChange({ other: undefined })}>Dejarlo así</button>
          </div>
        </div>
      )}
      {open && <Edit line={line} businessId={businessId} suppliers={suppliers} onChange={onChange} onSupplier={onSupplier} onRemove={onRemove} onClose={onOpen} />}
    </li>
  )
}

/** Corregir un renglón y, si se quiere, de qué proveedor y para qué obra. Se guarda en cada cambio. */
function Edit({ line, businessId, suppliers, onChange, onSupplier, onRemove, onClose }: { line: ShopLine; businessId: string; suppliers: string[]; onChange: (patch: Partial<ShopLine>) => void; onSupplier: (s: string) => void; onRemove: () => void; onClose: () => void }) {
  const [text, setText] = useState(line.text)
  const [other, setOther] = useState<string>()
  const amount = readShop(text), said = shopAmount(amount)
  const isOther = other !== undefined
  return (
    <div className="shop-edit form">
      <label>Qué hace falta<input value={text} onChange={(e) => { setText(e.target.value); if (e.target.value.trim()) onChange({ text: e.target.value.trim(), apart: undefined }) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onClose() } }} /></label>
      {!text.trim() ? <small className="muted">Vacío no se guarda: sigue como «{line.text}».</small> : said && <small className="muted">Entendí {said} de «{amount.name}».</small>}
      <div>
        <span className="shop-label">Dónde lo compras</span>
        <div className="chips" role="group" aria-label="Dónde lo compras">
          {suppliers.slice(0, 12).map((s) => { const on = sameSupplier(s, line.supplier); return <button key={s} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => { setOther(undefined); onChange({ supplier: on ? undefined : s }) }}>{s}</button> })}
          <button type="button" className="chip" aria-expanded={isOther} onClick={() => setOther(isOther ? undefined : '')}>Otro</button>
        </div>
      </div>
      {/* Se guarda al salir del campo: con la lista por proveedor, cada letra movería el renglón de grupo y soltaría el teclado. */}
      {isOther && <label>Nombre del proveedor<input autoFocus value={other} onChange={(e) => setOther(e.target.value)} onBlur={() => { if (other.trim()) onChange({ supplier: other.trim() }) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (other.trim()) { setOther(undefined); onSupplier(other.trim()) } } }} /></label>}
      <JobSelect businessId={businessId} value={line.jobId ?? ''} onChange={(jobId) => onChange({ jobId: jobId || undefined })} />
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onRemove}>Quitar</button>
        <button type="button" className="btn ghost" onClick={onClose}>Listo</button>
      </div>
    </div>
  )
}
