import { toeOf } from '../data/front'
import { Star } from 'lucide-react'
import ToCutsButton from './ToCuts'
import { useDeferredValue, useMemo, useState } from 'react'
import Furniture3D from './Furniture3D'
import StylePicker from './StylePicker'
import Plan2D from './Plan2D'
import PriceCard from './PriceCard'
import Sheets from './Sheets'
import FurniturePicker from './FurniturePicker'
import OffcutTools from './OffcutTools'
import { usableRests } from '../data/offcuts'
import { removeFavorite, saveFavorite } from '../data/favorites'
import { labelsPdf } from '../data/labels'
import { MAX_IGUALES, MDF_SHEET, STD_NOTE, clampCount, fieldCount, fieldIssues, fieldMm, fieldShown, fieldWide, APOYO_LABEL, type Apoyo, TABLERO_LABEL, type Tablero, sketchCutFile, baseTitle, calcBase, cubPrice, CUBIERTA_LABEL, type CubiertaTipo, cutCsv, cutText, defaultValues, edgeText, GROUPS, hardwareList, templateOf, TEMPLATES, type BaseResult, type BaseState } from '../data/bases'
import { releaseModule, setModuleWidth } from '../data/kitchen3d'
import { DEFAULT_KITCHEN, KIND_NAME, kitchenWarnings, modulesOf, STD, walls, type KitchenState, type KKind, type KModule, type Pared, type Spot } from '../data/kitchen'
import { formatMoney } from '../data/money'
import { readNumber } from '../data/number'
import { baseStd, priceFromCost, type QuoterConfig } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { downloadBlob } from './share'

/** Bases: elige un mueble, ajusta medidas y sale el despiece, el acomodo en hojas y el precio. */
/** Plantillas agregadas con medidas de catálogo: el dueño debe confirmarlas una vez. */
const NEW_KEYS = new Set(['botiquin', 'columna_bano', 'sobre_wc', 'escritorio_L', 'archivero', 'credenza', 'mesa_juntas', 'estacion', 'locker', 'mesa_comedor', 'trinchador', 'vitrina', 'cantina', 'banca_baul', 'lavanderia', 'recibidor', 'cabecera', 'cajonera_alta', 'closet_corredizo', 'isla', 'exhibidor', 'caja_cobro', 'juguetero', 'escritorio_librero', 'puertas_closet', 'casa_mascota'])

