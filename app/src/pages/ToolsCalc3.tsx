import { useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { arcRadius, baseboards, counterHeight, drumDoor, jointFor, linearCut, panelDoor, solidTop, stairs, STANDARD_SIZES, tableSeats, mortarMix, type MixPart, tvPlacement, WOOD_MOVE, woodMovement } from '../data/shopCalc3'
import type { Business } from '../data/types'
import { useDraft } from '../ui/useDraft'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
function useFields<T extends Record<string, string>>(init: T) {
  const [v, setV] = useState(init)
  const field = (k: keyof T, label: string) => <label key={String(k)}>{label}<input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} inputMode="decimal" /></label>
  return { v, field, n: (k: keyof T) => num(v[k]) }
}
const Big = ({ small, children, after }: { small: string; children: ReactNode; after?: ReactNode }) => <div className="note-box"><small>{small}</small><div className="result-big">{children}</div>{after}</div>
const Bad = ({ children }: { children: ReactNode }) => <p className="note-box bad">{children}</p>
const Pieces = ({ rows }: { rows: { n: string; l: number; a: number; q: number }[] }) => (
  <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida (mm)</th></tr></thead><tbody>{rows.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td></tr>)}</tbody></table>
)

function DrumDoor() {
  const [mide, setMide] = useState<'vano' | 'luz'>('vano')
  const f = useFields({ ancho: '900', alto: '2100', g: '30', muro: '150', ca: '15', ch: '15', cm: '10', b: '45' })
  const r = drumDoor({ mide, ancho: f.n('ancho'), alto: f.n('alto'), grosorMarco: f.n('g'), muro: f.n('muro'), claroAncho: f.n('ca'), claroAlto: f.n('ch'), claroMuro: f.n('cm'), bastidor: f.n('b') })
  return (<>
    <label>Qué mediste<select value={mide} onChange={(e) => setMide(e.target.value as 'vano' | 'luz')}><option value="vano">El hueco del muro (sin marco)</option><option value="luz">Por dentro del marco ya puesto</option></select></label>
    <div className="two">{f.field('ancho', 'Ancho (mm)')}{f.field('alto', 'Alto (mm)')}{f.field('g', 'Grueso de la madera del marco')}{f.field('muro', 'Grueso del muro')}</div>
    <details><summary>Claros <small className="muted">(los tuyos de siempre; se pueden cambiar)</small></summary>
      <div className="two">{f.field('ca', 'Claro total a lo ancho')}{f.field('ch', 'Claro total a lo alto')}{f.field('cm', 'Marco: de más sobre el muro')}{f.field('b', 'Ancho del bastidor de la puerta')}</div>
    </details>
    {r ? (<>
      <Big small="La puerta va de" after={`La luz del marco es de ${r.luz.w} × ${r.luz.h} mm.`}>{r.puerta.w} × {r.puerta.h} mm</Big>
      <h3>Marco</h3>
      <Pieces rows={[{ n: 'Cabecera (va completa)', l: r.cabecera.largo, a: r.cabecera.ancho, q: 1 }, { n: 'Marcos de los lados (se rebajan)', l: r.marcos.largo, a: r.marcos.ancho, q: 2 }]} />
      <h3>Bastidor de la puerta</h3>
      <Pieces rows={r.bastidor} />
      <ul className="notes-list">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </>) : <Bad>Revisa las medidas.</Bad>}
  </>)
}

function PanelDoor() {
  const f = useFields({ ancho: '450', alto: '700', l: '70', r: '10' })
  const r = panelDoor({ ancho: f.n('ancho'), alto: f.n('alto'), larguero: f.n('l'), ranura: f.n('r') })
  return (<>
    <div className="two">{f.field('ancho', 'Ancho de la puerta (mm)')}{f.field('alto', 'Alto de la puerta (mm)')}{f.field('l', 'Ancho de largueros')}{f.field('r', 'Fondo de la ranura')}</div>
    {r ? <Pieces rows={r} /> : <Bad>Los largueros son más anchos que la puerta.</Bad>}
    <small className="muted">El tablero va suelto en la ranura (sin pegamento) para que la madera se mueva.</small>
  </>)
}

