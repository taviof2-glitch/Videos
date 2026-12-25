import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_SPECS, modulesSummary, type CutSpec } from '../data/cutlist'
import { formatMoney } from '../data/money'
import { readNumber } from '../data/number'
import { PER_JOB_KEYS, SIMPLE_KEY, BOARD_KEY, BOARD_COST_KEYS, DEFAULT_BOARD, DEFAULT_SIMPLE, simpleSummary, ACC_COST_KEYS, BASE_COST_KEYS, CONFIG_LABELS, DEFAULT_CONFIG, DESK_COST_KEYS, BUILTIN_MEASURED, MEASURED_COST_KEYS, MEASURED_KIND, medSummary, DEFAULT_DESK, DESK_KEY, deskSummary, DEFAULT_TYPES, JOB_FIELDS, REQUIRED_COSTS, calcQuote, quoterSettings, saveQuoterSettings, badCosts, unitName, type JobOverrides, type JobType, type QuoterConfig, type QuoterForm } from '../data/quoter'
import type { Business } from '../data/types'
import { SHEET_PRESETS } from '../data/bases'
import LiveNum from '../ui/LiveNum'
import OffDays from '../ui/OffDays'
import { isOn, servicePrices, SERVICES, type ServConfig } from '../data/services'

const UNITS = ['metros lineales', 'piezas', 'm²']
/** Para calcular en vivo mientras se escribe; al guardar se revisa cada campo con `readNumber`. */
const num = (s: string) => readNumber(s) ?? 0

