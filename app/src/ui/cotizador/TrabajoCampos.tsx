import { useMemo, type ReactNode } from 'react'
import { calcBase, conTablero, TABLERO_LABEL, type BaseState, type Tablero } from '../../data/bases'
import { NIDO_MATERIAL, type NidoMaterial } from '../../data/nido'
import { saveOptions } from '../../data/quoteOptions'
import {
  ANUNCIO_KEY, BOARD_KEY, BOARD_WOOD_LABEL, boardUnitCents, calcQuote, DOOR_KEY, DOOR_STD, dosPreciosDe, LED_LABEL, NIDO_KEY, opcionesQueCuentan, PICNIC_KEY, RECEPTION_KEY, receptionState, SIMPLE_KEY, TABLAS_KEY, tablasCalc, TAPIZ_KEY, TARIMA_KEY, unitName,
  type BoardWood, type ReceptionSpec, type TablasSpec,
} from '../../data/quoter'
import ClosetPrecio from '../ClosetPrecio'
import AnuncioFields from '../AnuncioFields'
import LiveNum from '../LiveNum'
import MedFields, { CampoCm, Contador, NORMAL, pasaDe } from '../MedFields'
import NidoFields from '../NidoFields'
import PicnicFields from '../PicnicPanel'
import { conExtras, IVA_RATE, num } from '../quoterDraft'
import TapizFields from '../TapizFields'
import TarimaFields from '../TarimaFields'
import { AvisoHoja, SinHoja } from './MuebleCampos'
import type { Cot } from './useCotizador'

/** Bordes con canto de una tabla suelta. */
const TABLA_EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GG--', '2 largos grueso'], ['GGGG', '4 lados grueso']]

/** Trabajo a ojo: solo lleva el material y las horas que se escriben. */
export const esAOjo = ({ e, form }: Pick<Cot, 'e' | 'form'>) => e.f.type === 'otro' && !form.base && !form.serv && !form.parts
/** Una medida que se guarda en centímetros. */
const Cm = ({ label, v, on, nombre, placeholder, de, normal }: { label: ReactNode; v: number; on: (cm: number) => void; nombre?: string; placeholder?: string; /** Qué medida es, para entenderla en cm, mm o metros. */ de: keyof typeof NORMAL; /** Su medida de siempre (cm). */ normal?: number }) => <CampoCm label={label} nombre={nombre} placeholder={placeholder} rango={NORMAL[de]} normal={normal && normal * 10} aviso={pasaDe(v * 10, NORMAL[de])} mm={v * 10} onChange={(mm) => on(mm / 10)} />
const texto = (n: number) => (n ? String(n) : '')