function Linear({ sierra, businessId }: { sierra: number; businessId: string }) {
  const [rows, setRows, clear] = useDraft(businessId, 'barras', [{ largo: '2400', cant: '2' }, { largo: '900', cant: '4' }])
  const f = useFields({ barra: '2440' })
  const r = linearCut(rows.map((x) => ({ largo: num(x.largo), cant: num(x.cant) })), f.n('barra'), sierra)
  return (<>
    <div className="two">{f.field('barra', 'Largo de cada barra o tablón (mm)')}</div>
    {rows.map((x, i) => (
      <div key={i} className="fav-row">
        <input aria-label="Largo" value={x.largo} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, largo: e.target.value } : y)))} inputMode="decimal" placeholder="Largo (mm)" />
        <input aria-label="Cantidad" value={x.cant} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, cant: e.target.value } : y)))} inputMode="numeric" style={{ width: 70 }} />
        <button type="button" className="btn ghost small" aria-label="Quitar" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={16} aria-hidden /></button>
      </div>
    ))}
    <button type="button" className="btn ghost small" onClick={() => setRows([...rows, { largo: '', cant: '1' }])}><Plus size={16} aria-hidden /> Agregar medida</button>
    <button type="button" className="btn ghost small" onClick={clear}>Limpiar la lista</button>
    <Big small="Necesitas" after={`Se aprovecha el ${r.usedPct} %.`}>{r.bars.length} {r.bars.length === 1 ? 'barra' : 'barras'}</Big>
    <ul className="notes-list">{r.bars.map((b, i) => <li key={i}>Barra {i + 1}: {b.cuts.join(' + ')} mm · sobran {b.left} mm</li>)}</ul>
    {r.tooLong.length > 0 && <Bad>No caben en una barra: {r.tooLong.join(', ')} mm.</Bad>}
  </>)
}

function SolidTop({ business }: { business: Business }) {
  const f = useFields({ largo: '180', ancho: '90', g: '2', t: '8', p: '35' })
  const r = solidTop({ largoCm: f.n('largo'), anchoCm: f.n('ancho'), gruesoIn: f.n('g'), tablaIn: f.n('t'), precioPt: f.n('p') })
  return (<>
    <div className="two">{f.field('largo', 'Largo de la cubierta (cm)')}{f.field('ancho', 'Ancho de la cubierta (cm)')}{f.field('g', 'Grueso de la tabla (pulgadas)')}{f.field('t', 'Ancho de la tabla (pulgadas)')}{f.field('p', 'Precio por pie tablar ($)')}</div>
    {r ? <Big small={`Compra ${r.tablas} tablas de ${r.largoTablaFt} pies`} after={`Son ${r.pt} pies tablares. Cada tabla rinde ${r.anchoUtilCm} cm de ancho ya canteada.`}>{formatMoney(Math.round(r.cost * 100), business.currency)}</Big> : <Bad>Revisa las medidas.</Bad>}
    <small className="muted">Deja 10 cm de más a lo largo para despuntar. Alterna la veta de las tablas (una hacia arriba, otra hacia abajo) para que no se arquee.</small>
  </>)
}

