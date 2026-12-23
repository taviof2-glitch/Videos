import { useMemo } from 'react'
import { baseTitle, templateOf } from '../../data/bases'
import { hasMarks } from '../../data/workshop'
import { fixNotes } from '../../data/carpentry'
import { cutHabits, forgetPrompt, learnedFor, learnPrices, parseSuggestions } from '../../data/priceLearning'
import { realExtraCents, realLearning, winLearning } from '../../data/quoteCoach'
import { BOARD_KEY, pricesAgeDays, sinCobrado, unitName } from '../../data/quoter'
import { askAssistant } from '../../sync/assistant'
import CutTeach from '../CutTeach'
import MyPrice from '../MyPrice'
import PriceCard from '../PriceCard'
import { IVA_RATE } from '../quoterDraft'
import StepBar from '../StepBar'
import type { Cot } from './useCotizador'

/** La tarjeta negra con el total de la cotización y los pasos. */
export function TarjetaPrecio({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, miss, money, total, my, solo, r, price, lines, project, form, type, hours } = c
  // Tu propio precio quedó por debajo de lo que te cuesta: se ve sin abrir nada.
  const under = showCosts && !solo && !!my && r.priceCents < r.costCents
  return (
    <PriceCard foot={<StepBar />} short={<><strong className={under ? 'quoter-big under' : 'quoter-big'}>{miss ? '—' : money(total)}</strong><small className={miss ? 'quoter-miss' : under ? 'quoter-under' : 'muted'}>{miss ?? (under ? 'Debajo de tu costo' : `${Math.round(hours)} h de trabajo`)}</small></>}>
      <small className="muted">{my && !solo ? (e.quoteId ? 'Cotización guardada · tu precio' : 'Tu precio') : e.quoteId ? 'Cotización guardada · precio sugerido' : 'Precio sugerido'}</small>
      <strong className={under ? 'quoter-big under' : 'quoter-big'}>{miss ? '—' : money(total)}</strong>
      {miss && <small className="quoter-miss" role="alert">{miss}</small>}
      {under && !miss && <small className="quoter-under">Debajo de tu costo ({money(r.costCents)})</small>}
      {!miss && <small className="muted">
        {e.iva ? `${money(price)} + IVA ${IVA_RATE} % · ` : ''}
        {solo ? (lines.length > 1 ? `${lines.length} productos · ` : '') : lines.length ? `${lines.length + 1 + project.length} productos · ` : project.length ? `${project.length + 1} muebles · ` : form.q > 0 ? `${money(Math.round(r.priceCents / form.q))} por ${unitName(type.u)} · ` : ''}{Math.round(hours)} h de trabajo
      </small>}
      {!miss && !solo && form.tv === 3 && form.base?.key === 'cocina' && <small className="muted">{form.base.opts.cubierta ? 'Incluye bajos, alacenas y cubierta' : 'Incluye bajos y alacenas; no incluye cubierta'}</small>}
    </PriceCard>
  )
}