/** Las medidas de cada tipo de trabajo. */
export default function TrabajoCampos({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, set, cfg, types, mats, business, money, form, type, r, medKind, builtin, isMed, isDesk, fijo } = c
  const { f, simple, desk, door, byMed, med, board, tablas, recep } = e
  const own = (k: string) => f.type === k && !(k in types)
  const isBoard = own(BOARD_KEY), isTablas = own(TABLAS_KEY), isNido = own(NIDO_KEY), isAnuncio = own(ANUNCIO_KEY), isTarima = own(TARIMA_KEY), isTapiz0 = own(TAPIZ_KEY), isPicnic = own(PICNIC_KEY), isRecep = own(RECEPTION_KEY), isSimple = own(SIMPLE_KEY)
  const setF = (x: typeof f) => set({ f: x }), setSimple = (x: typeof simple) => set({ simple: x }), setDesk = (x: typeof desk) => set({ desk: x }), setDoor = (x: typeof door) => set({ door: x })
  const setBoard = (x: typeof board) => set({ board: x }), setTablas = (x: typeof tablas) => set({ tablas: x }), setRecep = (x: typeof recep) => set({ recep: x })
  const cajones = Math.round(num(desk.cajones))
  const aOjo = esAOjo(c)
  /** Se cuenta entero (piezas o juegos), no por metro. */
  const counted = ['pieza', 'juego'].includes(unitName(type.u))
  const cuantos = !form.base && !form.parts && !(form.serv && num(f.q) <= 1) && (counted
        ? <Contador label={`Cantidad (${type.u})`} n={Math.max(0, Math.round(num(f.q)))} min={1} max={999} onChange={(n) => setF({ ...f, q: String(n) })} />
        : unitName(type.u) === 'metro'
        // El largo se escribe como los demás: 240, 2.40 o 2400 son lo mismo. Así «240» no se cobra como 240 metros.
        ? <CampoCm label={<>Largo total <small className="muted">(son {Math.round(num(f.q) * 100) / 100} m)</small></>} nombre="Largo total" rango={NORMAL.corrido} mm={Math.round(num(f.q) * 1000)} onChange={(mm) => setF({ ...f, q: mm ? String(mm / 1000) : '' })} />
        : (
          <label>
            Cantidad <small className="muted">({type.u})</small>
            <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} inputMode="decimal" />
          </label>
        ))
  return (
    <>
      {medKind && !builtin && (
        <div className="seg" role="group" aria-label="Cómo cotizar">
          <button type="button" className={byMed ? 'on' : ''} aria-pressed={byMed} onClick={() => set({ byMed: true, f: { ...f, q: '1' } })}>Por medidas</button>
          <button type="button" className={byMed ? '' : 'on'} aria-pressed={!byMed} onClick={() => set({ byMed: false, f: { ...f, q: String(Math.max(0.1, num(med.largo) / 100)) } })}>Por metro lineal</button>
        </div>
      )}
      {isMed && medKind && (
        <>
          <MedFields kind={medKind} tv={c.form.tv ?? 0} form={med} cuantos={cuantos} onChange={(med) => set({ med })} onHoy={() => set({ tv: 5 })} avisos={{ largo: <AvisoHoja c={c} k="largo" />, alto: <AvisoHoja c={c} k="alto" />, fondo: <AvisoHoja c={c} k={c.grande && !['largo', 'alto'].includes(c.grande.k) ? c.grande.k : 'fondo'} /> }} />
        </>
      )}
      {isTablas && (() => {
        const tb = tablasCalc(tablas, cfg, mats.find((m) => m.n === form.mat)?.hoja ?? cfg.hoja)
        const pon = (i: number, patch: Partial<TablasSpec['tablas'][number]>) => setTablas({ tablas: tablas.tablas.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
        return (
          <fieldset className="grupo tablas">
            <legend>Tablas de melamina</legend>
            {tablas.tablas.map((t, i) => (
              <div key={i} className="tabla-row">
                <label className="tabla-name">Nombre<input value={t.n} onChange={(e) => pon(i, { n: e.target.value })} placeholder="Repisa" /></label>
                <Cm de="tablaLargo" label="Largo" v={t.largo} on={(largo) => pon(i, { largo })} />
                <Cm de="tablaAncho" label="Ancho" v={t.ancho} on={(ancho) => pon(i, { ancho })} />
                <label>Cuántas<input value={t.q || ''} onChange={(e) => pon(i, { q: Math.round(num(e.target.value)) })} inputMode="numeric" /></label>
                <label className="tabla-edge">Canto
                  <select value={t.e} onChange={(e) => pon(i, { e: e.target.value })}>
                    {TABLA_EDGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                {tablas.tablas.length > 1 && <button type="button" className="icon-btn" aria-label={`Quitar ${t.n || 'tabla'}`} onClick={() => setTablas({ tablas: tablas.tablas.filter((_, j) => j !== i) })}>✕</button>}
              </div>
            ))}
            <button type="button" className="btn ghost small" onClick={() => setTablas({ tablas: [...tablas.tablas, { n: 'Tabla', largo: 0, ancho: 0, q: 1, e: '----' }] })}>+ Otra medida</button>
            {c.sinHoja.length > 0 && <SinHoja piezas={c.sinHoja} />}
            <p className="note-box">{tb.piezas} {tb.piezas === 1 ? 'tabla' : 'tablas'} · {Math.round(tb.m2 * 100) / 100} m² de tablero{tb.cantoM ? ` · ${Math.round(tb.cantoM * 10) / 10} m de canto` : ''}. {cfg.m2Precio > 0 ? `Precio por m² (${money(cfg.m2Precio * 100)} el m², mínimo ${money(cfg.m2Min * 100)}), con corte y canto incluidos.` : 'Se cobra a costo + ganancia (no tienes precio por m² en Mis costos).'}</p>
            <small className="muted">El despiece de la obra sale de esta lista, para cortarlo en Modo taller.</small>
          </fieldset>
        )
      })()}
      {isBoard && (
        <fieldset className="grupo">
          <legend>Tabla de picar</legend>
          <div className="chips wrap" role="group" aria-label="Madera">
            {(Object.keys(BOARD_WOOD_LABEL) as BoardWood[]).map((w) => <button key={w} type="button" className={`chip ${board.madera === w ? 'on' : ''}`} aria-pressed={board.madera === w} onClick={() => setBoard({ ...board, madera: w })}>{BOARD_WOOD_LABEL[w]} <small>${w === 'parota' ? cfg.tablaParota : w === 'cedro' ? cfg.tablaCedro : cfg.tablaPino}/cm²</small></button>)}
          </div>
          <div className="two">
            <Cm de="picar" label="Ancho" v={board.ancho} on={(ancho) => setBoard({ ...board, ancho })} />
            <Cm de="picar" label="Largo" v={board.largo} on={(largo) => setBoard({ ...board, largo })} />
          </div>
          <label className="check"><input type="checkbox" checked={board.redonda} onChange={(e) => setBoard({ ...board, redonda: e.target.checked })} /><span>Redonda (suma {cfg.tablaRedonda} %)</span></label>
          <label className="check"><input type="checkbox" checked={board.mango} onChange={(e) => setBoard({ ...board, mango: e.target.checked })} /><span>Con mango</span></label>
          {board.mango && <Cm de="mango" label="Largo del mango" v={board.mangoLargo} on={(mangoLargo) => setBoard({ ...board, mangoLargo })} />}
          <p className="note-box">{board.ancho} × {board.largo + (board.mango ? board.mangoLargo : 0)} cm = {Math.round(board.ancho * (board.largo + (board.mango ? board.mangoLargo : 0)))} cm² × ${board.madera === 'parota' ? cfg.tablaParota : board.madera === 'cedro' ? cfg.tablaCedro : cfg.tablaPino}{board.redonda ? ` + ${cfg.tablaRedonda} %` : ''} = <strong>{money(boardUnitCents(cfg, board))}</strong> cada una{r.wholesalePct ? <><br />Mayoreo ({form.q} piezas): −{r.wholesalePct} % → <strong>{money(r.perUnitCents)}</strong> cada una</> : null}</p>
          <small className="muted">Mayoreo: desde {cfg.may1Q} piezas −{cfg.may1Pct} %, desde {cfg.may2Q} −{cfg.may2Pct} %, desde {cfg.may3Q} −{cfg.may3Pct} %.</small>
          <small className="muted">Los precios por cm² y el % de las redondas se cambian en «Mis costos».</small>
        </fieldset>
      )}
      {isNido && <NidoFields spec={e.nido} onChange={(nido) => set({ nido })} cfg={cfg} />}
      {isAnuncio && <AnuncioFields spec={e.anuncio} onChange={(x) => c.conPrecios('anuncio', x)} currency={business.currency} showCosts={showCosts} />}
      {isTarima && <TarimaFields spec={e.tarima} onChange={(x) => c.conPrecios('tarima', x)} cfg={cfg} currency={business.currency} showCosts={showCosts} />}
      {isTapiz0 && <TapizFields spec={e.tapiz} onChange={(x) => c.conPrecios('tapiz', x)} cfg={cfg} currency={business.currency} showCosts={showCosts} />}
      {isPicnic && <PicnicFields spec={e.picnic} onChange={(x) => c.conPrecios('picnic', x)} currency={business.currency} showCosts={showCosts} />}
      {isRecep && (() => {
        const b = calcBase(receptionState(recep, cfg, num(f.q), f.suave), cfg)
        const n = (k: keyof ReceptionSpec) => (x: number) => setRecep({ ...recep, [k]: x })
        return (
          <fieldset className="grupo">
            <legend>Barra de recepción</legend>
            <div className="chips wrap" role="group" aria-label="Forma">
              <button type="button" className={`chip ${recep.retorno ? '' : 'on'}`} aria-pressed={!recep.retorno} onClick={() => setRecep({ ...recep, retorno: 0 })}>Recta</button>
              <button type="button" className={`chip ${recep.retorno ? 'on' : ''}`} aria-pressed={!!recep.retorno} onClick={() => setRecep({ ...recep, retorno: recep.retorno || 150 })}>En L</button>
            </div>
            <div className="three">
              <Cm de="largo" label="Largo del frente" v={recep.largo} on={n('largo')} />
              <Cm de="alto" normal={110} label="Alto" v={recep.alto} on={n('alto')} />
              <Cm de="fondo" normal={60} label="Fondo" v={recep.fondo} on={n('fondo')} />
            </div>
            {recep.retorno > 0 && <Cm de="largo" label="Retorno de la L" v={recep.retorno} on={n('retorno')} />}
            <div className="two">
              <label>Cajoneras<select value={recep.cajoneras} onChange={(e) => setRecep({ ...recep, cajoneras: Number(e.target.value) })}><option value={0}>Sin cajonera</option><option value={1}>1 cajonera</option><option value={2}>2 cajoneras</option></select></label>
              {recep.cajoneras > 0 && <label>Cajones por cajonera<select value={recep.cajones} onChange={(e) => setRecep({ ...recep, cajones: Number(e.target.value) })}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>}
            </div>
            <label>Luz LED<select value={recep.led} onChange={(e) => setRecep({ ...recep, led: Number(e.target.value) })}>{LED_LABEL.map((l, i) => <option key={l} value={i}>{l}</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={recep.lambrin} onChange={(e) => setRecep({ ...recep, lambrin: e.target.checked })} /><span>Frente con lambrín (tablillas)</span></label>
            <p className="note-box">Lleva {(b.built.extras ?? []).map((x) => `${x.qty} ${x.qty === 1 && x.unit === 'piezas' ? 'pieza' : x.unit} de ${x.name.toLowerCase()}, `).join('')}{b.built.cajones ? `${b.built.cajones} cajones con correderas, ` : ''}sus hojas de melamina y {Math.round(b.hours * 10) / 10} h de trabajo.</p>
            <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Las piezas las ves abajo, en «Piezas y hojas». Los precios de LED y lambrín están en «Mis costos».</small></details>
            </fieldset>
        )
      })()}
      {isSimple && (
        <fieldset className="grupo">
          <legend>Medidas del closet</legend>
          <div className="three">
            <Cm de="largo" label="Ancho" v={num(simple.ancho)} on={(x) => setSimple({ ...simple, ancho: texto(x) })} />
            <Cm de="alto" label="Alto" v={num(simple.alto)} on={(x) => setSimple({ ...simple, alto: texto(x) })} />
            <Cm de="fondo" normal={50} label="Fondo" v={num(simple.fondo)} on={(x) => setSimple({ ...simple, fondo: texto(x) })} />
          </div>
          <div className="two">
            <Contador label="Tubos para colgar" n={Math.round(num(simple.tubos))} onChange={(x) => setSimple({ ...simple, tubos: String(x) })} />
            <Contador label="Repisas" n={Math.round(num(simple.repisas))} onChange={(x) => setSimple({ ...simple, repisas: String(x) })} />
          </div>
          <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Abierto, sin puertas: laterales, techo, base, zoclo, fondo de 3 mm y tubos con soportes. Las piezas las ves abajo, en «Piezas y hojas».</small></details>
        </fieldset>
      )}
      {isDesk && (
        <fieldset className="grupo">
          <legend>Medidas del escritorio</legend>
          <div className="three">
            <Cm de="largo" label="Largo" v={num(desk.largo)} on={(x) => setDesk({ ...desk, largo: texto(x) })} />
            <Cm de="fondo" normal={55} label="Fondo" v={num(desk.fondo)} on={(x) => setDesk({ ...desk, fondo: texto(x) })} />
            <Cm de="alto" normal={75} label="Alto" v={num(desk.alto)} on={(x) => setDesk({ ...desk, alto: texto(x) })} />
          </div>
          <Contador label="Cajones" n={cajones} onChange={(x) => setDesk({ ...desk, cajones: String(x) })} />
          <label className="check"><input type="checkbox" checked={!!desk.enL} onChange={(e) => setDesk({ ...desk, enL: e.target.checked })} /><span>En L (con retorno)</span></label>
          {desk.enL && (
            <Cm de="largo" label={<>Largo del retorno <small className="muted">(desde la esquina)</small></>} nombre="Largo del retorno" v={num(desk.retorno)} on={(x) => setDesk({ ...desk, retorno: texto(x) })} />
          )}
          {desk.enL && num(desk.retorno) > 0 && num(desk.retorno) < num(desk.fondo) + 30 && <small className="muted" role="status">El retorno debe medir al menos {num(desk.fondo) + 30} cm (el fondo más 30) para que cuente.</small>}
          <small className="muted">Calcula la melamina de cubierta, costados y faldón; cada cajón suma su caja, correderas y jaladera.{desk.enL ? ' En L suma la cubierta del retorno, su costado y su faldón.' : ''}</small>
        </fieldset>
      )}
      {!isMed && cuantos}
      {f.type === DOOR_KEY && (
        <fieldset className="grupo">
          <legend>Medida del vano <small className="muted">(opcional)</small></legend>
          <div className="two">
            <Cm de="largo" label="Ancho" nombre="Ancho del vano" placeholder={String(DOOR_STD.ancho)} v={num(door.ancho)} on={(x) => setDoor({ ...door, ancho: texto(x) })} />
            <Cm de="alto" label="Alto" nombre="Alto del vano" placeholder={String(DOOR_STD.alto)} v={num(door.alto)} on={(x) => setDoor({ ...door, alto: texto(x) })} />
          </div>
          {fijo && fijo.m2 > 0 ? (
            <p className="note-box" role="status">
              <strong>Necesita fijo.</strong>{' '}
              {fijo.lateral && <>Se pasa {fijo.lado} cm de ancho: fijo lateral de {fijo.lateral[0]} × {fijo.lateral[1]} cm. </>}
              {fijo.superior && <>Se pasa {fijo.arriba} cm de alto: fijo de arriba de {fijo.superior[0]} × {fijo.superior[1]} cm. </>}
              {r.fijoCents ? <>El fijo suma <strong>{money(r.fijoCents)}</strong>{num(f.q) > 1 ? ` entre las ${num(f.q)} puertas` : ''}; ya va en el precio.</> : null}
            </p>
          ) : fijo ? <small className="muted" role="status">Cabe en una hoja normal: no lleva fijo.</small> : null}
          <small className="muted">Solo hace falta si el vano pasa de {DOOR_STD.ancho / 100} m de ancho o {(DOOR_STD.alto / 100).toFixed(2)} m de alto: lo que sobra se tapa con un fijo y se cobra aparte.</small>
        </fieldset>
      )}
      {aOjo && <p className="note-box">«Otro a la medida» no tiene medidas: pon cuánto llevas de <strong>material</strong> y cuántas <strong>horas</strong>, y sale el precio.</p>}
      {aOjo && <Extras c={c} />}
    </>
  )
}

/** Material y horas que se escriben a mano: todo el trabajo en «Otro a la medida», o lo que se suma en los demás. */
export function Extras({ c }: { c: Cot }) {
  const { e, set, extra } = c, aOjo = esAOjo(c)
  return (
    <div className="two">
      <label>
        {aOjo ? 'Material $' : 'Material extra $'}
        <LiveNum value={extra.mat} onChange={(n) => set({ f: { ...e.f, ...conExtras(e.propio, { ...extra, mat: Math.max(0, n) }) } })} />
      </label>
      <label>
        {aOjo ? 'Horas' : 'Horas extra'}
        <LiveNum value={extra.hrs} onChange={(n) => set({ f: { ...e.f, ...conExtras(e.propio, { ...extra, hrs: Math.max(0, n) }) } })} />
      </label>
    </div>
  )
}

/** El material en un renglón, con «Cambiar»; adentro, el mismo mueble en cada material. */
export function Material({ c }: { c: Cot }) {
  const { e, set, cfg, types, mats, over, money, form, type, solo, price, setMsg } = c, { f } = e
  const isNido = f.type === NIDO_KEY && !(NIDO_KEY in types)
  const cuentan = useMemo(() => opcionesQueCuentan(cfg, types, form), [cfg, types, form])
  // Un mueble con corte exacto cambia de tablero; los demás, de material.
  const base = !solo && form.base?.opts ? form.base : undefined
  const hay = !!base || (mats.length > 0 && cuentan.mat) || isNido
  const compareOpts = !hay ? [] : base ? (Object.keys(TABLERO_LABEL) as Tablero[]).map((k) => { const st = { ...base, opts: conTablero(base.opts, k) }; return { key: k, name: TABLERO_LABEL[k], on: (base.opts.tablero ?? 'melamina') === k, cents: calcQuote(cfg, types, { ...form, base: st }, mats, over).priceCents, pick: () => c.ponerMueble(st) } }) : (isNido
                    ? (Object.keys(NIDO_MATERIAL) as NidoMaterial[]).map((m) => ({ key: m, name: NIDO_MATERIAL[m], on: (e.nido.material ?? 'melamina') === m, cents: calcQuote(cfg, types, { ...form, nido: { ...e.nido, material: m } }, mats, over).priceCents, pick: () => set({ nido: { ...e.nido, material: m } }) }))
                    : ['', ...mats.map((m) => m.n)].map((n) => ({ key: n, name: n || 'Melamina de siempre', on: (form.mat ?? '') === n, cents: calcQuote(cfg, types, { ...form, mat: n || undefined, ...(/mdf/i.test(n) && { pint: true }) }, mats, over).priceCents, pick: () => set({ mat: n, ...(/mdf/i.test(n) && { f: { ...f, pint: true } }) }) })))

  // Cada opción se manda como el total completo de la cotización con ese material (los demás productos, IVA y «Mi precio» incluidos); primero la que ya está cotizada.
  const onCents = compareOpts.find((o) => o.on)?.cents ?? c.r0.priceCents
  const optionTotals = [...compareOpts].sort((x, y) => Number(y.on) - Number(x.on) || x.cents - y.cents).slice(0, 4).map((o) => { const sub = price + (o.on ? 0 : o.cents - onCents); return { name: o.name, priceCents: e.iva ? Math.round(sub * (1 + IVA_RATE / 100)) : sub, desc: '' } })

  const puesto = compareOpts.find((o) => o.on), min = Math.min(...compareOpts.map((o) => o.cents))
  const pintado = cuentan.pint && <label className="check"><input type="checkbox" checked={f.pint} onChange={(x) => set({ f: { ...f, pint: x.target.checked } })} /><span>Acabado pintado (laca con pistola)</span></label>
  if (!hay && !cuentan.pint && !type.cub) return null
  return (
    <div className="cot-material">
      {hay && (
        <details className="mini-fold">
          <summary>Material: <strong>{puesto?.name ?? 'Melamina de siempre'}</strong>{f.pint && cuentan.pint && <small className="muted"> pintado</small>}</summary>
          <ul className="compare-list">
            {compareOpts.map((o) => <li key={o.key}><button type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} onClick={o.pick}><span>{o.name}</span><strong>{money(o.cents)}</strong><small>{o.cents === min ? 'el más barato' : `+ ${money(o.cents - min)}`}</small></button></li>)}
          </ul>
          {pintado}
          {solo ? null : e.quoteId
            ? <button type="button" className="btn ghost small" onClick={() => void saveOptions(e.quoteId!, optionTotals).then(() => setMsg({ ok: true, text: 'Listo: la cotización ya lleva estas opciones con su precio.' }), (err) => setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar' }))}>Mandar estas opciones en la cotización</button>
            : <small className="muted">Es el mismo mueble en cada material. Al guardar la cotización podrás mandarle estas opciones al cliente.</small>}
        </details>
      )}
      {!hay && pintado}
      {type.cub ? <label className="check"><input type="checkbox" checked={f.cub} onChange={(x) => set({ f: { ...f, cub: x.target.checked } })} /><span>Incluye cubierta</span></label> : null}
    </div>
  )
}

/** Un clóset, por metro y por material: los dos precios y cuál conviene. */
export function PrecioCloset({ c }: { c: Cot }) {
  const { e, set, form, solo, cfg, money } = c, x = useMemo(() => { if (solo || c.miss) return undefined; try { return dosPreciosDe(form, cfg) } catch { return undefined } }, [form, solo, c.miss, cfg]), st = form.base
  if (!x) return null
  if (x.aprox) return <ClosetPrecio x={x} money={money} onParedes={(paredes) => set({ paredes })} onMedidas={() => set({ byMed: true, f: { ...e.f, q: '1' }, med: { ...e.med, largo: String(Math.round(form.q * 1000) / 10), costados: form.paredes ? '2' : '0', dificil: form.paredes === 2 || undefined, cobro: 'material' } })} />
  const opt = (p: Partial<BaseState['opts']>) => st && c.ponerMueble({ ...st, opts: { ...st.opts, ...p } })
  return <ClosetPrecio x={x} money={money} onCobro={(cobro) => (st ? opt({ cobro }) : set({ med: { ...e.med, cobro } }))} onDificil={(si) => (st ? opt({ dificil: si || undefined }) : set({ med: { ...e.med, dificil: si || undefined } }))} />
}