/** Los costos y los tipos de trabajo (solo quien puede ver el balance). */
export default function Costs({ business }: { business: Business }) {
  const initial = useMemo(() => quoterSettings(business), [business])
  const [matList, setMatList] = useState<{ n: string; hoja: string }[]>(() => initial.mats.map((m) => ({ n: m.n, hoja: String(m.hoja) })))
  const [cfg, setCfg] = useState<Record<keyof QuoterConfig, string>>(() => Object.fromEntries(Object.entries(initial.cfg).map(([k, v]) => [k, String(v)])) as Record<keyof QuoterConfig, string>)
  const [types, setTypes] = useState<Record<string, JobType>>(() => structuredClone(initial.types))
  // Buscador de costos: deja a la vista solo los campos que coinciden y abre sus grupos.
  const [find, setFind] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const nrm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const q = nrm(find.trim())
    el.querySelectorAll<HTMLDetailsElement>('details.fold-card').forEach((d) => {
      let any = false
      d.querySelectorAll<HTMLElement>('label').forEach((lb) => { const hit = !q || nrm(lb.textContent ?? '').includes(q); lb.hidden = !hit; if (hit) any = true })
      const title = nrm(d.querySelector('summary')?.textContent ?? '').includes(q)
      if (q && title) d.querySelectorAll<HTMLElement>('label').forEach((lb) => { lb.hidden = false })
      d.hidden = !!q && !any && !title
      if (q && (any || title)) d.open = true
    })
  })
  const [newName, setNewName] = useState('')
  const [newUnit, setNewUnit] = useState(UNITS[0])
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [bad, setBad] = useState<(keyof QuoterConfig)[]>([])
  const [badMat, setBadMat] = useState<number[]>([])
  const [servConf, setServConf] = useState<ServConfig>(() => structuredClone(initial.serv))
  // Costos propios de cada trabajo: texto por campo; vacío = usa el general.
  const [own, setOwn] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(Object.entries(initial.over).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, String(vv)]))])))
  const [ownJob, setOwnJob] = useState<string>(() => Object.keys(initial.types)[0] ?? DESK_KEY)

  const liveCfg = Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, num(v)])) as unknown as QuoterConfig
  const deskPreview = calcQuote(liveCfg, types, { type: DESK_KEY, q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, desk: DEFAULT_DESK })

  const tvPreview = calcQuote(liveCfg, types, { type: 'tv' in types ? 'tv' : Object.keys(types)[0], q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv })

  const kitchenSample: CutSpec = { ...DEFAULT_SPECS.bajo, largo: 250 }
  const kitchenPreview = calcQuote(liveCfg, types, { type: 'cocina_inf' in types ? 'cocina_inf' : Object.keys(types)[0], q: 1, km: 0, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0, tv: 4, med: kitchenSample })

  const setField = (k: string, field: keyof JobType, v: number) => setTypes({ ...types, [k]: { ...types[k], [field]: v } })

  async function save() {
    // Un campo vacío o con letras no se guarda como 0: se marca para que lo corrijan.
    const unread = (Object.keys(cfg) as (keyof QuoterConfig)[]).filter((k) => readNumber(cfg[k]) === null)
    const wrong = [...new Set([...unread, ...badCosts(liveCfg)])]
    const badMats = matList.flatMap((m, i) => (m.n.trim() && !((readNumber(m.hoja) ?? 0) > 0) ? [i] : []))
    // Los costos propios de un trabajo: si hay uno mal escrito, se abre ese trabajo para corregirlo.
    const badOwn = Object.entries(own).flatMap(([job, fields]) => Object.entries(fields).filter(([k, v]) => ownBad(k, v)).map(([k]) => ({ job, k: k as keyof QuoterConfig })))[0]
    setBad(wrong)
    setBadMat(badMats)
    if (wrong.length || badMats.length || badOwn) {
      setFind('')
      if (badOwn && !wrong.length) setOwnJob(badOwn.job)
      setMsg({ ok: false, text: !wrong.length && !badMats.length ? `Revisa este número en «Costos por trabajo»: ${CONFIG_LABELS[badOwn.k]}.` : wrong.length ? `Revisa este número: ${CONFIG_LABELS[wrong[0]]}. No puede quedar vacío${(REQUIRED_COSTS as readonly string[]).includes(wrong[0]) ? ' ni en 0' : ''}.` : `Ponle precio a la hoja de «${matList[badMats[0]].n.trim()}».` })
      // Espera a que React pinte la marca y abre el grupo donde está el campo.
      requestAnimationFrame(() => {
        const el = box.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
        const fold = el?.closest('details')
        if (fold) fold.open = true
        el?.scrollIntoView({ block: 'center' })
        el?.focus({ preventScroll: true })
      })
      return
    }
    try {
      await saveQuoterSettings(business.id, liveCfg, types, matList.map((m) => ({ n: m.n, hoja: num(m.hoja) })), servConf, ownToOver(own))
      setMsg({ ok: true, text: 'Costos guardados.' })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudieron guardar los costos.' })
    }
  }
  /** Campo de un costo general, con su marca cuando el número no se puede guardar. */
  const costField = (k: keyof QuoterConfig) => (
    <label key={k}>
      {CONFIG_LABELS[k]}
      <input value={cfg[k]} onChange={(e) => { setCfg({ ...cfg, [k]: e.target.value }); if (bad.includes(k)) setBad(bad.filter((x) => x !== k)) }} inputMode="decimal" aria-invalid={bad.includes(k) || undefined} />
      {bad.includes(k) && <small className="hint error">Revisa este número.</small>}
    </label>
  )
  function reset() {
    setCfg(Object.fromEntries(Object.entries(DEFAULT_CONFIG).map(([k, v]) => [k, String(v)])) as Record<keyof QuoterConfig, string>)
    setTypes(structuredClone(DEFAULT_TYPES))
    setMsg({ ok: true, text: 'Valores iniciales puestos. Toca «Guardar costos» para conservarlos.' })
  }
  function add() {
    const name = newName.trim()
    if (!name) return setMsg({ ok: false, text: 'Escribe el nombre del trabajo.' })
    setTypes({ ...types, [`t${Date.now().toString(36)}`]: { n: name, u: newUnit, h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0 } })
    setNewName('')
    setMsg(undefined)
  }

  return (
    <>
      <p className="muted">Aquí está todo lo que mueve tus precios. Toca un grupo para abrirlo, o busca el costo por su nombre. Se guardan con tu negocio y se comparten entre tus aparatos.</p>
      <input type="search" className="cost-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Busca un costo: hoja, bisagra, sueldo, canto…" aria-label="Buscar un costo" />
      <div ref={box} className="cost-box">
      <details className="card form fold-card" open>
        <summary><h2>Tus costos</h2></summary>
        <div className="two">
          {(Object.keys(CONFIG_LABELS) as (keyof QuoterConfig)[]).filter((k) => !([...DESK_COST_KEYS, ...MEASURED_COST_KEYS, ...BASE_COST_KEYS, ...BOARD_COST_KEYS, ...ACC_COST_KEYS] as readonly string[]).includes(k)).map(costField)}
        </div>
      </details>
      <JobCosts types={types} cfg={liveCfg} own={own} setOwn={setOwn} job={ownJob} setJob={setOwnJob} currency={business.currency} />
      <OffDays business={business} />
      <details className="card form fold-card">
        <summary><h2>Muebles por medidas</h2></summary>
        <p className="muted">Cocina, closet y mueble de TV cotizados por medidas: el material sale del despiece y las horas de estos valores (los cajones usan las «horas por cada cajón» de abajo). La cocina se arma en módulos de 1 m como máximo: cada módulo suma sus horas y su material extra.</p>
        <div className="two">
          {MEASURED_COST_KEYS.map(costField)}
        </div>
        <p className="note-box" aria-live="polite">
          Una cocina de muebles bajos de 2.5 m ({modulesSummary(kitchenSample)}) se cobra en <strong>{formatMoney(kitchenPreview.priceCents, business.currency)}</strong> ({Math.round(kitchenPreview.hours * 10) / 10} h de trabajo, con cubierta).
        </p>
        <p className="note-box" aria-live="polite">
          Con estos valores, un mueble de TV de {medSummary(DEFAULT_SPECS.tv)} se cobra en <strong>{formatMoney(tvPreview.priceCents, business.currency)}</strong> (no bajes de {formatMoney(tvPreview.costCents, business.currency)}; {Math.round(tvPreview.hours * 10) / 10} h de trabajo).
        </p>
      </details>
      <details className="card form fold-card">
        <summary><h2>Accesorios y jaladeras</h2></summary>
        <p className="muted">Lo que se le agrega a un mueble en el 3D. Son precios de referencia: confírmalos con tu proveedor.</p>
        <div className="two">
          {ACC_COST_KEYS.map(costField)}
        </div>
      </details>
      <details className="card form fold-card">
        <summary><h2>Muebles con despiece exacto</h2></summary>
        <p className="muted">Lo que usan los muebles que llevan despiece exacto. Son valores aproximados: cámbialos por tus precios reales. La hoja de melamina y el fondo, las bisagras, correderas, jaladeras, tubo, riel y cubierta salen de tus costos de arriba.</p>
        <label>
          Medida de la hoja
          <select value={`${cfg.hojaL}x${cfg.hojaA}`} onChange={(e) => { const [l, a] = e.target.value.split('x'); if (l && a) setCfg({ ...cfg, hojaL: l, hojaA: a }) }}>
            {SHEET_PRESETS.map(([l, a]) => <option key={`${l}x${a}`} value={`${l}x${a}`}>{l} × {a} mm</option>)}
            {!SHEET_PRESETS.some(([l, a]) => `${l}x${a}` === `${cfg.hojaL}x${cfg.hojaA}`) && <option value={`${cfg.hojaL}x${cfg.hojaA}`}>{cfg.hojaL} × {cfg.hojaA} mm (la tuya)</option>}
          </select>
        </label>
        <div className="two">
          {BASE_COST_KEYS.map(costField)}
        </div>
      </details>
      <details className="card form fold-card">
        <summary><h2>Tablas de picar</h2></summary>
        <p className="muted">Precio directo: ancho × largo en cm² (con el mango si lleva) por el precio de la madera. Las redondas suman el %. Por mayoreo se descuenta el % del escalón más alto que alcance la cantidad.</p>
        <div className="two">
          {BOARD_COST_KEYS.map(costField)}
        </div>
      </details>
      <details className="card form fold-card">
        <summary><h2>Escritorio a la medida</h2></summary>
        <p className="muted">El escritorio usa tus costos de arriba (melamina, correderas, jaladeras, sueldo y taller). Aquí ajustas lo que es propio del escritorio; baja las horas o el material si te salen muy altos.</p>
        <div className="two">
          {DESK_COST_KEYS.map(costField)}
        </div>
        <p className="note-box" aria-live="polite">
          Con estos valores, un escritorio de {DEFAULT_DESK.largo} × {DEFAULT_DESK.fondo} × {DEFAULT_DESK.alto} cm con {DEFAULT_DESK.cajones} cajones se cobra en <strong>{formatMoney(deskPreview.priceCents, business.currency)}</strong> (no bajes de {formatMoney(deskPreview.costCents, business.currency)}; {Math.round(deskPreview.hours * 10) / 10} h de trabajo).
        </p>
      </details>
      <details className="card form fold-card" id="costos-servicios">
        <summary><h2>Servicios</h2></summary>
        <p className="muted">Enciende los trabajos de obra que sí haces; salen en el buscador del Cotizador. Los precios vienen <strong>estimados: cámbialos por tu precio</strong>.</p>
        {SERVICES.map((s) => {
          const on = isOn(s.key, servConf)
          const prices = servicePrices(s, servConf)
          return (
            <div key={s.key} className="serv-conf">
              <label className="check">
                <input type="checkbox" checked={on} disabled={s.always} onChange={(e) => setServConf({ ...servConf, on: e.target.checked ? [...(servConf.on ?? []), s.key] : (servConf.on ?? []).filter((k) => k !== s.key) })} />
                <span><strong>{s.name}</strong> <small className="muted">· {s.desc}</small></span>
              </label>
              {on && (
                <div className="two">
                  {s.prices.map((p) => (
                    <label key={p.k}>
                      <span>{p.label} <small className="muted">(estimado)</small></span>
                      <input defaultValue={String(prices[p.k])} inputMode="decimal" onBlur={(e) => { if (readNumber(e.target.value) === null) e.target.value = String(prices[p.k]) }}
                        onChange={(e) => { const n = readNumber(e.target.value); if (n !== null) setServConf({ ...servConf, p: { ...servConf.p, [s.key]: { ...servConf.p?.[s.key], [p.k]: n } } }) }} />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </details>
      <details className="card form fold-card">
        <summary><h2>Materiales</h2></summary>
        <p className="muted">Si trabajas con otros tableros (melamina de color, MDF, triplay…), agrégalos con su precio por hoja. Al cotizar eliges el material y el precio se ajusta. El de siempre es la «hoja de melamina» de tus costos.</p>
        {matList.map((m, i) => (
          <div className="mat-row" key={i}>
            <label>Nombre<input value={m.n} onChange={(e) => setMatList(matList.map((x, k) => (k === i ? { ...x, n: e.target.value } : x)))} placeholder="Ej. Melamina nogal" /></label>
            <label>Hoja ($)<input value={m.hoja} onChange={(e) => { setMatList(matList.map((x, k) => (k === i ? { ...x, hoja: e.target.value } : x))); setBadMat([]) }} inputMode="decimal" aria-invalid={badMat.includes(i) || undefined} /></label>
            <button type="button" className="btn ghost" aria-label={`Quitar ${m.n || 'material'}`} onClick={() => { setMatList(matList.filter((_, k) => k !== i)); setBadMat([]) }}>Quitar</button>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => setMatList([...matList, { n: '', hoja: '' }])}>Agregar material</button>
      </details>
      <details className="card fold-card">
        <summary><h2>Lo que lleva cada trabajo</h2></summary>
        <p className="muted">Por cada metro lineal, pieza o m². Ajusta según tus trabajos reales.</p>
        <ul className="quoter-types">
          {Object.entries(types).map(([k, t]) => (
            <li key={k}>
              <details>
                <summary><strong>{t.n}</strong> <small className="muted">por {unitName(t.u)}</small></summary>
                <div className="form">
                  <label>Nombre<input value={t.n} onChange={(e) => setTypes({ ...types, [k]: { ...t, n: e.target.value } })} /></label>
                  <div className="two">
                    {(Object.keys(JOB_FIELDS) as (keyof typeof JOB_FIELDS)[]).map((field) => (
                      <label key={field}>{JOB_FIELDS[field]}<LiveNum value={Number(t[field]) || 0} onChange={(n) => setField(k, field, n)} /></label>
                    ))}
                  </div>
                  <label className="check"><input type="checkbox" checked={!!t.cub} onChange={(e) => setTypes({ ...types, [k]: { ...t, cub: e.target.checked ? 1 : 0 } })} /><span>Puede llevar cubierta</span></label>
                  {Object.keys(types).length > 1 && <button type="button" className="btn danger-text" onClick={() => { const next = { ...types }; delete next[k]; setTypes(next) }}>Quitar este trabajo</button>}
                </div>
              </details>
            </li>
          ))}
        </ul>
        <div className="form">
          <h3>Agregar otro tipo de trabajo</h3>
          <div className="two">
            <label>Nombre<input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej. Escritorio" /></label>
            <label>Se cobra por<select value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
          </div>
          <button type="button" className="btn ghost" onClick={add}>Agregar</button>
        </div>
      </details>
      </div>
      <div className="quoter-actions">
        <button type="button" className="btn primary" onClick={() => void save()}>Guardar costos</button>
        <button type="button" className="btn ghost" onClick={reset}>Volver a valores iniciales</button>
      </div>
      {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </>
  )
}

/** Un costo propio que no se puede guardar: con letras, o en 0 uno de los que no pueden ser 0. Vacío está bien: usa el general. */
function ownBad(k: string, v: string): boolean {
  if (!v.trim()) return false
  const n = readNumber(v)
  return n === null || (n <= 0 && (REQUIRED_COSTS as readonly string[]).includes(k))
}

/** Los costos propios escritos (texto) a números; los campos vacíos no cuentan. */
function ownToOver(own: Record<string, Record<string, string>>): JobOverrides {
  const out: JobOverrides = {}
  for (const [job, fields] of Object.entries(own)) {
    const vals = Object.fromEntries(Object.entries(fields).filter(([, v]) => readNumber(v) !== null).map(([k, v]) => [k, num(v)]))
    if (Object.keys(vals).length) out[job] = vals
  }
  return out
}


/** Qué costos tiene cada trabajo: los comunes más los de su forma de cotizar. */
function jobKeys(job: string, types: Record<string, JobType>): (keyof QuoterConfig)[] {
  if (job === BOARD_KEY && !(job in types)) return ['anticipo', ...BOARD_COST_KEYS]
  if (job === DESK_KEY && !(job in types)) return [...PER_JOB_KEYS, ...DESK_COST_KEYS]
  if (job === SIMPLE_KEY && !(job in types)) return ['margen', 'hoja', 'fondo', 'tuboML', 'hPieza', 'hInst', 'tcD', 'sop', 'deslz']
  if (job in MEASURED_KIND) return [...PER_JOB_KEYS, ...MEASURED_COST_KEYS]
  return [...PER_JOB_KEYS]
}

/** Un ejemplo para ver el precio con los costos propios: las medidas de siempre de ese trabajo. */
function sampleForm(job: string, types: Record<string, JobType>): QuoterForm {
  const base = { type: job, q: 1, km: 0, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0 }
  if (job === BOARD_KEY && !(job in types)) return { ...base, board: DEFAULT_BOARD }
  if (job === DESK_KEY && !(job in types)) return { ...base, desk: DEFAULT_DESK }
  if (job === SIMPLE_KEY && !(job in types)) return { ...base, simple: DEFAULT_SIMPLE }
  if (job in MEASURED_KIND) return { ...base, med: DEFAULT_SPECS[MEASURED_KIND[job]] }
  return base
}

/** Costos por trabajo: cambiar los de un mueble sin mover los de los demás. */
function JobCosts({ types, cfg, own, setOwn, job, setJob, currency }: { types: Record<string, JobType>; cfg: QuoterConfig; own: Record<string, Record<string, string>>; setOwn: (o: Record<string, Record<string, string>>) => void; job: string; setJob: (j: string) => void; currency: string }) {
  const jobs: [string, string][] = [
    ...Object.entries(types).map(([k, t]) => [k, t.n] as [string, string]),
    ...(!(DESK_KEY in types) ? [[DESK_KEY, 'Escritorio a la medida'] as [string, string]] : []),
    ...Object.entries(BUILTIN_MEASURED).filter(([k]) => !(k in types)),
    ...(!(SIMPLE_KEY in types) ? [[SIMPLE_KEY, 'Clóset sencillo abierto'] as [string, string]] : []),
    ...(!(BOARD_KEY in types) ? [[BOARD_KEY, 'Tabla de picar'] as [string, string]] : []),
  ]
  const fields = own[job] ?? {}
  const set = (k: string, v: string) => setOwn({ ...own, [job]: { ...fields, [k]: v } })
  const over = ownToOver(own)
  const sample = sampleForm(job, types)
  const general = calcQuote(cfg, types, sample)
  const mine = calcQuote(cfg, types, sample, [], over)
  const changed = Object.keys(over[job] ?? {}).length
  const money = (c: number) => formatMoney(c, currency)
  return (
    <details className="card form fold-card">
      <summary><h2>Costos por trabajo</h2></summary>
      <p className="muted">Si un mueble te sale caro o barato, cambia aquí sus costos sin mover los de los demás. Lo que dejes vacío usa tus costos generales (el número gris).</p>
      <label>
        Trabajo
        <select value={job} onChange={(e) => setJob(e.target.value)}>
          {jobs.map(([k, n]) => <option key={k} value={k}>{n}{Object.keys(over[k] ?? {}).length ? ' · con costos propios' : ''}</option>)}
        </select>
      </label>
      <div className="two">
        {jobKeys(job, types).map((k) => (
          <label key={k}>
            {CONFIG_LABELS[k]}
            <input value={fields[k] ?? ''} placeholder={String(cfg[k])} onChange={(e) => set(k, e.target.value)} inputMode="decimal" aria-invalid={ownBad(k, fields[k] ?? '') || undefined} />
            {ownBad(k, fields[k] ?? '') && <small className="hint error">Revisa este número.</small>}
          </label>
        ))}
      </div>
      <p className="note-box" aria-live="polite">
        Ejemplo ({sample.desk ? deskSummary(sample.desk) : sample.simple ? simpleSummary(sample.simple) : sample.med ? medSummary(sample.med) : `1 ${unitName(types[job]?.u ?? 'pieza')}`}): con tus costos generales sale en {money(general.priceCents)}{changed ? <>; con los de este trabajo, <strong>{money(mine.priceCents)}</strong>.</> : '.'}
      </p>
      {changed > 0 && <button type="button" className="btn ghost" onClick={() => setOwn({ ...own, [job]: {} })}>Quitar los costos propios de este trabajo</button>}
    </details>
  )
}
