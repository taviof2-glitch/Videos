import { Scissors } from 'lucide-react'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { baseTitle, calcBase, cutCsv, cutText, edgeText, hardwareList, medidas, sketchCutFile, STD_NOTE, tablaNombre, templateOf, type BaseResult, type BPiece } from '../../data/bases'
import { sellarSpec } from '../../data/carpentry'
import { labelsPdf } from '../../data/labels'
import { usableRests } from '../../data/offcuts'
import { baseStd, priceFromCost, regresarCobrado, saveQuoteCut } from '../../data/quoter'
import { whatsappLink } from '../../data/reminder'
import { stableKey } from '../../data/stableKey'
import { vanitySketch } from '../../data/vanity-sketch'
import CutListPanel from '../CutListPanel'
import CutTeach from '../CutTeach'
import OffcutTools from '../OffcutTools'
import { medidasMal, type HojasTablero } from '../quoterDraft'
import { avisoPuertas } from '../../data/workshop'
import Plan2D from '../Plan2D'
import { downloadBlob } from '../share'
import Sketch from '../Sketch'
import ToCutsButton, { volverACotizar } from '../ToCuts'
import { SinHoja } from './MuebleCampos'
import type { Cot } from './useCotizador'
import VerMueble from './VerMueble'
import { CrearEn3D, dudasDeCot } from './BotonEn3D'