function Movement() {
  const f = useFields({ ancho: '900', cambio: '4' })
  const [madera, setMadera] = useState('parota')
  const mm = woodMovement({ ancho: f.n('ancho'), madera, cambio: f.n('cambio') })
  return (<>
    <label>Madera<select value={madera} onChange={(e) => setMadera(e.target.value)}>{Object.entries(WOOD_MOVE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
    <div className="two">{f.field('ancho', 'Ancho de la cubierta (mm)')}{f.field('cambio', 'Cambio de humedad (%)')}</div>
    <Big small="A lo ancho se puede mover" after="Fíjala con botones o tornillos en ojal para que pueda moverse; nunca pegada ni atornillada firme a todo lo ancho.">{mm} mm</Big>
    <small className="muted">Entre secas y lluvias la madera cambia unos 3 a 5 % de humedad. A lo largo casi no se mueve. Es aproximado.</small>
  </>)
}

function Joint() {
  const f = useFields({ a: '15', b: '15', l: '560' })
  const [tipo, setTipo] = useState<'canto' | 'cara'>('canto')
  const r = jointFor({ atraviesa: f.n('a'), recibe: f.n('b'), tipo, largoUnion: f.n('l') })
  return (<>
    <label>Cómo se unen<select value={tipo} onChange={(e) => setTipo(e.target.value as 'canto' | 'cara')}><option value="canto">Cara contra canto (como lateral con base)</option><option value="cara">Cara contra cara (una encima de otra)</option></select></label>
    <div className="two">{f.field('a', 'Grosor que atraviesa (mm)')}{f.field('b', 'Grosor que recibe (mm)')}{f.field('l', 'Largo de la unión (mm)')}</div>
    <Big small="Tornillo" after={`${r.tornillos} tornillos, a ${r.marks.join(', ')} mm desde una orilla.`}>{r.calibre.split(' ')[0]} × {r.tornillo} mm</Big>
    <ul className="notes-list">{r.notes.map((n) => <li key={n}>{n}</li>)}<li>Con tarugos: {r.tarugos} de {r.tarugo} mm en las mismas marcas, con barreno de {r.tarugo} mm.</li></ul>
  </>)
}

function Stairs() {
  const f = useFields({ h: '2700', fondo: '3600' })
  const r = stairs({ altura: f.n('h'), fondo: f.n('fondo') })
  return (<>
    <div className="two">{f.field('h', 'Altura a subir, de piso a piso (mm)')}{f.field('fondo', 'Largo disponible (mm; 0 si sobra)')}</div>
    {r ? (<>
      <p className={`note-box ${r.ok ? '' : 'bad'}`}><span className="result-big">{r.escalones} escalones</span><br />Peralte de {r.peralte} mm y huella de {r.huella} mm. La escalera avanza {r.largo} mm.</p>
      <ul className="notes-list">{r.notes.map((n) => <li key={n}>{n}</li>)}<li>Lo cómodo: peralte de 17 a 18 cm y huella de 27 a 30 cm.</li></ul>
    </>) : <Bad>Pon la altura a subir.</Bad>}
  </>)
}

function Baseboards() {
  const [muros, setMuros] = useState('3.2, 4, 3.2, 4')
  const [puertas, setPuertas] = useState('0.9')
  const f = useFields({ barra: '2.44' })
  const list = (s: string) => s.split(/[,;\s]+/).map(num).filter((n) => n > 0)
  const r = baseboards({ muros: list(muros), puertas: list(puertas), barra: f.n('barra') })
  return (<>
    <label>Largo de cada muro (m, separados por coma)<input value={muros} onChange={(e) => setMuros(e.target.value)} /></label>
    <label>Ancho de las puertas a descontar (m)<input value={puertas} onChange={(e) => setPuertas(e.target.value)} /></label>
    <div className="two">{f.field('barra', 'Largo de cada pieza (m)')}</div>
    <Big small="Compra" after={`Son ${r.metros} m justos; ya va 10 % de más para cortes. ${r.esquinas} esquinas a inglete (45°).`}>{r.piezas} piezas</Big>
  </>)
}

function Tables() {
  const f = useFields({ largo: '180', ancho: '90', w: '900', h: '120' })
  const [redonda, setRedonda] = useState(false)
  const t = tableSeats({ largo: f.n('largo'), ancho: f.n('ancho'), redonda })
  return (<>
    <label className="check"><input type="checkbox" checked={redonda} onChange={(e) => setRedonda(e.target.checked)} /><span>Es redonda</span></label>
    <div className="two">{f.field('largo', redonda ? 'Diámetro (cm)' : 'Largo (cm)')}{!redonda && f.field('ancho', 'Ancho (cm)')}</div>
    <Big small="Caben cómodas" after={`Perímetro para canto o moldura: ${t.canto} m.`}>{t.personas} personas</Big>
    <h3>Radio de un arco</h3>
    <div className="two">{f.field('w', 'Ancho del arco (mm)')}{f.field('h', 'Altura del arco (mm)')}</div>
    <Big small="Radio para trazarlo con compás o cuerda">{arcRadius(f.n('w'), f.n('h'))} mm</Big>
  </>)
}

function Standards() {
  const f = useFields({ est: '160', tv: '55', ojos: '105' })
  const tv = tvPlacement({ pulgadas: f.n('tv'), ojosCm: f.n('ojos') })
  return (<>
    <div className="two">{f.field('est', 'Estatura de quien cocina (cm)')}</div>
    <Big small="Cubierta de cocina a">{counterHeight(f.n('est'))} cm</Big>
    <div className="two">{f.field('tv', 'Tele (pulgadas)')}{f.field('ojos', 'Altura de los ojos sentado (cm)')}</div>
    <Big small="Centro de la tele a" after={`La orilla de abajo queda a ${tv.abajo} cm del piso. La pantalla mide ${tv.anchoPantalla} × ${tv.altoPantalla} cm. Se ve bien sentado entre ${(tv.distMin / 100).toFixed(1)} y ${(tv.distMax / 100).toFixed(1)} m.`}>{tv.centro} cm</Big>
    <ul className="moves">{STANDARD_SIZES.map(([a, b]) => <li key={a}><span><strong>{a}</strong><br /><small className="muted">{b}</small></span></li>)}</ul>
  </>)
}

function Mortar() {
  const f = useFields({ arena: '5', cemento: '3', agua: '2', cantidad: '20', porBulto: '' })
  const [de, setDe] = useState<MixPart>('arena')
  const r = mortarMix({ arena: f.n('arena'), cemento: f.n('cemento'), agua: f.n('agua'), de, cantidad: f.n('cantidad'), porBulto: f.n('porBulto') })
  const UNIT: Record<MixPart, string> = { arena: 'paladas de arena', cemento: 'cucharadas de cemento', agua: 'litros de agua', bultos: 'bultos de cemento' }
  return (<>
    <h3>Tu receta</h3>
    <div className="two">{f.field('arena', 'Arena (paladas)')}{f.field('cemento', 'Cemento (cucharadas)')}{f.field('agua', 'Agua (litros)')}{f.field('porBulto', 'Cucharadas por bulto (opcional)')}</div>
    <h3>Lo que vas a gastar</h3>
    <div className="chips wrap" role="group" aria-label="De qué sabes cuánto vas a gastar">{(['arena', 'cemento', 'agua', 'bultos'] as MixPart[]).map((k) => <button key={k} type="button" className={`chip ${de === k ? 'on' : ''}`} aria-pressed={de === k} onClick={() => setDe(k)}>{k === 'arena' ? 'Arena' : k === 'cemento' ? 'Cemento' : k === 'agua' ? 'Agua' : 'Bultos'}</button>)}</div>
    {f.field('cantidad', `Cantidad (${UNIT[de]})`)}
    {r ? (<>
      <Big small="Ocupas" after={`Es ${r.mezclas} veces la receta.`}>{de === 'cemento' || de === 'bultos' ? `${r.arena} paladas de arena` : `${r.cemento} cucharadas de cemento`}</Big>
      <ul className="moves">
        <li><span>Arena</span><strong>{r.arena} paladas</strong></li>
        <li><span>Cemento</span><strong>{r.cemento} cucharadas{r.bultos !== undefined ? ` (${r.bultos} bultos, compra ${Math.ceil(r.bultos)})` : ''}</strong></li>
        <li><span>Agua</span><strong>{r.agua} litros</strong></li>
      </ul>
    </>) : <Bad>{de === 'bultos' ? 'Para calcular por bultos, pon cuántas cucharadas de cemento salen de un bulto.' : 'Revisa la receta y la cantidad.'}</Bad>}
    <small className="muted">Es regla de tres con tu receta. Para saber los bultos, cuenta una vez cuántas cucharadas te salen de un bulto y ponlo arriba. El agua puede variar un poco si la arena viene mojada.</small>
  </>)
}

export const CALCS3: [string, string][] = [
  ['mezcla', 'Mezcla de cemento (arena, cemento y agua)'],
  ['tambor', 'Puerta de tambor y su marco'], ['marco', 'Puerta de marco y tablero'], ['barras', 'Cortes en barras y tablones'], ['cubierta', 'Cubierta de madera maciza'],
  ['movimiento', 'Movimiento de la madera'], ['union', 'Tornillo y unión correctos'], ['escalera', 'Escaleras'], ['zoclo', 'Zoclos y molduras de un cuarto'],
  ['mesa', 'Mesas y arcos'], ['estandar', 'Medidas estándar'],
]

export function Calc3({ k, business }: { k: string; business: Business }) {
  const { cfg } = quoterSettings(business)
  return (<>
    {k === 'mezcla' && <Mortar />}
    {k === 'tambor' && <DrumDoor />}
    {k === 'marco' && <PanelDoor />}
    {k === 'barras' && <Linear sierra={cfg.sierra} businessId={business.id} />}
    {k === 'cubierta' && <SolidTop business={business} />}
    {k === 'movimiento' && <Movement />}
    {k === 'union' && <Joint />}
    {k === 'escalera' && <Stairs />}
    {k === 'zoclo' && <Baseboards />}
    {k === 'mesa' && <Tables />}
    {k === 'estandar' && <Standards />}
  </>)
}
