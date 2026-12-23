import { useMemo } from 'react'
import { calcBase } from '../../data/bases'
import { NIDO_MATERIAL, type NidoMaterial } from '../../data/nido'
import { saveOptions } from '../../data/quoteOptions'
import {
  ANUNCIO_KEY, BOARD_KEY, BOARD_WOOD_LABEL, boardUnitCents, calcQuote, DOOR_KEY, DOOR_STD, LED_LABEL, linesWithKm, NIDO_KEY, opcionesQueCuentan, PICNIC_KEY, RECEPTION_KEY, receptionState, SIMPLE_KEY, simpleSummary, TABLAS_KEY, tablasCalc, TAPIZ_KEY, TARIMA_KEY, unitName,
  type BoardWood, type ReceptionSpec, type TablasSpec,
} from '../../data/quoter'
import { simpleClosetSketch } from '../../data/sketch'
import AnuncioFields from '../AnuncioFields'
import LiveNum from '../LiveNum'
import MedFields from '../MedFields'
import NidoFields from '../NidoFields'
import PicnicFields from '../PicnicPanel'
import { conExtras, IVA_RATE, num } from '../quoterDraft'
import Sketch from '../Sketch'
import TapizFields from '../TapizFields'
import TarimaFields from '../TarimaFields'
import ZoneChips from '../ZoneChips'
import type { Cot } from './useCotizador'

/** Bordes con canto de una tabla suelta. */
const TABLA_EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GG--', '2 largos grueso'], ['GGGG', '4 lados grueso']]