/** Plegado que arma lo de adentro hasta que se abre (el 3D y las hojas pesan). */
function Pliegue({ titulo, nota, children }: { titulo: string; nota?: string; children: () => ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  return <details className="mini-fold" onToggle={(e) => { if (e.target === e.currentTarget) setAbierto(e.currentTarget.open) }}><summary>{titulo}{nota && <small className="muted"> {nota}</small>}</summary>{abierto && children()}</details>
}
const guardada = (c: Cot) => (c.e.quoteId ? c.allQuotes?.find((x) => x.id === c.e.quoteId) : undefined)
const plural = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`

/** Las piezas y las hojas de toda la cotización, el plano y el 3D del mueble, y todo lo que se manda a cortar. */
export default function MuebleTaller({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { cfg, business, e, form, solo, lines, acomodo: { shop, rows, veta, planes }, hojas: { board, mdf, tableros } } = c
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const base = solo ? undefined : form.base
  const r = useMemo(() => { try { return base && calcBase(base, cfg) } catch { return undefined } }, [base, cfg])
  // La puerta de un cuarto se cotiza, pero su despiece no sale solo.
  const puerta = avisoPuertas({ ...(!solo && form), lines }), dudas = dudasDeCot(c), falta = [puerta, dudas.length > 0 && `Falta confirmar en el 3D. ${dudas.join(' ')}`].filter(Boolean).join(' ')
  const titulo = `${solo ? lines[0].name : base && !form.partido?.nombre ? baseTitle(base) : c.shownName}${lines.length > (solo ? 1 : 0) ? ` y ${lines.length - (solo ? 1 : 0)} más` : ''}`
  const ensena = !solo && <Pliegue titulo="Enséñale tu corte" nota="para que tus piezas salgan como tú las haces">{() => <CutTeach businessId={business.id} learnKey={c.myKey} calc={shop.pieces} veta={veta} title={`${titulo}${e.customer.trim() ? ` · ${e.customer.trim()}` : ''}`} />}</Pliegue>
  // Un trabajo del que la app no saca piezas: aquí se le enseñan.
  if (!rows.length) return ensena && !c.pristine && !form.serv && !form.board ? <section className="card cot-taller" id="cot-taller"><h2><Scissors className="i-inline" aria-hidden /> Piezas y hojas</h2>{puerta ? <p className="note-box warn" role="note">{puerta}</p> : <small className="muted">De este trabajo no salen piezas solas.</small>}<CrearEn3D c={c} /><div className="cot-plegados">{ensena}</div></section> : null
  if (medidasMal(c)) return (
    <section className="card cot-taller" id="cot-taller">
      <h2><Scissors className="i-inline" aria-hidden /> Piezas y hojas</h2>
      <p className="note-box" role="status">{c.pidePatas ? 'Contesta si el alto ya incluye las patas' : 'Corrige las medidas'} para ver las piezas y las hojas.</p>
    </section>
  )
  const notas = r && lines.length === 0 ? r.built.notes.filter((x) => !x.startsWith(STD_NOTE)) : []
  // Muebles de distinto tablero: cada uno va en sus hojas.
  const varios = tableros.length > 1, suyo = (p: BPiece) => (varios && !p.mdf ? tablaNombre(p.mat) : '')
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
  // «Puse yo…»: un solo aviso al mandar a cortar. Tocar una medida lleva a su campo; cambiarla ya es aprobarla.
  const irA = (k: string) => { const el = document.getElementById(`cot-${k}`); el?.closest('details')?.setAttribute('open', ''); el?.focus() }
  return (
    <section className="card cot-taller" id="cot-taller">
      <VerMueble c={c} titulo={titulo} />
      <CrearEn3D c={c} />
      {shop.source === 'propuesto' && <small className="muted">Salen de «{shop.from}»: revísalas.</small>}
      {puerta && <p className="note-box warn" role="note">{puerta}</p>}
      {c.sinHoja.length > 0 && !(form.tablas && !solo) && <SinHoja piezas={c.sinHoja} />}
      <div className="cot-plegados">
      <Pliegue titulo="Mandar a cortar">{() => (
        <div className="cot-mandar">
          {c.puestas.length > 0 && (
            <div className="note-box warn" role="note">
              <span>Puse yo: {c.puestas.map((x, i) => <Fragment key={x.k}>{i > 0 && ', '}<button type="button" className="link" onClick={() => irA(x.k)}>{x.texto}</button></Fragment>)}. Toca la que quieras cambiar.</span>
              <button type="button" className="btn ghost small" onClick={() => c.visto('*')}>Están bien</button>
            </div>
          )}
          {dudas.length > 0 && <p className="note-box warn" role="note">Antes de cortar, confirma en el 3D lo que la foto no dejó ver: {dudas.join(' ')}</p>}
          <ToCutsButton pieces={rows} title={conCliente} {...(falta && { falta })} plan={e.plan} volver={volverACotizar(e.quoteId, c.sucio)} {...(!varios && { veta })} className="btn ghost small" />
          <button type="button" className="btn ghost small" onClick={() => void copiar()}>Copiar despiece</button>
          <a className="btn ghost small" href={whatsappLink(texto, '', business.country)} target="_blank" rel="noopener noreferrer">Despiece por WhatsApp</a>
          <button type="button" className="btn ghost small" onClick={() => void baja(labelsPdf(rows, titulo) as Uint8Array<ArrayBuffer>, 'application/pdf', `etiquetas-${archivo}.pdf`, ': imprímelo, recorta y pega cada etiqueta en su pieza.')}>Etiquetas para las piezas (PDF)</button>
          {/* El BOM hace que Excel lea bien los acentos. */}
          <button type="button" className="btn ghost small" onClick={() => void baja('\ufeff' + cutCsv(todo, veta), 'text/csv;charset=utf-8', `despiece-${archivo}.csv`, '.')}>Descargar para Excel o la maderería (CSV)</button>
          {tableros.map((t) => <button key={t.key} type="button" className="btn ghost small" onClick={() => sct(t)}>Descargar para SketchCut PRO (.sct){varios ? ` · ${t.nombre}` : ''}</button>)}
          {mdf.sheets.length > 0 && <button type="button" className="btn ghost small" onClick={() => sct('mdf')}>Fondos de 3 mm para SketchCut (.sct)</button>}
          {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        </div>
      )}</Pliegue>
      <Pliegue titulo={notas.length ? 'Notas' : 'Taller'}>{() => <div className="cot-mas">
      {notas.length > 0 && <ul className="cot-notas" aria-label="Notas para armarlo">{notas.map((x) => <li key={x}>{x}</li>)}</ul>}
      {r && base && <Pliegue titulo="Lo que lleva" nota="material y herrajes">{() => <Lleva c={c} r={r} showCosts={showCosts} />}</Pliegue>}
      <Pliegue titulo="Retazos" nota="usar los que tienes y ver lo que sobra">{() => (
        // Los fondos y lo que va a sobrar van una sola vez, con el primer tablero.
        <>{(tableros.length ? tableros : [undefined]).map((t, k) => {
          const suEsp = (varios && t?.mat?.esp) || esp, lista = (que: (p: BPiece, i: number) => boolean) => rows.filter(que).map((p) => ({ n: p.n, l: p.l, a: p.a, q: p.q, ...(p.fiel && { fiel: p.fiel }) }))
          return (
            <div key={t?.key ?? 'solo'}>
              {varios && <h3>{t!.nombre.replace(/^./, (x) => x.toUpperCase())}</h3>}
              <OffcutTools business={business} kerf={cfg.sierra} esp={suEsp} fixed={t?.veta ?? veta} quote={guardada(c)} title={titulo} sheetPrice={cfg.hoja} sheetArea={cfg.hojaL * cfg.hojaA}
                board={lista((_, i) => !!t?.idx.includes(i))}
                fondo={k ? [] : lista((p) => !!p.mdf)}
                rests={k ? undefined : [
                  ...tableros.flatMap((x) => x.plan.sheets.flatMap((s, i) => usableRests(s.free, x.veta ?? veta).map((y) => ({ ...y, esp: (varios && x.mat?.esp) || esp, kind: 'tablero' as const, sheet: i + 1 })))),
                  ...mdf.sheets.flatMap((s, i) => usableRests(s.free).map((x) => ({ ...x, esp: 3, kind: 'fondo' as const, sheet: i + 1 }))),
                ]} />
            </div>
          )
        })}</>
      )}</Pliegue>
      {!solo && !base && c.cutSpec && <Pliegue titulo="Ajustar el despiece" nota="grosor, veta y otros muebles del proyecto">{() => <Despiece c={c} />}</Pliegue>}
      {ensena}
      </div>}</Pliegue>
      {!solo && (base || c.cutSpec) && <Pliegue titulo="Plano">{() => <Plano c={c} r={r} />}</Pliegue>}
      </div>
    </section>
  )
}

/** El plano de frente con sus medidas, para mandarlo y que lo aprueben antes de cortar. Un mueble de baño lleva además su boceto con el espejo. */
function Plano({ c, r }: { c: Cot; r?: BaseResult }) {
  const st = c.form.base, t = st && templateOf(st.key), { W, cuerpo: H, patas, total, D } = st ? medidas(st) : { W: 0, cuerpo: 0, patas: 0, total: 0, D: 0 }, bano = st && vanitySketch(st)
  if (!st || !r) return <Sketch spec={c.cutSpec} />
  return (
    <>
      {W > 0 && H > 0 && <Plan2D width={W} height={H} patas={patas} depth={D || 400} doors={r.built.puertas} drawers={r.built.cajones} front={r.built.front} title={`${t!.name} ${[W, total, D].filter(Boolean).map((x) => Math.round(x) / 10).join(' × ')} cm`} business={c.business.name} customer={c.e.customer} />}
      {bano && <Sketch drawing={{ title: baseTitle(st), sketch: bano }} />}
    </>
  )
}

/** El despiece de un mueble por medidas: grosor, veta y los demás muebles de su proyecto. Se guarda con la cotización. */
function Despiece({ c }: { c: Cot }) {
  const { e, set, form, cutSpec, business } = c, { cutPrefs, customer, quoteId } = e
  return (
    <>
      {quoteId && <p className="muted">Este despiece se guarda con la cotización de {customer || 'este cliente'}. Si cambias algo aquí, toca «Guardar despiece en la cotización».</p>}
      <CutListPanel
        business={business}
        initial={cutSpec ? { ...cutSpec, ...(cutPrefs && { grosor: cutPrefs.grosor }) } : undefined}
        initialMore={cutPrefs?.more}
        initialGirar={cutPrefs?.girar}
        quote={guardada(c)}
        onSpecs={(specs, girar) => { const next = { grosor: specs[0].grosor, girar, more: regresarCobrado(specs.slice(1), cutPrefs?.more, form) }; if (stableKey(next) !== stableKey(cutPrefs ?? { grosor: 15, girar: true, more: [] })) set({ cutPrefs: next }) }}
        onSave={quoteId ? async (specs0, girar) => { const specs = [specs0[0], ...regresarCobrado(specs0.slice(1), cutPrefs?.more, form)]; await saveQuoteCut(quoteId, e.tv ? specs.map((s) => sellarSpec(s, e.tv!)) : specs, girar); set({ cutPrefs: { grosor: specs[0].grosor, girar, more: specs.slice(1) } }) } : undefined}
      />
    </>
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
export function Guia() {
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