export default function BasesPanel({ business, cfg, km, state, onChange, onPass, onAdd, showCosts }: {
  business: Business
  cfg: QuoterConfig
  km: number
  state: BaseState
  onChange: (s: BaseState) => void
  onPass: (s: BaseState, r: BaseResult) => void
  /** Junta este mueble con otros trabajos en una sola cotización (pestaña Servicios). */
  onAdd?: (s: BaseState, r: BaseResult) => void
  showCosts: boolean
}) {
  const t = templateOf(state.key)
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(state.values).map(([k, v]) => [k, String(v)])))
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  // El despiece se calcula un paso atrás de lo que se teclea, para que escribir nunca se trabe.
  const shown = useDeferredValue(state)
  const stale = shown !== state
  const r = useMemo(() => calcBase(shown, cfg), [shown, cfg])
  const issues = fieldIssues(state, raw)
  const firstError = Object.values(issues).find((x) => x.level === 'error')
  const [okTick, setOkTick] = useState(0)
  const checked = (() => { void okTick; try { return localStorage.getItem(`houselite-medidas-ok-${state.key}`) === '1' } catch { return true } })()
  const price = priceFromCost(cfg, r.material, r.hours, km, state.opts.suave, baseStd(r))
  // El flete va una vez por cotización; se dice cuánto es para que cuadre con la Biblioteca, que enseña cada módulo sin flete.
  const fleteCents = km > 0 ? price.priceCents - priceFromCost(cfg, r.material, r.hours, 0, state.opts.suave, baseStd(r)).priceCents : 0
  // Lo que de verdad quedó acomodado en las hojas (nunca más de 100 %); las piezas que no caben se avisan aparte.
  const used = r.board.sheets.length ? Math.min(100, Math.round(r.board.sheets.reduce((a, sh) => a + sh.usedPct, 0) / r.board.sheets.length)) : 0
  const noCaben = [...r.board.tooBig, ...r.mdf.tooBig].map((i) => r.built.pieces[i])
  const avisos = r.built.notes.filter((n) => n.startsWith(STD_NOTE))
  const [ask, setAsk] = useState<'pass' | 'add'>()
  const money = (c: number) => formatMoney(c, business.currency)
  const pesos = (p: number) => money(Math.round(p * 100))
  const text = cutText(state, r, cfg)
  const hojas = `${r.board.sheets.length} hoja${r.board.sheets.length === 1 ? '' : 's'}`
  const m2 = Math.round(r.m2 * 100) / 100

  function pick(key: string) {
    const nt = templateOf(key)
    const values = defaultValues(nt)
    setRaw(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))
    onChange({ key, values, opts: { ...state.opts, fondo: nt.fondo, cubierta: key === 'cocina', ...(nt.ruedas && { apoyo: 'ruedas' as const }) }, ...(key === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }) })
    setMsg(undefined)
  }
  const [favName, setFavName] = useState<string>()
  const [favMsg, setFavMsg] = useState<{ ok: boolean; text: string }>()
  function loadFavorite(st: unknown) {
    const ns = structuredClone(st) as BaseState
    if (!ns?.key || !ns.values) return
    setRaw(Object.fromEntries(Object.entries(ns.values).map(([k, v]) => [k, String(v)])))
    onChange(ns)
    setFavMsg({ ok: true, text: 'Favorito cargado: ajusta lo que cambie.' })
  }
  async function keepFavorite() {
    try {
      await saveFavorite(business, favName ?? baseTitle(state), state)
      setFavName(undefined)
      setFavMsg({ ok: true, text: 'Guardado en favoritos.' })
    } catch (e) { setFavMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }) }
  }
  function preset(i: number) {
    const p = t.presets?.[i]
    if (!p) return
    const values = { ...state.values, ...p.v }
    setRaw(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))
    onChange({ ...state, values })
  }
  function setValue(k: string, v: string) {
    setRaw({ ...raw, [k]: v })
    const fd = t.fields.find((x) => x.k === k)
    const n = readNumber(v) ?? 0
    onChange({ ...state, values: { ...state.values, [k]: fd && fieldCount(fd) ? clampCount(fd, n) : n } })
  }
  /** Al salir del campo, si lo escrito es un número, se enseña el que quedó (una cantidad pasada de su tope baja al tope). */
  const settle = (k: string) => { if (raw[k] !== undefined && readNumber(raw[k]) !== null) setRaw(({ [k]: _done, ...rest }) => rest) }
  const setOpt = <K extends keyof BaseState['opts']>(k: K, v: BaseState['opts'][K]) => onChange({ ...state, opts: { ...state.opts, [k]: v } })

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMsg({ ok: true, text: 'Despiece copiado.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' })
    }
  }
  async function csv() {
    const name = `despiece-${state.key}.csv`
    // El BOM hace que Excel lea bien los acentos.
    const ok = await downloadBlob(new Blob(['﻿' + cutCsv(r, state.opts.veta)], { type: 'text/csv;charset=utf-8' }), name)
    setMsg(ok ? { ok: true, text: `Se descargó ${name}.` } : { ok: false, text: 'No se pudo descargar el archivo.' })
  }

  async function labels() {
    const name = `etiquetas-${state.key}.pdf`
    const ok = await downloadBlob(new Blob([labelsPdf(r.built.pieces, baseTitle(state)) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), name)
    setMsg(ok ? { ok: true, text: `Se descargó ${name}: imprímelo, recorta y pega cada etiqueta en su pieza.` } : { ok: false, text: 'No se pudo descargar el archivo.' })
  }

  async function sct(which: 'board' | 'mdf') {
    const name = `${state.key}${which === 'mdf' ? '-fondos' : ''}.sct`
    const ok = await downloadBlob(new Blob([sketchCutFile(r, cfg, which, state.opts.veta)], { type: 'application/octet-stream' }), name)
    setMsg(ok ? { ok: true, text: `Se descargó ${name}: ábrelo en SketchCut PRO.` } : { ok: false, text: 'No se pudo descargar el archivo.' })
  }

  // Al pasar a la cotización va el cálculo de lo que está escrito ahora mismo, no el de un paso atrás.
  const fresh = () => (stale ? calcBase(state, cfg) : r)
  const pass = () => onPass(state, fresh())
  const add = () => { onAdd?.(state, fresh()); setMsg({ ok: true, text: 'Agregado a la cotización con varias partidas (pestaña Servicios).' }) }

  const listDiff = t.lista ? Math.round(t.lista * 100 * Math.max(1, state.opts.iguales)) - price.costCents : undefined

  return (
    <>
      <PriceCard stale={stale} short={firstError
        ? <><strong className="quoter-big">Faltan medidas</strong><small className="muted">{firstError.text}</small></>
        : <><strong className="quoter-big">{money(price.priceCents)}</strong><small className="muted">{hojas} · {m2} m²</small></>}>
        <small className="muted">Precio sugerido · {baseTitle(state)}</small>
        {firstError ? (
          <>
            <strong className="quoter-big">Faltan medidas</strong>
            <small className="muted">{firstError.text}</small>
          </>
        ) : (
          <>
            <strong className="quoter-big">{money(price.priceCents)}</strong>
            <small className="muted">
              {showCosts ? `Material ${pesos(r.material)} · ` : ''}{Math.round(r.hours * 10) / 10} h · {noCaben.length ? `${noCaben.length === 1 ? 'falta 1 pieza' : `faltan ${noCaben.length} piezas`} por acomodar` : `${hojas} de tablero${r.mdf.sheets.length ? ` + ${r.mdf.sheets.length} de fondo` : ''}`}
              <br />{m2} m² de tablero en piezas{used && !noCaben.length ? ` · se aprovecha el ${used} % de ${r.board.sheets.length === 1 ? 'la hoja' : 'las hojas'}` : ''}{r.precio != null && r.m2 > 0 ? ` · ${pesos(Math.round(price.priceCents / 100 / r.m2))} por m²` : ''}
              {fleteCents > 0 && <><br />Incluye flete ({km} km): {money(fleteCents)}</>}
            </small>
          </>
        )}
      </PriceCard>
      {noCaben.length > 0 && (
        <p className="notice bad" role="alert">No caben en la hoja: {noCaben.map((pc) => `${pc.n} (${pc.l}×${pc.a})`).join(', ')}. Pártelas en dos o cambia la medida de la hoja en Mis costos. Mientras tanto, las hojas y el material salen incompletos.</p>
      )}
      {avisos.map((n) => <p key={n} className="notice warn" role="note">{n.slice(STD_NOTE.length)}</p>)}

      <details className="card form fold-card">
        <summary><h2><Star className="i-inline" aria-hidden /> Favoritos</h2></summary>
        {business.favorites?.length ? (
          <div className="fav-row">
            {business.favorites.map((f) => (
              <span key={f.name} className="chip">
                <button type="button" className="link" onClick={() => loadFavorite(f.state)}>{f.name}</button>
                <button type="button" className="link danger-link" aria-label={`Quitar ${f.name}`} onClick={() => void removeFavorite(business, f.name)}>×</button>
              </span>
            ))}
          </div>
        ) : <p className="muted">Guarda aquí los muebles que cotizas seguido para abrirlos con un toque.</p>}
        {favName === undefined
          ? <button type="button" className="btn ghost small" onClick={() => setFavName(baseTitle(state))}>Guardar este mueble en favoritos</button>
          : (
            <div className="fav-row">
              <input aria-label="Nombre del favorito" value={favName} onChange={(e) => setFavName(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
              <button type="button" className="btn primary small" onClick={() => void keepFavorite()}>Guardar</button>
              <button type="button" className="btn ghost small" onClick={() => setFavName(undefined)}>Cancelar</button>
            </div>
          )}
        {favMsg && <p className={favMsg.ok ? 'success' : 'error'} role="status">{favMsg.text}</p>}
      </details>

      <section className="card form">
        <div>
          <strong>Mueble</strong>
          <FurniturePicker value={`base:${state.key}`} onPick={(v) => pick(v.slice(5))} items={GROUPS.flatMap((g) => TEMPLATES.filter((x) => x.group === g && x.key !== 'disenador').map((x) => ({ v: `base:${x.key}`, n: x.name, g: g as string, tag: 'Con despiece exacto' })))} />
        </div>
        {t.presets && (
          <label>
            <span>Modelo de referencia <small className="muted">(rellena las medidas; luego puedes cambiarlas)</small></span>
            <select value="" onChange={(e) => preset(Number(e.target.value))}>
              <option value="">Elige un modelo…</option>
              {t.presets.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
          </label>
        )}
        {NEW_KEYS.has(state.key) && !checked && (
          <p className="note-box" role="note">Este mueble trae medidas estándar. Revísalas contra lo que tú fabricas antes de cortar. <button type="button" className="link" onClick={() => { try { localStorage.setItem(`houselite-medidas-ok-${state.key}`, '1') } catch { /* sin espacio */ } setOkTick(okTick + 1) }}>Ya las revisé</button></p>
        )}
        {state.key === 'cocina' ? <KitchenForm k={state.kitchen ?? DEFAULT_KITCHEN} onChange={(kitchen) => onChange({ ...state, kitchen })} /> : (
        <div className="two fields">
            {t.fields.filter((fd) => fieldShown(fd, state.values)).map((fd) => (
              <label key={fd.k} className={fieldWide(fd) ? 'wide' : undefined}>
                <span>{fd.label}{fieldMm(fd) && <small className="muted"> (mm)</small>}</span>
                {fd.choices ? (
                  <select value={state.values[fd.k] ?? fd.def} onChange={(e) => setValue(fd.k, e.target.value)}>
                    {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                ) : (
                  <input value={raw[fd.k] ?? String(state.values[fd.k] ?? fd.def)} onChange={(e) => setValue(fd.k, e.target.value)} onBlur={() => settle(fd.k)} inputMode="numeric" aria-invalid={issues[fd.k]?.level === 'error' || undefined} />
                )}
                {issues[fd.k]
                  ? <small className={`hint ${issues[fd.k].level === 'error' ? 'error' : 'field-warn'}`} role={issues[fd.k].level === 'error' ? 'alert' : 'note'}>{issues[fd.k].text}</small>
                  : !fd.choices && fieldMm(fd) && (state.values[fd.k] ?? fd.def) > 0 && <small className="muted mm-eq">= {(state.values[fd.k] ?? fd.def) / 10} cm</small>}
              </label>
            ))}
          </div>
        )}
        <div className="two">
          <label className="wide">
            Material del tablero
            <select value={state.opts.tablero ?? 'melamina'} onChange={(e) => {
              const v = e.target.value as Tablero
              // La madera tiene veta: las piezas no se giran. MDF y melamina lisa sí se pueden girar.
              onChange({ ...state, opts: { ...state.opts, tablero: v, veta: v === 'madera' ? true : v === 'mdf' ? false : state.opts.veta, esp: v === 'madera' && state.opts.esp < 18 ? 18 : state.opts.esp } })
            }}>
              {(Object.keys(TABLERO_LABEL) as Tablero[]).map((k) => <option key={k} value={k}>{TABLERO_LABEL[k]}</option>)}
            </select>
          </label>
          <label>
            Espesor del tablero
            <select value={state.opts.esp} onChange={(e) => setOpt('esp', Number(e.target.value))}>
              {[...new Set([9, 12, 15, 18, 19, 25, cfg.esp, state.opts.esp])].sort((a, b) => a - b).map((x) => <option key={x} value={x}>{x} mm</option>)}
            </select>
          </label>
          <label>
            ¿Cuántos iguales?
            <input value={raw.__n ?? String(state.opts.iguales || 1)} inputMode="numeric"
              onChange={(e) => { setRaw({ ...raw, __n: e.target.value }); setOpt('iguales', Math.max(1, Math.min(MAX_IGUALES, parseInt(e.target.value) || 1))) }}
              onBlur={() => setRaw(({ __n: _n, ...rest }) => rest)} />
          </label>
          <label className="wide">
            Fondo
            <select value={state.opts.fondo} onChange={(e) => setOpt('fondo', e.target.value as BaseState['opts']['fondo'])}>
              <option value="embutido">Embutido en ranura</option>
              <option value="sobrepuesto">Sobrepuesto por detrás</option>
              <option value="ninguno">Sin fondo</option>
            </select>
          </label>
          {t.estilo && (
            <label className="wide">
              Estructura
              <select value={state.opts.estilo} onChange={(e) => setOpt('estilo', e.target.value as BaseState['opts']['estilo'])}>
                <option value="A">A · laterales completos</option>
                <option value="B">B · techo encima</option>
              </select>
            </label>
          )}
        </div>
        <label className="check"><input type="checkbox" checked={state.opts.veta} onChange={(e) => setOpt('veta', e.target.checked)} /><span>Color con veta (no girar piezas)</span></label>
        <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => setOpt('suave', e.target.checked)} /><span>Cierre suave</span></label>
        <StylePicker state={state} onChange={onChange} />
        <label>
          Apoyo en el piso
          <select value={state.opts.apoyo ?? 'normal'} onChange={(e) => setOpt('apoyo', e.target.value as Apoyo)}>
            {(Object.keys(APOYO_LABEL) as Apoyo[]).map((k) => <option key={k} value={k}>{APOYO_LABEL[k]}</option>)}
          </select>
        </label>
        {t.cubierta && <label className="check"><input type="checkbox" checked={state.opts.cubierta} onChange={(e) => setOpt('cubierta', e.target.checked)} /><span>Incluir cubierta ({pesos(cubPrice(cfg, state.opts.cubiertaTipo))} por metro)</span></label>}
        {t.cubierta && state.opts.cubierta && (
          <label>
            Tipo de cubierta
            <select value={state.opts.cubiertaTipo ?? 'post'} onChange={(e) => setOpt('cubiertaTipo', e.target.value as CubiertaTipo)}>
              {(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((k) => <option key={k} value={k}>{CUBIERTA_LABEL[k]}</option>)}
            </select>
          </label>
        )}
      </section>

      {t.tips.length > 0 && <p className="note-box">{t.tips.join(' ')}</p>}

      <details className="card fold-card">
        <summary><h2>Lo que lleva <small className="muted">· material y herrajes</small></h2></summary>
        <ul className="fixed-paid">
          <li>{r.board.sheets.length} hoja{r.board.sheets.length === 1 ? '' : 's'} de {cfg.hojaL}×{cfg.hojaA}{r.board.sheets.length ? ` · aprovechamiento ${Math.round(r.board.sheets.reduce((a, s) => a + s.usedPct, 0) / r.board.sheets.length)} %` : ''}</li>
          {r.board.sheets.length > 0 && (() => { const total = (r.board.sheets.length * cfg.hojaL * cfg.hojaA) / 1e6; const sobra = Math.max(0, total - r.m2); return <li>Sobran {sobra.toFixed(2)} m² de tablero ({Math.round((sobra / total) * 100)} % de lo que se abre): se quedan como retazo en el taller</li> })()}
          {r.mdf.sheets.length > 0 && <li>{r.mdf.sheets.length} hoja{r.mdf.sheets.length === 1 ? '' : 's'} de fondo de 3 mm</li>}
          <li>Canto delgado: {r.edge.d.toFixed(1)} m · canto grueso: {r.edge.g.toFixed(1)} m <small className="muted">(con 10 % de desperdicio)</small></li>
          {hardwareList(r.built.hw, r.tornillos, state.opts.suave, r, state.opts.pushOpen).map((h) => <li key={h}>{h}</li>)}
          {(r.built.extras ?? []).map((x) => <li key={x.name}>{x.qty} {x.unit} de {x.name.toLowerCase()}</li>)}
          {r.tapas > 0 && <li>{r.tapas} tapa tornillos{r.clavos ? ` · ${r.clavos} clavos de 1" para fondos` : ''}{r.deslizadores ? ` · ${r.deslizadores} deslizadores` : ''}</li>}
          <li>{Math.round(r.hours * 10) / 10} horas de trabajo (con instalación)</li>
        </ul>
        {showCosts && (
          <>
            <h3>Material: {pesos(r.material)}</h3>
            <ul className="fixed-paid">{r.parts.map(([n, v]) => <li key={n}>{n}: {pesos(v)}</li>)}</ul>
            {listDiff !== undefined && (
              <p className={`note-box ${listDiff + price.laborCents < 0 ? 'bad' : ''}`}>
                {listDiff >= 0
                  ? <>A tu precio de {pesos(t.lista! * Math.max(1, state.opts.iguales))} te quedan <strong>{money(listDiff)}</strong> después de material, tu sueldo y el taller.</>
                  : <>A tu precio de {pesos(t.lista! * Math.max(1, state.opts.iguales))} {listDiff + price.laborCents >= 0
                    ? <>cubres material y taller y te quedan <strong>{money(listDiff + price.laborCents)}</strong> por tu trabajo; para tu sueldo completo faltarían {money(-listDiff)}.</>
                    : <>no alcanza para el material y taller que dice Mis costos ({money(price.materialCents + price.shopCents)}). Si a ti te cuesta menos (la hoja, las correderas…), cámbialo en Mis costos.</>}</>}
              </p>
            )}
          </>
        )}
      </details>

      <details className="card fold-card">
        <summary><h2>Despiece <small className="muted">· {r.built.pieces.reduce((a, x) => a + x.q, 0)} piezas</small></h2></summary>
        <div className="scroll">
          <table className="cut-table edge-last fit">
            <thead><tr><th>Cant.</th><th>Pieza</th><th>Largo</th><th>Ancho</th><th>Cantos</th></tr></thead>
            <tbody>
              {r.built.pieces.map((p, i) => (
                <tr key={i}><td>{p.q}</td><td>{p.n}{p.mdf ? ' · MDF 3 mm' : ''}</td><td>{p.l}</td><td>{p.a}</td><td>{p.mdf ? '—' : edgeText(p.e)}{p.ranura ? ' · R' : ''}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {r.built.pieces.some((p) => p.ranura) && <small className="muted">R = ranura para el fondo del cajón (4 mm de ancho, 8 de profundo, a 18 mm del borde).</small>}
        {r.built.notes.filter((n) => !n.startsWith(STD_NOTE)).map((n) => <p key={n} className="muted">{n}</p>)}
      </details>

      {(() => {
        const [W, H, D] = t.dims({ ...defaultValues(t), ...state.values })
        return W > 0 && H > 0 ? <><Plan2D width={W} height={H} depth={D || 400} doors={r.built.puertas} drawers={r.built.cajones} front={r.built.front} title={baseTitle(state)} business={business.name} /><Furniture3D width={W} height={H} depth={D || state.opts.esp || 15} toe={toeOf(r.built.pieces)} doors={r.built.puertas} drawers={r.built.cajones} front={r.built.front} title={baseTitle(state)} business={business.name} /></> : null
      })()}

      <details className="card fold-card" open>
        <summary><h2>Acomodo en hojas</h2></summary>
        <small className="muted">Meta: más de 90 % de uso por hoja. {state.opts.veta ? 'Con veta: ninguna pieza se gira.' : ''}</small>
        <Sheets layout={r.board} pieces={r.built.pieces} l={cfg.hojaL} a={cfg.hojaA} label="Tablero" veta={state.opts.veta} />
        <Sheets layout={r.mdf} pieces={r.built.pieces} l={MDF_SHEET.l} a={MDF_SHEET.a} label="Fondo 3 mm" />
      </details>

      <OffcutTools business={business} kerf={cfg.sierra} esp={state.opts.esp} fixed={state.opts.veta} title={baseTitle(state)} sheetPrice={cfg.hoja} sheetArea={cfg.hojaL * cfg.hojaA}
        board={r.built.pieces.filter((p) => !p.mdf).map((p) => ({ n: p.n, l: p.l, a: p.a, q: p.q }))}
        fondo={r.built.pieces.filter((p) => p.mdf).map((p) => ({ n: p.n, l: p.l, a: p.a, q: p.q }))}
        rests={[
          ...r.board.sheets.flatMap((s, i) => usableRests(s.free).map((x) => ({ ...x, esp: state.opts.esp, kind: 'tablero' as const, sheet: i + 1 }))),
          ...r.mdf.sheets.flatMap((s, i) => usableRests(s.free).map((x) => ({ ...x, esp: 3, kind: 'fondo' as const, sheet: i + 1 }))),
        ]} />

      <section className="card form">
        {ask && noCaben.length > 0 ? (
          <div className="confirm" role="alertdialog" aria-label="Hay piezas que no caben en la hoja">
            <p className="notice bad">Hay {noCaben.length === 1 ? '1 pieza que no cabe' : `${noCaben.length} piezas que no caben`} en la hoja: el material va a salir corto. ¿{ask === 'pass' ? 'Pasar al cotizador' : 'Agregar a la cotización'} de todos modos?</p>
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setAsk(undefined)}>Revisar medidas</button>
              <button type="button" className="btn primary" onClick={() => { const what = ask; setAsk(undefined); if (what === 'pass') pass(); else add() }}>Sí, {ask === 'pass' ? 'pasar' : 'agregar'} así</button>
            </div>
          </div>
        ) : (
          <>
            {firstError && <p className="notice bad" role="alert">Para cotizarlo, corrige las medidas marcadas en rojo. {firstError.text}</p>}
            <button type="button" className="btn primary" disabled={!!firstError} onClick={() => (noCaben.length ? setAsk('pass') : pass())}>Pasar al cotizador</button>
            {onAdd && <button type="button" className="btn ghost" disabled={!!firstError} onClick={() => (noCaben.length ? setAsk('add') : add())}>Agregar a la cotización</button>}
          </>
        )}
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => void copy()}>Copiar despiece</button>
          <a className="btn sale" href={whatsappLink(text, '', business.country)} target="_blank" rel="noopener noreferrer">Enviar despiece por WhatsApp</a>
        </div>
        <ToCutsButton pieces={r.built.pieces} title={baseTitle(state)} />
        <button type="button" className="btn ghost" onClick={() => void sct('board')}>Descargar para SketchCut PRO (.sct)</button>
        {r.mdf.sheets.length > 0 && <button type="button" className="btn ghost" onClick={() => void sct('mdf')}>Fondos de 3 mm para SketchCut (.sct)</button>}
        <button type="button" className="btn ghost" onClick={() => void csv()}>Descargar CSV (para optimizador o maderería)</button>
        <button type="button" className="btn ghost" onClick={() => void labels()}>Etiquetas para las piezas (PDF)</button>
        {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      </section>
      <Guide />
      <p className="muted center">Las medidas de los planos son guía; verifica en obra.</p>
    </>
  )
}

const KINDS: KKind[] = ['bajo', 'cajonera', 'fregadero', 'estufa', 'alacena', 'torre', 'esquinero', 'refri', 'ajuste']

/** Asistente de cocinas: forma, paredes y aparatos; luego la lista de módulos se puede cambiar a mano. */
function KitchenForm({ k, onChange }: { k: KitchenState; onChange: (k: KitchenState) => void }) {
  // Cambiar la forma, las paredes o los aparatos vuelve a repartir los módulos.
  const set = (patch: Partial<KitchenState>) => onChange({ ...k, ...patch, modules: undefined })
  const mods = modulesOf(k)
  const ws = walls(k)
  const editMods = (next: KModule[]) => onChange({ ...k, modules: next })
  const warn = kitchenWarnings(k)
  const spot = (name: 'fregadero' | 'estufa' | 'refri', label: string, widths: number[]) => {
    const sp: Spot = k[name]
    return (
      <fieldset className="kitchen-spot">
        <legend>{label}</legend>
        <div className="three">
          <label>Pared<select value={sp.pared} onChange={(e) => set({ [name]: { ...sp, pared: e.target.value as Pared } })}>{ws.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
          <label><span>Desde el inicio <small className="muted">(mm)</small></span><input value={sp.pos} inputMode="numeric" onChange={(e) => set({ [name]: { ...sp, pos: parseInt(e.target.value) || 0 } })} /></label>
          <label><span>Ancho <small className="muted">(mm)</small></span><select value={sp.ancho} onChange={(e) => set({ [name]: { ...sp, ancho: Number(e.target.value) } })}>{widths.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
        </div>
      </fieldset>
    )
  }
  return (
    <>
      <div className="seg three-seg" role="group" aria-label="Forma de la cocina">
        {(['lineal', 'L', 'U', 'paralela'] as const).map((f) => <button key={f} type="button" className={k.forma === f ? 'on' : ''} onClick={() => set({ forma: f })}>{f === 'lineal' ? 'Lineal' : f === 'paralela' ? 'Paralela' : `En ${f}`}</button>)}
      </div>
      <div className="three">
        {ws.map((w) => (
          <label key={w}><span>Pared {w} <small className="muted">(mm)</small></span><input value={k.paredes[w] || ''} inputMode="numeric" onChange={(e) => set({ paredes: { ...k.paredes, [w]: parseInt(e.target.value) || 0 } })} /></label>
        ))}
      </div>
      <small className="muted">{k.forma === 'paralela' ? 'Dos filas frente a frente con pasillo de 1.20 m: A y B no se tocan.' : k.forma === 'L' ? 'A y B se juntan en la esquina (el final de A con el inicio de B).' : k.forma === 'U' ? 'B es la pared del fondo; A y C son los lados (A termina y C empieza en las esquinas con B).' : 'Todo en una sola pared.'}</small>
      {spot('fregadero', 'Fregadero', [600, 800, 900, 1000])}
      {spot('estufa', 'Estufa o parrilla', [600, 900])}
      {spot('refri', 'Refri (hueco)', [700, 750, 800, 900, 1000])}
      <label className="check"><input type="checkbox" checked={k.alacenas} onChange={(e) => set({ alacenas: e.target.checked })} /><span>Lleva alacenas</span></label>
      <label className="check"><input type="checkbox" checked={k.torre} onChange={(e) => set({ torre: e.target.checked })} /><span>Lleva torre / despensa de 60</span></label>
      <label className="check"><input type="checkbox" checked={!!k.sobreRefri} onChange={(e) => set({ sobreRefri: e.target.checked })} /><span>Lleva mueble arriba del refri (40 cm de alto)</span></label>
      {warn.length > 0 && <ul className="warn-list">{warn.map((w) => <li key={w} className="warn">{w}</li>)}</ul>}
      <h3>Módulos <small className="muted">({mods.filter((m) => m.kind !== 'refri' && m.kind !== 'ajuste').length})</small></h3>
      <ul className="kitchen-mods">
        {mods.map((m, i) => (
          <li key={m.id}>
            <span className="badge muted">{m.pared}</span>
            <select aria-label={`Tipo del módulo ${i + 1}`} value={m.kind} onChange={(e) => editMods(mods.map((x) => (x.id === m.id ? { ...x, kind: e.target.value as KKind } : x)))}>
              {KINDS.map((kd) => <option key={kd} value={kd}>{KIND_NAME[kd]}</option>)}
            </select>
<input aria-label={`Ancho del módulo ${i + 1} (mm)`} key={`${m.id}-${m.ancho}`} defaultValue={m.ancho} inputMode="numeric" list="kitchen-std" onBlur={(e) => { const v = parseInt(e.target.value) || 0; if (v >= 20 && v !== m.ancho) editMods(setModuleWidth(k, mods, m.id, v)) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
            {m.fijo ? <button type="button" className="chip on" aria-label={`Quitar la medida fija del módulo ${i + 1}`} onClick={() => editMods(releaseModule(k, mods, m.id))}>fija</button> : <span />}
            <button type="button" className="btn small ghost" aria-label={`Quitar el módulo ${i + 1}`} onClick={() => editMods(mods.filter((x) => x.id !== m.id))}>✕</button>
          </li>
        ))}
      </ul>
      <datalist id="kitchen-std">{STD.map((w) => <option key={w} value={w} />)}</datalist>
      <small className="muted">Escribe el ancho (mm) del módulo que quieras: queda fijo y los demás de esa pared se reparten en partes iguales. Toca «fija» para soltarlo.</small>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => editMods([...mods, { id: `n${Date.now()}`, pared: ws[0], kind: 'bajo', ancho: 600 }])}>Agregar módulo</button>
        {k.modules && <button type="button" className="btn ghost" onClick={() => onChange({ ...k, modules: undefined })}>Volver a repartir</button>}
      </div>
    </>
  )
}

/** Guía rápida de taller: reglas de diseño en corto. */
function Guide() {
  return (
    <details className="card guide">
      <summary><strong>Guía rápida de taller</strong></summary>
      <ul>
        <li><strong>Alturas:</strong> el bajo de cocina termina en 90 cm (caja de 78, zoclo y cubierta). El zoclo mide de 10 a 15 cm y va al menos 7.5 cm hacia adentro de la puerta. La alacena va de 1.40 a 1.50 m del piso; si el bajo tiene poco fondo, súbela.</li>
        <li><strong>Fondos:</strong> bajo de 55 a 60 cm, alacena de 30 a 35, torre de 60 (con horno, 60 exactos y salida de calor atrás) y clóset de 58 a 60.</li>
        <li><strong>Anchos de módulo:</strong> 30, 45, 50, 60, 75, 80, 90 y 100 cm. Horno, estufa y campana: 60 o 90.</li>
        <li><strong>Materiales:</strong> la estructura aguanta en 15 mm; las puertas mejor en 18 para que la bisagra muerda. El zoclo, de un material que aguante la humedad.</li>
        <li><strong>Bisagra de cazoleta:</strong> barreno de 35 mm a 14 de profundidad, con la orilla a 5 mm del canto (el centro queda a 22.5).</li>
        <li><strong>Correderas:</strong> ocupan 12.7–13 mm por lado; sepáralas 2 mm del lateral y deja 16 mm libres arriba de cada cajón.</li>
        <li><strong>Tornillos:</strong> 4×50 para estructura; 4×30 o 3.5×17 para herrajes. Siempre con barreno guía y nunca a menos de 50 mm de una esquina.</li>
        <li><strong>Tornillo y broca guía según el espesor:</strong> 9 mm → tornillo #5 con broca de 2 mm · 12 mm → #6 con broca de 2.5 · 15 mm → #8 con broca de 3 · 18 mm → #10 con broca de 4. Mínimo 25 mm del borde.</li>
        <li><strong>Vidrio:</strong> incoloro, pavonado o templado. El templado no se corta después: pídelo a la medida exacta.</li>
        <li><strong>Puertas que abren hacia arriba:</strong> pistón de 50 a 120 N según el peso; deja 130 mm libres al frente.</li>
        <li><strong>Muros chuecos:</strong> deja holgura y tápala con piezas de ajuste de 5 a 10 cm.</li>
        <li><strong>Sin jaladeras:</strong> usa puertas dobles; si queda un módulo de una puerta, ponlo en la orilla.</li>
        <li><strong>Errores comunes:</strong> zoclo de melamina común, herrajes baratos, módulos que no coinciden con los aparatos y poco espacio entre la cubierta y la alacena (mínimo 30 cm).</li>
      </ul>
    </details>
  )
}