/** Los campos de cada tipo de trabajo (medidas, material, acabado, distancia y extras). */
export default function TrabajoCampos({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, set, cfg, types, mats, over, business, money, form, type, r, solo, extra, medKind, builtin, isMed, isDesk, cutSpec, fijo, price, setMsg } = c
  const { f, simple, desk, door, byMed, med, board, tablas, recep, withSketch, sinFondo, lines } = e
  const own = (k: string) => f.type === k && !(k in types)
  const isBoard = own(BOARD_KEY), isTablas = own(TABLAS_KEY), isNido = own(NIDO_KEY), isAnuncio = own(ANUNCIO_KEY), isTarima = own(TARIMA_KEY), isTapiz0 = own(TAPIZ_KEY), isPicnic = own(PICNIC_KEY), isRecep = own(RECEPTION_KEY), isSimple = own(SIMPLE_KEY)
  const setF = (x: typeof f) => set({ f: x }), setSimple = (x: typeof simple) => set({ simple: x }), setDesk = (x: typeof desk) => set({ desk: x }), setDoor = (x: typeof door) => set({ door: x })
  const setBoard = (x: typeof board) => set({ board: x }), setTablas = (x: typeof tablas) => set({ tablas: x }), setRecep = (x: typeof recep) => set({ recep: x })
  const setWithSketch = (x: boolean) => set({ withSketch: x }), setSinFondo = (x: boolean) => set({ sinFondo: x }), setMat = (x: string) => set({ mat: x })
  const cajones = Math.round(num(desk.cajones))
  // Las opciones que no mueven nada en este mueble no se enseñan.
  const cuentan = useMemo(() => opcionesQueCuentan(cfg, types, form), [cfg, types, form])
  /** Trabajo a ojo: solo lleva el material y las horas que se escriben. */
  const aOjo = f.type === 'otro' && !form.base && !form.serv && !form.parts
  /** Se cuenta entero (piezas o juegos), no por metro. */
  const counted = ['pieza', 'juego'].includes(unitName(type.u))
  const compareOpts = (isNido
                    ? (Object.keys(NIDO_MATERIAL) as NidoMaterial[]).map((m) => ({ key: m, name: NIDO_MATERIAL[m], on: (e.nido.material ?? 'melamina') === m, cents: calcQuote(cfg, types, { ...form, nido: { ...e.nido, material: m } }, mats, over).priceCents, pick: () => set({ nido: { ...e.nido, material: m } }) }))
                    : ['', ...mats.map((m) => m.n)].map((n) => ({ key: n, name: n || 'Melamina de siempre', on: (form.mat ?? '') === n, cents: calcQuote(cfg, types, { ...form, mat: n || undefined, ...(/mdf/i.test(n) && { pint: true }) }, mats, over).priceCents, pick: () => set({ mat: n, ...(/mdf/i.test(n) && { f: { ...f, pint: true } }) }) })))

  // Cada opción se manda como el total completo de la cotización con ese material (los demás productos, IVA y «Mi precio» incluidos); primero la que ya está cotizada.
  const onCents = compareOpts.find((o) => o.on)?.cents ?? c.r0.priceCents
  const optionTotals = [...compareOpts].sort((x, y) => Number(y.on) - Number(x.on) || x.cents - y.cents).slice(0, 4).map((o) => { const sub = price + (o.on ? 0 : o.cents - onCents); return { name: o.name, priceCents: e.iva ? Math.round(sub * (1 + IVA_RATE / 100)) : sub, desc: '' } })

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
          <MedFields kind={medKind} form={med} onChange={(med) => set({ med })} legend="Medidas del mueble" />
          <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">El material sale del despiece de estas medidas: melamina, fondo, bisagras o riel, correderas, jaladeras y tubos. Las piezas las ves abajo, en «Piezas y hojas».</small></details>
        </>
      )}
      {isTablas && (() => {
        const tb = tablasCalc(tablas, cfg, mats.find((m) => m.n === form.mat)?.hoja ?? cfg.hoja)
        const pon = (i: number, patch: Partial<TablasSpec['tablas'][number]>) => setTablas({ tablas: tablas.tablas.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
        return (
          <fieldset className="desk-box tablas">
            <legend>Tablas de melamina <small className="muted">(cm)</small></legend>
            {tablas.tablas.map((t, i) => (
              <div key={i} className="tabla-row">
                <label className="tabla-name">Nombre<input value={t.n} onChange={(e) => pon(i, { n: e.target.value })} placeholder="Repisa" /></label>
                <label>Largo<input value={t.largo || ''} onChange={(e) => pon(i, { largo: num(e.target.value) })} inputMode="decimal" /></label>
                <label>Ancho<input value={t.ancho || ''} onChange={(e) => pon(i, { ancho: num(e.target.value) })} inputMode="decimal" /></label>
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
            <p className="note-box">{tb.piezas} {tb.piezas === 1 ? 'tabla' : 'tablas'} · {Math.round(tb.m2 * 100) / 100} m² de tablero{tb.cantoM ? ` · ${Math.round(tb.cantoM * 10) / 10} m de canto` : ''}. {cfg.m2Precio > 0 ? `Precio por m² (${money(cfg.m2Precio * 100)} el m², mínimo ${money(cfg.m2Min * 100)}), con corte y canto incluidos.` : 'Se cobra a costo + ganancia (no tienes precio por m² en Mis costos).'}</p>
            <small className="muted">El despiece de la obra sale de esta lista, para cortarlo en Modo taller.</small>
          </fieldset>
        )
      })()}
      {isBoard && (
        <fieldset className="desk-box">
          <legend>Tabla de picar <small className="muted">(cm)</small></legend>
          <div className="chips wrap" role="group" aria-label="Madera">
            {(Object.keys(BOARD_WOOD_LABEL) as BoardWood[]).map((w) => <button key={w} type="button" className={`chip ${board.madera === w ? 'on' : ''}`} aria-pressed={board.madera === w} onClick={() => setBoard({ ...board, madera: w })}>{BOARD_WOOD_LABEL[w]} <small>${w === 'parota' ? cfg.tablaParota : w === 'cedro' ? cfg.tablaCedro : cfg.tablaPino}/cm²</small></button>)}
          </div>
          <div className="two">
            <label>Ancho<input value={board.ancho || ''} onChange={(e) => setBoard({ ...board, ancho: num(e.target.value) })} inputMode="decimal" /></label>
            <label>Largo<input value={board.largo || ''} onChange={(e) => setBoard({ ...board, largo: num(e.target.value) })} inputMode="decimal" /></label>
          </div>
          <label className="check"><input type="checkbox" checked={board.redonda} onChange={(e) => setBoard({ ...board, redonda: e.target.checked })} /><span>Redonda (suma {cfg.tablaRedonda} %)</span></label>
          <label className="check"><input type="checkbox" checked={board.mango} onChange={(e) => setBoard({ ...board, mango: e.target.checked })} /><span>Con mango</span></label>
          {board.mango && <label>Largo del mango<input value={board.mangoLargo || ''} onChange={(e) => setBoard({ ...board, mangoLargo: num(e.target.value) })} inputMode="decimal" /></label>}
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
        const n = (k: keyof ReceptionSpec) => (e: React.ChangeEvent<HTMLInputElement>) => setRecep({ ...recep, [k]: num(e.target.value) })
        return (
          <fieldset className="desk-box">
            <legend>Barra de recepción <small className="muted">(cm)</small></legend>
            <div className="chips wrap" role="group" aria-label="Forma">
              <button type="button" className={`chip ${recep.retorno ? '' : 'on'}`} aria-pressed={!recep.retorno} onClick={() => setRecep({ ...recep, retorno: 0 })}>Recta</button>
              <button type="button" className={`chip ${recep.retorno ? 'on' : ''}`} aria-pressed={!!recep.retorno} onClick={() => setRecep({ ...recep, retorno: recep.retorno || 150 })}>En L</button>
            </div>
            <div className="three">
              <label>Largo del frente<input value={recep.largo || ''} onChange={n('largo')} inputMode="decimal" /></label>
              <label>Alto<input value={recep.alto || ''} onChange={n('alto')} inputMode="decimal" /></label>
              <label>Fondo<input value={recep.fondo || ''} onChange={n('fondo')} inputMode="decimal" /></label>
            </div>
            {recep.retorno > 0 && <label>Retorno de la L<input value={recep.retorno || ''} onChange={n('retorno')} inputMode="decimal" /></label>}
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
        <fieldset className="desk-box">
          <legend>Medidas del closet <small className="muted">(cm)</small></legend>
          <div className="three">
            <label>Ancho<input value={simple.ancho} onChange={(e) => setSimple({ ...simple, ancho: e.target.value })} inputMode="decimal" /></label>
            <label>Alto<input value={simple.alto} onChange={(e) => setSimple({ ...simple, alto: e.target.value })} inputMode="decimal" /></label>
            <label>Fondo<input value={simple.fondo} onChange={(e) => setSimple({ ...simple, fondo: e.target.value })} inputMode="decimal" /></label>
          </div>
          <div className="two">
            <label>Tubos para colgar<input value={simple.tubos} onChange={(e) => setSimple({ ...simple, tubos: e.target.value })} inputMode="numeric" /></label>
            <label>Repisas<input value={simple.repisas} onChange={(e) => setSimple({ ...simple, repisas: e.target.value })} inputMode="numeric" /></label>
          </div>
          <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Abierto, sin puertas: laterales, techo, base, zoclo, fondo de 3 mm y tubos con soportes. Las piezas las ves abajo, en «Piezas y hojas».</small></details>
        </fieldset>
      )}
      {isSimple && form.simple && form.simple.ancho > 0 && form.simple.alto > 0 && (
        <>
          <Sketch drawing={{ title: `Clóset sencillo abierto ${simpleSummary(form.simple)}`, sketch: simpleClosetSketch(form.simple) }} />
          <label className="check"><input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
        </>
      )}
      {isDesk && (
        <fieldset className="desk-box">
          <legend>Medidas del escritorio <small className="muted">(cm)</small></legend>
          <div className="three">
            <label>Largo<input value={desk.largo} onChange={(e) => setDesk({ ...desk, largo: e.target.value })} inputMode="decimal" /></label>
            <label>Fondo<input value={desk.fondo} onChange={(e) => setDesk({ ...desk, fondo: e.target.value })} inputMode="decimal" /></label>
            <label>Alto<input value={desk.alto} onChange={(e) => setDesk({ ...desk, alto: e.target.value })} inputMode="decimal" /></label>
          </div>
          <label>
            ¿Cuántos cajones?
            <div className="stepper">
              <button type="button" className="btn ghost" aria-label="Quitar un cajón" onClick={() => setDesk({ ...desk, cajones: String(Math.max(0, cajones - 1)) })}>−</button>
              <input value={desk.cajones} onChange={(e) => setDesk({ ...desk, cajones: e.target.value })} inputMode="numeric" aria-label="Cajones" />
              <button type="button" className="btn ghost" aria-label="Agregar un cajón" onClick={() => setDesk({ ...desk, cajones: String(cajones + 1) })}>+</button>
            </div>
          </label>
          <label className="check"><input type="checkbox" checked={!!desk.enL} onChange={(e) => setDesk({ ...desk, enL: e.target.checked })} /><span>En L (con retorno)</span></label>
          {desk.enL && (
            <label>Largo del retorno <small className="muted">(desde la esquina)</small>
              <input value={desk.retorno ?? ''} onChange={(e) => setDesk({ ...desk, retorno: e.target.value })} inputMode="decimal" aria-label="Largo del retorno" />
            </label>
          )}
          {desk.enL && num(desk.retorno) > 0 && num(desk.retorno) < num(desk.fondo) + 30 && <small className="muted" role="status">El retorno debe medir al menos {num(desk.fondo) + 30} cm (el fondo más 30) para que cuente.</small>}
          <small className="muted">Calcula la melamina de cubierta, costados y faldón; cada cajón suma su caja, correderas y jaladera.{desk.enL ? ' En L suma la cubierta del retorno, su costado y su faldón.' : ''}</small>
        </fieldset>
      )}
      {cutSpec && (
        <>
          <details className="mini-fold"><summary>Ver boceto del mueble</summary><Sketch spec={cutSpec} /></details>
          <label className="check"><input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
        </>
      )}
      <div className="two">
        {!form.base && <label>
          Cantidad <small className="muted">({type.u})</small>
          <input value={f.q} onChange={(e) => setF({ ...f, q: counted ? e.target.value.replace(/[.,].*$/, '') : e.target.value })} inputMode={counted ? 'numeric' : 'decimal'} />
        </label>}
        {!isBoard && <label>
          Distancia a la obra <small className="muted">(km, ida)</small>
          <input value={f.km} onChange={(e) => c.ponerKm(e.target.value)} onBlur={() => { if (solo && !(num(f.km) > 0) && lines.some((l) => l.form.km > 0)) set({ lines: linesWithKm(cfg, types, lines, 0, mats, over) }) }} inputMode="decimal" />
        </label>}
      </div>
      {!isBoard && <ZoneChips business={business} km={f.km} onPick={(km) => c.ponerKm(String(km))} />}
            {cuentan.suave && <label className="check"><input type="checkbox" checked={f.suave} onChange={(e) => setF({ ...f, suave: e.target.checked })} /><span>Herrajes de cierre suave</span></label>}
      {cuentan.fondo && <label className="check"><input type="checkbox" checked={!sinFondo} onChange={(e) => setSinFondo(!e.target.checked)} /><span>Lleva fondo trasero</span></label>}
      {mats.length > 0 && cuentan.mat && (
        <label>
          <span>Material <small className="muted">(precio de la hoja)</small></span>
          <select value={form.mat ?? ''} onChange={(e) => { setMat(e.target.value); if (/mdf/i.test(e.target.value) && !f.pint && cuentan.pint) setF({ ...f, pint: true }) }}>
            <option value="">Melamina de siempre · {money(cfg.hoja * 100)}</option>
            {mats.map((m) => <option key={m.n} value={m.n}>{m.n} · {money(m.hoja * 100)}</option>)}
          </select>
        </label>
      )}
      {((mats.length > 0 && cuentan.mat) || isNido) && (
        <details className="mini-fold">
          <summary>Comparar materiales</summary>
          <ul className="compare-list">
            {compareOpts.map((o, _i, all) => {
              const min = Math.min(...all.map((x) => x.cents))
              return <li key={o.key}><button type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} onClick={o.pick}><span>{o.name}</span><strong>{money(o.cents)}</strong><small>{o.cents === min ? 'el más barato' : `+ ${money(o.cents - min)}`}</small></button></li>
            })}
          </ul>
          <small className="muted">El mismo mueble en cada material. Toca uno para dejarlo puesto.</small>{' '}
          {solo ? null : e.quoteId
            ? <button type="button" className="btn ghost small" onClick={() => void saveOptions(e.quoteId!, optionTotals).then(() => setMsg({ ok: true, text: 'Listo: la cotización ya lleva estas opciones con su precio.' }), (err) => setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar' }))}>Mandar estas opciones en la cotización</button>
            : <small className="muted">Guarda la cotización y aquí mismo podrás mandarle estas opciones al cliente.</small>}
        </details>
      )}
      {f.type === DOOR_KEY && (
        <fieldset className="desk-box">
          <legend>Medida del vano en cm <small className="muted">(opcional)</small></legend>
          <div className="two">
            <label>Ancho<input value={door.ancho} onChange={(e) => setDoor({ ...door, ancho: e.target.value })} inputMode="decimal" placeholder={String(DOOR_STD.ancho)} aria-label="Ancho del vano" /></label>
            <label>Alto<input value={door.alto} onChange={(e) => setDoor({ ...door, alto: e.target.value })} inputMode="decimal" placeholder={String(DOOR_STD.alto)} aria-label="Alto del vano" /></label>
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
      {cuentan.pint && <label className="check"><input type="checkbox" checked={f.pint} onChange={(e) => setF({ ...f, pint: e.target.checked })} /><span>Acabado pintado (laca con pistola)</span></label>}
      {type.cub ? <label className="check"><input type="checkbox" checked={f.cub} onChange={(e) => setF({ ...f, cub: e.target.checked })} /><span>Incluye cubierta</span></label> : null}
      {aOjo && <p className="note-box">«Otro a la medida» no tiene medidas: pon abajo cuánto llevas de <strong>material</strong> y cuántas <strong>horas</strong>, y sale el precio.</p>}
      {!isBoard && <details className="mini-fold" open={aOjo || extra.mat > 0 || extra.hrs > 0 || undefined}><summary>{aOjo ? 'Material y horas del trabajo' : 'Material u horas extra'}</summary><div className="two">
        <label>
          {aOjo ? 'Material $' : 'Material extra $'}
          <LiveNum value={extra.mat} onChange={(n) => setF({ ...f, ...conExtras(e.propio, { ...extra, mat: Math.max(0, n) }) })} />
        </label>
        <label>
          {aOjo ? 'Horas' : 'Horas extra'}
          <LiveNum value={extra.hrs} onChange={(n) => setF({ ...f, ...conExtras(e.propio, { ...extra, hrs: Math.max(0, n) }) })} />
        </label>
      </div></details>}
    </>
  )
}
