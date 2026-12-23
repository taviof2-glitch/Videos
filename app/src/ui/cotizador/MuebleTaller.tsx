import { Scissors } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { baseTitle, calcBase, cutCsv, cutText, defaultValues, edgeText, hardwareList, hojasTexto, MDF_SHEET, sketchCutFile, STD_NOTE, tablaNombre, templateOf, type BaseResult, type BPiece } from '../../data/bases'
import { toeOf } from '../../data/front'
import { labelsPdf } from '../../data/labels'
import { usableRests } from '../../data/offcuts'
import { baseStd, priceFromCost } from '../../data/quoter'
import { whatsappLink } from '../../data/reminder'
import Furniture3D from '../Furniture3D'
import OffcutTools from '../OffcutTools'
import Plan2D from '../Plan2D'
import { CON_MODULOS, medidasMal, type HojasTablero } from '../quoterDraft'
import { downloadBlob } from '../share'
import Sheets from '../Sheets'
import ToCutsButton, { volverACotizar } from '../ToCuts'
import type { Cot } from './useCotizador'

/** Plegado que arma lo de adentro hasta que se abre (el 3D y las hojas pesan). */
function Pliegue({ titulo, nota, children }: { titulo: string; nota?: string; children: () => ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  return <details className="mini-fold" onToggle={(e) => { if (e.target === e.currentTarget) setAbierto(e.currentTarget.open) }}><summary>{titulo}{nota && <small className="muted"> {nota}</small>}</summary>{abierto && children()}</details>
}
const plural = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`

/** Las piezas y las hojas de toda la cotización, el plano y el 3D del mueble, y todo lo que se manda a cortar. */
export default function MuebleTaller({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { cfg, business, e, form, solo, lines, acomodo: { shop, rows, veta, planes }, hojas: { board, mdf, tableros }, buscando } = c
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const base = solo ? undefined : form.base
  const r = useMemo(() => { try { return base && calcBase(base, cfg) } catch { return undefined } }, [base, cfg])
  if (!rows.length) return null
  if (medidasMal(c)) return (
    <section className="card cot-taller" id="cot-taller">
      <h2><Scissors className="i-inline" aria-hidden /> Piezas y hojas</h2>
      <p className="note-box" role="status">Corrige las medidas para ver las piezas y las hojas.</p>
    </section>
  )
  const n = rows.reduce((a, p) => a + p.q, 0)
  const uso = board.sheets.length ? Math.min(100, Math.round(board.sheets.reduce((a, s) => a + s.usedPct, 0) / board.sheets.length)) : 0
  // Muebles de distinto tablero: cada uno va en sus hojas.
  const varios = tableros.length > 1, cuantas = hojasTexto(tableros.map((t) => ({ nombre: t.nombre, hojas: t.plan.sheets.length }))), suyo = (p: BPiece) => (varios && !p.mdf ? tablaNombre(p.mat) : '')
  const titulo = `${solo ? lines[0].name : base ? baseTitle(base) : c.shownName}${lines.length > (solo ? 1 : 0) ? ` y ${lines.length - (solo ? 1 : 0)} más` : ''}`
  const conCliente = `${titulo}${e.customer.trim() ? ` · ${e.customer.trim()}` : ''}`
  const esp = base?.opts.esp ?? c.cutSpec?.grosor ?? cfg.esp
  const solita = !!base && !lines.length && !!r
  // El mismo resultado de siempre con las hojas de aquí: los archivos y mensajes llevan justo lo que se ve.
  const todo = { ...(r ?? {}), built: { ...(r?.built ?? {}), pieces: rows }, board, mdf, boardIdx: planes.boardIdx, mdfIdx: planes.mdfIdx } as BaseResult
  const texto = solita ? cutText(base, todo, cfg) : [`*Despiece: ${titulo}*`, '', ...rows.map((p, i) => `${i + 1}. ${p.n} — ${p.l} x ${p.a} mm — ${plural(p.q, 'pza')}${p.mdf ? ' — MDF 3 mm' : ` — canto: ${edgeText(p.e)}`}${suyo(p) && ` — ${suyo(p)}`}${p.ranura ? ' — ranura' : ''}`), '', ...(varios ? tableros.map((t) => `Hojas de ${t.nombre} (${cfg.hojaL}×${cfg.hojaA}): ${t.plan.sheets.length}`) : [`Hojas de ${cfg.hojaL}×${cfg.hojaA}: ${board.sheets.length}`]), ...(mdf.sheets.length ? [`Hojas de fondo 3 mm: ${mdf.sheets.length}`] : [])].join('\n')
  const archivo = base && !lines.length ? base.key : 'cotizacion'
  async function baja(datos: BlobPart, tipo: string, name: string, listo: string) {
    const ok = await downloadBlob(new Blob([datos], { type: tipo }), name)
    setMsg(ok ? { ok: true, text: `Se descargó ${name}${listo}` } : { ok: false, text: 'No se pudo descargar el archivo.' })
  }
  const sct = (que: 'mdf' | HojasTablero) => void baja(que === 'mdf' ? sketchCutFile(todo, cfg, 'mdf', veta) : sketchCutFile({ ...todo, board: que.plan, boardIdx: que.idx }, cfg, 'board', que.veta), 'application/octet-stream', `${archivo}${que === 'mdf' ? '-fondos' : varios ? `-${que.nombre.replace(/\s+/g, '-').toLowerCase()}` : ''}.sct`, ': ábrelo en SketchCut PRO.')
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setMsg({ ok: true, text: 'Despiece copiado.' }) } catch { setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' }) }
  }
  const [W, H, D] = (() => { if (!base) return [0, 0, 0]; const t = templateOf(base.key); return t.dims({ ...defaultValues(t), ...base.values }) })()
  return (
    <section className="card cot-taller" id="cot-taller">
      <h2><Scissors className="i-inline" aria-hidden /> Piezas y hojas</h2>
      <p className="muted">{plural(n, 'pieza')} · {cuantas}{mdf.sheets.length ? ` + ${mdf.sheets.length} de fondo` : ''}{uso ? ` · se aprovecha el ${uso} %` : ''}{shop.source === 'propuesto' ? ` · sale de «${shop.from}», revísalo` : ''}</p>
      {buscando && <small className="muted" role="status">Buscando un acomodo mejor…</small>}
      {r && base && <Pliegue titulo="Lo que lleva" nota="material y herrajes">{() => <Lleva c={c} r={r} showCosts={showCosts} />}</Pliegue>}
      <Pliegue titulo="Tabla de piezas" nota={`${n}, en mm`}>{() => (
        <>
          <div className="scroll">
            <table className="cut-table con-canto">
              <thead><tr><th>Cant.</th><th>Pieza y cantos</th><th>Largo</th><th>Ancho</th></tr></thead>
              <tbody>{rows.map((p, i) => <tr key={i}><td>{p.q}</td><td>{p.n}<small className="muted">{[p.mdf ? 'MDF 3 mm' : suyo(p), p.mdf ? '' : edgeText(p.e), p.ranura && 'R'].filter(Boolean).join(' · ')}</small></td><td>{Math.round(p.l)}</td><td>{Math.round(p.a)}</td></tr>)}</tbody>
            </table>
          </div>
          {rows.some((p) => p.ranura) && <small className="muted">R = ranura para el fondo del cajón (4 mm de ancho, 8 de profundo, a 18 mm del borde).</small>}
          {solita && r.built.notes.filter((x) => !x.startsWith(STD_NOTE)).map((x) => <p key={x} className="muted">{x}</p>)}
        </>
      )}</Pliegue>
      {r && base && W > 0 && H > 0 && <Pliegue titulo={CON_MODULOS.includes(base.key) ? 'Plano y vista 3D' : 'Vista 3D'}>{() => {
        const igual = { width: W, height: H, doors: r.built.puertas, drawers: r.built.cajones, front: r.built.front, title: baseTitle(base), business: business.name }
        return <>{CON_MODULOS.includes(base.key) && <Plan2D {...igual} depth={D || 400} customer={e.customer} />}<Furniture3D {...igual} depth={D || base.opts.esp || 15} toe={toeOf(r.built.pieces)} /><small className="muted">Las medidas de los planos son guía; verifica en obra.</small></>
      }}</Pliegue>}
      <Pliegue titulo="Acomodo en hojas" nota={plural(board.sheets.length + mdf.sheets.length, 'hoja')}>{() => (
        <>
          <small className="muted">{lines.length ? 'Van juntas las piezas de todos los muebles de esta cotización. ' : ''}{varios ? 'Cada tablero lleva sus propias hojas. ' : ''}{tableros.some((t) => t.veta) ? varios ? `Con veta, sin girar: ${tableros.filter((t) => t.veta).map((t) => t.nombre).join(', ')}.` : 'Con veta: ninguna pieza se gira.' : ''}</small>
          {tableros.map((t) => <Sheets key={t.key} layout={t.plan} pieces={rows} l={cfg.hojaL} a={cfg.hojaA} label={varios ? t.nombre.replace(/^./, (x) => x.toUpperCase()) : 'Tablero'} veta={t.veta} />)}
          <Sheets layout={mdf} pieces={rows} l={MDF_SHEET.l} a={MDF_SHEET.a} label="Fondo 3 mm" />
        </>
      )}</Pliegue>
      <Pliegue titulo="Retazos" nota="usar los que tienes y guardar los que sobren">{() => (
        // Los fondos van una sola vez, con el primer tablero.
        <>{(tableros.length ? tableros : [undefined]).map((t, k) => {
          const suEsp = (varios && t?.mat?.esp) || esp, lista = (que: (p: BPiece, i: number) => boolean) => rows.filter(que).map((p) => ({ n: p.n, l: p.l, a: p.a, q: p.q }))
          return (
            <div key={t?.key ?? 'solo'}>
              {varios && <h3>{t!.nombre.replace(/^./, (x) => x.toUpperCase())}</h3>}
              <OffcutTools business={business} kerf={cfg.sierra} esp={suEsp} fixed={t?.veta ?? veta} title={titulo} sheetPrice={cfg.hoja} sheetArea={cfg.hojaL * cfg.hojaA}
                board={lista((_, i) => !!t?.idx.includes(i))}
                fondo={k ? [] : lista((p) => !!p.mdf)}
                rests={[
                  ...(t?.plan.sheets ?? []).flatMap((s, i) => usableRests(s.free).map((x) => ({ ...x, esp: suEsp, kind: 'tablero' as const, sheet: i + 1 }))),
                  ...(k ? [] : mdf.sheets).flatMap((s, i) => usableRests(s.free).map((x) => ({ ...x, esp: 3, kind: 'fondo' as const, sheet: i + 1 }))),
                ]} />
            </div>
          )
        })}</>
      )}</Pliegue>
      <Pliegue titulo="Mandar a cortar" nota="copiar, WhatsApp y archivos">{() => (
        <div className="cot-mandar">
          <button type="button" className="btn ghost" onClick={() => void copiar()}>Copiar despiece</button>
          <a className="btn ghost" href={whatsappLink(texto, '', business.country)} target="_blank" rel="noopener noreferrer">Despiece por WhatsApp</a>
          {tableros.map((t) => <button key={t.key} type="button" className="btn ghost" onClick={() => sct(t)}>Descargar para SketchCut PRO (.sct){varios ? ` · ${t.nombre}` : ''}</button>)}
          {mdf.sheets.length > 0 && <button type="button" className="btn ghost" onClick={() => sct('mdf')}>Fondos de 3 mm para SketchCut (.sct)</button>}
          {/* El BOM hace que Excel lea bien los acentos. */}
          <button type="button" className="btn ghost" onClick={() => void baja('\ufeff' + cutCsv(todo, veta), 'text/csv;charset=utf-8', `despiece-${archivo}.csv`, '.')}>Descargar CSV (para optimizador o maderería)</button>
          <button type="button" className="btn ghost" onClick={() => void baja(labelsPdf(rows, titulo) as Uint8Array<ArrayBuffer>, 'application/pdf', `etiquetas-${archivo}.pdf`, ': imprímelo, recorta y pega cada etiqueta en su pieza.')}>Etiquetas para las piezas (PDF)</button>
          {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        </div>
      )}</Pliegue>
      <Pliegue titulo="Guía rápida de taller">{() => <Guia />}</Pliegue>
      <ToCutsButton pieces={rows} title={conCliente} plan={e.plan} volver={volverACotizar(e.quoteId, c.sucio)} {...(!varios && { veta })} className="btn ghost small" />
    </section>
  )
}

/** Canto, herrajes, tornillos y horas del mueble; con permiso, lo que cuesta cada cosa. */
function Lleva({ c, r, showCosts }: { c: Cot; r: BaseResult; showCosts: boolean }) {
  const { cfg, money, form } = c, st = form.base!, t = templateOf(st.key), pesos = (p: number) => money(Math.round(p * 100))
  const price = priceFromCost(cfg, r.material, r.hours, form.km, st.opts.suave, baseStd(r)), iguales = Math.max(1, st.opts.iguales)
  const listDiff = t.lista ? Math.round(t.lista * 100 * iguales) - price.costCents : undefined
  return (
    <>
      <ul className="fixed-paid">
        <li>{(Math.round(r.m2 * 100) / 100)} m² de tablero en piezas</li>
        <li>Canto delgado: {r.edge.d.toFixed(1)} m · canto grueso: {r.edge.g.toFixed(1)} m <small className="muted">(con 10 % de desperdicio)</small></li>
        {hardwareList(r.built.hw, r.tornillos, st.opts.suave, r, st.opts.pushOpen).map((h) => <li key={h}>{h}</li>)}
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
              A tu precio de {pesos(t.lista! * iguales)} {listDiff >= 0
                ? <>te quedan <strong>{money(listDiff)}</strong> después de material, tu sueldo y el taller.</>
                : listDiff + price.laborCents >= 0
                  ? <>cubres material y taller y te quedan <strong>{money(listDiff + price.laborCents)}</strong> por tu trabajo; para tu sueldo completo faltarían {money(-listDiff)}.</>
                  : <>no alcanza para el material y taller que dice Mis costos ({money(price.materialCents + price.shopCents)}). Si a ti te cuesta menos (la hoja, las correderas…), cámbialo en Mis costos.</>}
            </p>
          )}
        </>
      )}
    </>
  )
}

/** Guía rápida de taller: reglas de diseño en corto. */
function Guia() {
  return (
      <ul className="cot-guia">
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
  )
}