/** Lo que hay que saber del precio antes de tocar nada: se respeta el dado, piezas corregidas, tu precio de antes, costos de ejemplo. */
export function AvisosPrecio({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, set, solo, r0, my, miss, money, precioHoy, precioDado, drift, driftCents, lines, form, business } = c, { cutPrefs, quoteId } = e
  // Si el taller ya marcó piezas de esta obra, sus piezas no se cambian.
  const conMarcas = useMemo(() => hasMarks(quoteId ? c.allQuotes?.find((q) => q.id === quoteId)?.job : undefined), [quoteId, c.allQuotes])
  const corregir = useMemo(() => { if (conMarcas) return []; try { return [...new Set([...(solo || form.tv ? [] : fixNotes(form)), ...lines.flatMap((l) => (l.form.tv ? [] : fixNotes(l.form)))])] } catch { return [] } }, [form, lines, solo, conMarcas])
  const s = e.sinPasar, cuantos = (s?.parts?.length ?? 0) + (s?.base ? 1 : 0)
  return (
    <>
      {s && cuantos > 0 && (
        <div className="note-box info price-drift" role="note">
          <span>Tenías cambios sin pasar a la cotización: <strong>{[...(s.base ? [baseTitle(s.base)] : []), ...(s.parts ?? []).map((p) => p.name)].join(', ')}</strong>.</span>
          <div className="price-drift-btns">
            <button type="button" className="btn ghost small" onClick={() => c.usarSinPasar(true)}>{cuantos === 1 ? 'Usarlo' : 'Usarlos'}</button>
            <button type="button" className="btn ghost small" onClick={() => c.usarSinPasar(false)}>Descartar</button>
          </div>
        </div>
      )}
    {!solo && r0.warn && <p className="notice warn" role="status">{r0.warn}</p>}
    {!solo && !my && e.quoteId && precioHoy !== precioDado && !miss && (
      <div className="note-box warn price-drift" role="status">
        <p>Se respeta el precio que ya le diste al cliente ({money(precioDado)}). Calculado hoy sale en <strong>{money(precioHoy)}</strong>.</p>
        <div className="price-drift-btns">
          <button type="button" className="btn ghost small" onClick={() => set({ held: undefined, ...(cutPrefs?.more?.length && { cutPrefs: { ...cutPrefs, more: sinCobrado(cutPrefs.more) } }) })}>Usar el de hoy</button>
        </div>
      </div>
    )}
    {corregir.length > 0 && (
      <div className="note-box info price-drift" role="note">
        <div>
          <strong>Hay piezas corregidas para {lines.length ? 'estos muebles' : 'este mueble'}.</strong> Se armó con las medidas de antes. El precio no cambia.
          <details className="mini-fold"><summary>Ver qué cambia</summary><ul>{corregir.map((t) => <li key={t}>{t}</li>)}</ul></details>
        </div>
        <div className="price-drift-btns"><button type="button" className="btn ghost small" onClick={c.usarCorregidas}>Usar las piezas corregidas</button></div>
      </div>
    )}
    {drift && my && (
      <div className="note-box warn price-drift" role="status">
        <span>Tu precio ({money(my.cents)}) era para lo de antes. Ahora lo sugerido es <strong>{money(r0.priceCents)}</strong>.</span>
        <div className="price-drift-btns">
          <button type="button" className="btn ghost small" onClick={() => set({ mine: { ...my, cents: driftCents, sugCents: r0.priceCents } })}>{driftCents >= my.cents ? 'Subirlo' : 'Bajarlo'} igual: {money(driftCents)}</button>
          <button type="button" className="btn ghost small" onClick={() => set({ mine: undefined })}>Usar el sugerido</button>
          <button type="button" className="btn ghost small" onClick={() => set({ mine: { ...my, sugCents: r0.priceCents } })}>Dejar {money(my.cents)}</button>
        </div>
      </div>
    )}
    {showCosts && pricesAgeDays(business) === undefined && (
      <p className="note-box warn" role="note">Estos precios salen con costos de ejemplo. Pon lo que tú pagas por hoja, herrajes y hora para que tu ganancia sea real. <button type="button" className="link" onClick={() => c.setTab('costos')}>Abrir «Mis costos»</button></p>
    )}
    </>
  )
}

/** «Mi precio», el anticipo, cómo se arma y hasta dónde puedes bajar. */
export default function Precio({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, set, cfg, business, money, solo, r, r0, my, myKey, shownName, form, type, adv, varios, costos, price } = c, { quoteId } = e
  const esTabla = form.type === BOARD_KEY && !(BOARD_KEY in c.types)
  const saved = useMemo(() => (c.allQuotes ?? []).filter((q) => q.quoter), [c.allQuotes])
  const habit = useMemo(() => learnedFor(learnPrices(saved.filter((q) => q.id !== quoteId)), myKey), [saved, quoteId, myKey])
  const realRow = useMemo(() => realLearning(business, c.jobs ?? []).find((x) => x.key === myKey), [business, c.jobs, myKey])
  const realExtra = realExtraCents(realRow, r0, cfg.margen)
  const winRow = useMemo(() => winLearning(saved).find((x) => x.key === myKey), [saved, myKey])
  const cutHabit = useMemo(() => cutHabits(business, c.jobs ?? []).find((x) => x.key === myKey), [business, c.jobs, myKey])
  const bars: [string, number][] = [['Material', r.materialCents], ['Tu sueldo', r.laborCents], ['Taller y gasolina', r.shopCents], ['Ganancia', r.profitCents]]
  const topBar = Math.max(1, ...bars.map(([, v]) => v))
  return (
    <>
      <h2 className="step-h out" id="paso-3"><b>3</b>Revisa el precio</h2>
      {!solo && <MyPrice key={myKey} sugCents={r0.priceCents} cents={my?.cents} extras={my?.extras ?? []} habit={habit} cut={cutHabit} real={realRow} realExtra={realExtra} winTip={winRow?.tip} money={money}
        onChange={(n, ex) => set({ mine: n ? { key: myKey, cents: n, extras: ex, sugCents: r0.priceCents } : undefined })}
        ask={async () => parseSuggestions((await askAssistant([{ role: 'user', content: forgetPrompt({ name: shownName, detail: e.desc.trim(), pieces: c.acomodo.shop.pieces, hw: '', materialPesos: r0.materialCents / 100, hours: r0.hours, pricePesos: r0.priceCents / 100, km: form.km, habit, cut: cutHabit }) }], '')).text)}>
        <CutTeach businessId={business.id} learnKey={myKey} calc={c.acomodo.shop.pieces} veta={c.acomodo.veta} title={`${shownName}${e.customer.trim() ? ` · ${e.customer.trim()}` : ''}`} />
      </MyPrice>}

    <section className="card">
      <div className="kv"><span>Anticipo para iniciar ({adv.coversMaterial ? 'cubre el material' : `${cfg.anticipo} %`})</span><strong>{money(adv.cents)}</strong></div>
      {showCosts && varios && costos.costCents > 0 && (price >= costos.costCents
        ? <div className="kv"><span>No bajes de <small className="muted">(toda la cotización)</small></span><strong>{money(costos.costCents)}</strong></div>
        : <p className="note-box">Todo junto te cuesta <strong>{money(costos.costCents)}</strong> y la cotización va en {money(price)}: quedas {money(costos.costCents - price)} abajo.</p>)}
      {showCosts && !esTabla && !solo && (
        <>
          <details className="mini-fold"><summary>Cómo se arma el precio{varios ? ` de ${shownName}` : ''}</summary>
          <ul className="ranking quoter-bars" aria-label="De qué se compone el precio">
            {bars.map(([n, v]) => (
              <li key={n}>
                <div className="row-between"><span>{n}</span><strong>{money(v)}</strong></div>
                <div className="meter" aria-hidden><span style={{ width: `${Math.max(2, (v / topBar) * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
          </details>
          {varios || (r.profitCents < 0 && form.base && templateOf(form.base.key).ref) ? null : r.profitCents >= 0
            ? <div className="kv"><span>No bajes de</span><strong>{money(r.costCents)}</strong></div>
            : (
              r.priceCents >= r.materialCents + r.shopCents ? (
                <p className="note-box">
                  A este precio cubres material y taller ({money(r.materialCents + r.shopCents)}) y te quedan <strong>{money(r.priceCents - r.materialCents - r.shopCents)}</strong> por tu trabajo
                  {r.hours > 0 && ` (${money(Math.round((r.priceCents - r.materialCents - r.shopCents) / r.hours))} por hora en ${Math.round(r.hours * 10) / 10} h; tu meta es ${money(Math.round(r.laborCents / r.hours))})`}.
                </p>
              ) : (
                <p className="note-box bad">
                  Según Mis costos, el puro material y taller ({money(r.materialCents + r.shopCents)}) ya pasa de este precio. Si a ti te cuesta menos (la hoja, las correderas…), cámbialo en Mis costos y esto se acomoda solo.
                </p>
              )
            )}
          {r.list && (
            <p className={`note-box ${r.list.diffCents < 0 ? 'bad' : ''}`}>
              {r.list.diffCents < 0
                ? `Con tu precio de lista (${money(type.lista * 100)} por ${unitName(type.u)}) cobrarías ${money(r.list.totalCents)}: perderías ${money(-r.list.diffCents)} contando tu sueldo.`
                : `Con tu precio de lista cobrarías ${money(r.list.totalCents)}; te quedaría ${money(r.list.diffCents)} además de tu sueldo.`}
            </p>
          )}
        </>
      )}
    </section>
    </>
  )
}
