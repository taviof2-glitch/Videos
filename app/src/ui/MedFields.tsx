import { FIJO, notaFijo } from '../data/altos'
import { AvisoFijo } from './ClosetPrecio'
import { cutList, closetLayout, comoCasa, puertasCasa, DEFAULT_SPECS, drawerModules, hasMaletero, altoMaletero, modules, outerSides, isKitchen, modulesSummary, PUERTA_LABEL, REPARTO_LABEL, towers, type CutSpec, type FurnitureKind, type PuertaTipo, type Reparto } from '../data/cutlist'
import { useId, useRef, useState, type ReactNode } from 'react'
import { campoAlSalir, campoCon, campoEscrito, cmTexto, type CampoMedida } from '../data/medida'
import { readNumber } from '../data/number'

/** Lo que se captura de un mueble por medidas (como texto, tal cual se escribe). */
export type MedForm = Record<'largo' | 'alto' | 'fondo' | 'puertas' | 'cajones' | 'entrepanos' | 'divisiones' | 'torres' | 'modCajones' | 'tubos', string> & { reparto: Reparto; /** Cocina: cuántos módulos en total (vacío = solos). */ nMod?: string; /** Bajos: ya hay banco de material. */ banco?: true; puertaTipo: PuertaTipo; maletero: boolean; /** Clóset: el maletero con sus propias puertas, si da más trabajo y cómo se cobra. */ aparte?: true; /** Clóset de más de 2.44: sin fijo arriba. */ sinFijo?: true; dificil?: true; cobro?: 'metro' | 'material'; costados: string; /** Cocina: ancho a mano de cada módulo (cm); vacío = se reparte solo. */ fijos?: (number | null)[] }

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
const int = (s: string) => Math.round(num(s))

export const medForm = (s: CutSpec): MedForm => ({
  largo: String(s.largo), alto: String(s.alto), fondo: String(s.fondo), puertas: String(s.puertas), cajones: String(isKitchen(s.kind) && !(s.cajones > 0) ? 3 : s.cajones), entrepanos: String(s.entrepanos),
  divisiones: String(s.divisiones), torres: String(towers(s)), modCajones: isKitchen(s.kind) ? (s.cajones > 0 ? String(s.modCajones ?? 1) : '0') : '1', tubos: String(s.tubos ?? 0), reparto: s.reparto ?? 'auto', nMod: s.nMod ? String(s.nMod) : '', ...(s.fijos?.length && { fijos: s.fijos }), ...(s.banco && { banco: true }), puertaTipo: s.puertaTipo ?? 'abatible', maletero: hasMaletero(s), costados: String(outerSides(s)), ...(s.aparte && { aparte: true }), ...(s.sinFijo && { sinFijo: true }), ...(s.dificil && { dificil: true }), ...(s.cobro && { cobro: s.cobro }),
})
export const defaultMedForm = (kind: FurnitureKind) => medForm(DEFAULT_SPECS[kind])

/** Las medidas escritas, como las usa el despiece y el cotizador. */
export function medSpec(kind: FurnitureKind, f: MedForm, grosor = 15): CutSpec {
  const closet = kind === 'closet'
  const desk = kind === 'escritorio'
  return {
    // Las torres de closet son siempre de 60 de fondo.
    kind, largo: num(f.largo), alto: num(f.alto), fondo: closet ? 60 : num(f.fondo), grosor,
    // En cocina los cajones existen solo si hay módulos con cajones.
    puertas: desk ? 0 : int(f.puertas), cajones: isKitchen(kind) && int(f.modCajones) === 0 ? 0 : int(f.cajones), entrepanos: desk ? 0 : int(f.entrepanos),
    // En el closet se cuentan torres: una división menos.
    divisiones: desk ? 0 : closet ? Math.max(0, int(f.torres) - 1) : int(f.divisiones),
    ...(isKitchen(kind) && { reparto: f.reparto, modCajones: int(f.modCajones), ...(f.fijos?.some((x) => (x ?? 0) > 0) && { fijos: f.fijos }), ...(int(f.nMod ?? '') > 0 && { nMod: int(f.nMod ?? '') }) }),
    ...(kind === 'bajo' && f.banco && { banco: true }),
    ...(closet && { puertaTipo: f.puertaTipo, tubos: int(f.tubos), maletero: f.maletero, costados: Math.min(2, int(f.costados)), ...(f.maletero && f.aparte && { aparte: true }), ...(f.sinFijo && num(f.alto) > 244 && { sinFijo: true }), ...(f.dificil && { dificil: true }), ...(f.cobro && { cobro: f.cobro }) }),
  }
}

/**
 * Una medida en centímetros, con la unidad adentro. También entiende metros («2.40») y milímetros («600»), y lo dice.
 * `rango`: lo normal de ese campo, en mm; `normal`: su medida de siempre. `aviso`: lo que va pegado al campo (no cabe en la hoja,
 * es muy chico…). Cuando lo escrito pudo ser otra medida, se ofrece con un toque y se queda hasta que se escriba otra.
 * `onChange` dice también si se escribió un número (0 y vacío no son lo mismo). `alSalir`: solo se avisa al terminar de escribir.
 */
export function CampoCm({ label, mm, onChange, rango = [1, 6000], normal, aviso, error, wide, nombre, placeholder, id, alSalir, alVacio, lista, crudo, onTexto }: { label?: ReactNode; mm: number; onChange: (mm: number, hay: boolean) => void; rango?: [number, number]; normal?: number; aviso?: string; error?: boolean; wide?: boolean; nombre?: string; placeholder?: string; id?: string; alSalir?: boolean; /** Con `alSalir`: salió con el campo vacío o en cero, y se quedó la medida de antes. */ alVacio?: () => void; lista?: string; /** Lo guardado que no se entendió como medida, y dónde avisar de eso al escribir ('' si ya es una medida). */ crudo?: string; onTexto?: (t: string) => void }) {
  const [campo, setCampo] = useState<CampoMedida>(() => (crudo && !(mm > 0) ? { texto: crudo, mm: 0 } : campoCon(mm))), [seen, setSeen] = useState(mm)
  const hint = useId(), titulo = useId(), focused = useRef(false)
  if (Math.abs(mm - seen) > 0.05) {
    setSeen(mm)
    // Lo que se está escribiendo no se cambia: vacío o a medias todavía no es una medida.
    if (Math.abs(mm - campo.mm) > 0.05 && !(focused.current && campo.suyo && !(campo.mm > 0))) setCampo(campoCon(mm))
  }
  const pon = (c: CampoMedida, hay: boolean) => { setCampo(c); setSeen(c.mm); onChange(c.mm, hay) }
  const nota = aviso ?? campo.aviso, { otra } = campo
  return (
    <label className={wide ? 'wide' : undefined}>
      {label !== undefined && <span id={titulo}>{label}</span>}
      <span className="con-unidad">
        <input id={id} value={campo.texto} inputMode="decimal" autoComplete="off" aria-label={nombre} aria-labelledby={nombre || label === undefined ? undefined : titulo} placeholder={placeholder} list={lista} aria-invalid={error || undefined} aria-describedby={nota ? hint : undefined}
          onChange={(e) => {
            const c = campoEscrito(e.target.value, rango, normal)
            if (alSalir) setCampo(c)
            else { pon(c, c.mm > 0 || readNumber(c.texto) === 0); onTexto?.(c.mm > 0 ? '' : c.texto.trim()) }
          }}
          onFocus={(e) => { focused.current = true; e.target.select() }}
          onKeyDown={(e) => { if (alSalir && e.key === 'Enter') e.currentTarget.blur() }}
          onBlur={() => {
            focused.current = false
            if (!alSalir) setCampo(campoAlSalir(campo))
            else if (campo.suyo) { if (campo.mm > 0 && Math.abs(campo.mm - mm) > 0.5) pon(campoAlSalir(campo), true); else { setCampo(campoCon(mm)); if (!(campo.mm > 0)) alVacio?.() } }
          }} />
        <small aria-hidden>cm</small>
      </span>
      {nota && <small id={hint} className={aviso ? `hint ${error ? 'error' : 'field-warn'}` : 'muted mm-eq'} role={aviso ? (error ? 'alert' : 'note') : undefined}>{nota}</small>}
      {/* Sin soltar el campo al apretar: si se sale antes, la medida se aplica, el botón se mueve y el toque se pierde. */}
      {otra && <button type="button" className="chip otra-medida" onMouseDown={(e) => e.preventDefault()} onClick={() => pon(campoCon(otra), true)}>¿Son {cmTexto(otra)} cm?</button>}
    </label>
  )
}
/** Lo de siempre para una medida fuera de lo normal en los trabajos que no traen plantilla. */
export const pasaDe = (mm: number, [min, max]: [number, number]): string | undefined => (mm > max ? `Más de lo normal (${cmTexto(max)} cm). Revisa.` : mm > 0 && mm < min ? `Menos de lo normal (${cmTexto(min)} cm). Revisa.` : undefined)

/** Una medida que se guarda en centímetros, con lo normal (cm) y su aviso si se pasa. `siempre`: la medida con la que nace. */
export const Medida = ({ label, v, on, de: [min, max], siempre, nombre }: { label: ReactNode; v: number; on: (cm: number) => void; de: [number, number]; siempre?: number; nombre?: string }) => (
  <CampoCm label={label} nombre={nombre} rango={[min * 10, max * 10]} normal={siempre && siempre * 10} aviso={v > 0 ? pasaDe(v * 10, [min * 10, max * 10]) : 'Falta esta medida.'} error={!(v > 0)} mm={v * 10} onChange={(mm) => on(mm / 10)} />
)

/** Un conteo con − y +. También se puede escribir. */
export function Contador({ label, n, onChange, min = 0, max = 40, wide, id: suyo }: { id?: string; label: string; n: number; onChange: (n: number) => void; min?: number; max?: number; wide?: boolean }) {
  const [text, setText] = useState(String(n)), [seen, setSeen] = useState(n), auto = useId(), id = suyo ?? auto
  if (n !== seen) { setSeen(n); setText(String(n)) }
  const pon = (x: number) => { const y = Math.max(min, Math.min(max, Math.round(x))); setSeen(y); setText(String(y)); onChange(y) }
  const corto = label.replace(/\s*\(.*\)$/, '').replace(/[¿?]/g, '').toLowerCase()
  return (
    <div className={`contador${wide ? ' wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <span className="cuenta">
        <button type="button" aria-label={`Menos: ${corto}`} disabled={n <= min} onClick={() => pon(n - 1)}>−</button>
        <input id={id} value={text} inputMode="numeric" autoComplete="off" onFocus={(e) => e.target.select()}
          onChange={(e) => { setText(e.target.value); const x = readNumber(e.target.value); if (x !== null) { const y = Math.max(min, Math.min(max, Math.round(x))); setSeen(y); onChange(y) } }} onBlur={() => setText(String(n))} />
        <button type="button" aria-label={`Más: ${corto}`} disabled={n >= max} onClick={() => pon(n + 1)}>+</button>
      </span>
    </div>
  )
}

/** «Ya hay banco de material»: el mismo renglón en la cocina completa, el bajo suelto y los bajos por medidas. */
export const ConBanco = ({ si, onChange }: { si: boolean; onChange: (si: boolean) => void }) => (
  <>
    <label className="check"><input type="checkbox" checked={si} onChange={(e) => onChange(e.target.checked)} /><span>Ya hay banco de material: solo marco y puertas</span></label>
    {si && <small className="muted">Los de puertas van sin caja, con su marco de 7 cm. Las cajoneras van completas.</small>}
  </>
)

/** Lo normal de cada medida de los trabajos rápidos (mm): con esto «600», «60» y «0.60» son el mismo fondo. */
export const NORMAL: Record<'largo' | 'alto' | 'fondo' | 'tablaLargo' | 'tablaAncho' | 'picar' | 'mango' | 'corrido', [number, number]> = { largo: [300, 6000], alto: [300, 3000], fondo: [200, 800], tablaLargo: [150, 3200], tablaAncho: [50, 1300], picar: [80, 1200], mango: [50, 400], corrido: [300, 15000] }
/** Lo normal de cada medida (mm). */
const RANGO: Record<'largo' | 'alto' | 'fondo', [number, number]> = { largo: [300, 6500], alto: [400, 3000], fondo: [150, 1200] }

/** Los campos de medidas de un mueble, con lo propio de cada tipo: módulos en cocina, torres, puertas y tubos en closet. `avisos`: lo que va pegado al alto o al ancho. */
export default function MedFields({ kind, form, onChange, avisos, cuantos, tv = 4, onHoy }: { /** Pasa lo guardado de antes a las reglas de hoy (para que lleve fijo). */ onHoy?: () => void; /** Con qué reglas se arma: lo guardado de antes sigue con las suyas. */ tv?: number; /** Cuántos iguales: va en la misma rejilla de los conteos. */ cuantos?: ReactNode; kind: FurnitureKind; form: MedForm; onChange: (f: MedForm) => void; avisos?: Partial<Record<'largo' | 'alto' | 'fondo', ReactNode>> }) {
  const spec = medSpec(kind, form)
  const kitchen = isKitchen(kind)
  const closet = kind === 'closet'
  const desk = kind === 'escritorio'
  const mods = modulesSummary(spec)
  const alta = closet && spec.alto > 244 && spec.puertas > 0, fijoCon = (x: Partial<CutSpec>) => cutList({ ...spec, tv: 5, ...x }).find((p) => p.name === FIJO)
  const fijo = alta && tv >= 4 ? fijoCon({ tv: tv >= 5 ? 5 : 4 }) : undefined, sinCabe = alta && !fijoCon({ aparte: undefined, sinFijo: true })
  const arriba = form.maletero && form.aparte && tv >= 4 ? 'aparte' : fijo ? 'fijo' : 'sin'
  const ponArriba = (v: string) => { onChange({ ...form, aparte: v === 'aparte' || undefined, ...(v === 'aparte' && { maletero: true }), sinFijo: v === 'sin' || undefined }); if (tv < 5) onHoy?.() }
  const widths = kitchen ? modules(spec) : []
  const widthSum = Math.round(widths.reduce((x, y) => x + y, 0) * 10) / 10
  const setFijo = (i: number, v: number | null) => {
    const next = [...(form.fijos ?? [])]
    while (next.length <= i) next.push(null)
    next[i] = v
    while (next.length && !((next[next.length - 1] ?? 0) > 0)) next.pop()
    onChange({ ...form, fijos: next })
  }
  const nMods = mods ? Number(mods.split(' ')[0]) : 1
  const conCajones = drawerModules(spec)
  const lay = closetLayout({ ...spec, tv: tv as CutSpec['tv'] })
  /** Un clóset con puertas que cambia de largo cambia cuántas lleva, para que ninguna pase de 60 cm y la cajonera siga de 50. */
  const conPuertas = (f: MedForm): MedForm => {
    if (!closet || tv < 4 || f.largo === form.largo || !(num(f.puertas) > 0)) return f
    const s = { ...medSpec(kind, f), tv: 5 as const }, k = comoCasa(s) ? undefined : puertasCasa(s)
    return k ? { ...f, puertas: String(k) } : f
  }
  const mide = (k: 'largo' | 'alto' | 'fondo', label: string) => <CampoCm label={label} mm={num(form[k]) * 10} rango={RANGO[k]} normal={DEFAULT_SPECS[kind][k] * 10} aviso={pasaDe(num(form[k]) * 10, RANGO[k])} onChange={(mm) => onChange(conPuertas({ ...form, [k]: mm ? String(mm / 10) : '' }))} />
  const field = (k: keyof Omit<MedForm, 'reparto' | 'puertaTipo' | 'maletero' | 'aparte' | 'sinFijo' | 'dificil' | 'cobro' | 'costados' | 'fijos' | 'nMod' | 'banco' | 'largo' | 'alto' | 'fondo'>, label: string) => <Contador label={label} n={int(form[k])} max={30} onChange={(n) => onChange({ ...form, [k]: String(n) })} />
  return (
    <>
      <div className="three cm-tres">
        {mide('largo', 'Largo')}
        {mide('alto', 'Alto')}
        {closet ? <div className="dato-fijo"><span>Fondo</span><span>Siempre 60 cm</span></div> : mide('fondo', 'Fondo')}
      </div>
      {avisos?.largo}{avisos?.alto}{avisos?.fondo}
      {alta && (tv >= 4 || onHoy) && (
        <label>Arriba de las puertas<select value={arriba} onChange={(e) => ponArriba(e.target.value)}>
          <option value="fijo">Con fijo (moldura)</option>
          <option value="aparte">Maletero aparte, con puertas</option>
          {(sinCabe || arriba === 'sin') && <option value="sin">Sin fijo, puertas completas</option>}
        </select></label>
      )}
      {fijo && <AvisoFijo nota={notaFijo(fijo.ancho * 10)} />}
      {alta && !fijo && arriba === 'sin' && !sinCabe && <p className="notice warn" role="status">Así las puertas no caben en la hoja de 244 cm: ponle fijo o maletero aparte.{tv < 5 && ' Se arma con las reglas de hoy; revisa el precio antes de guardar.'}</p>}

      {kind === 'bajo' && spec.puertas > 0 && conCajones < widths.length && <ConBanco si={!!form.banco} onChange={(si) => onChange({ ...form, banco: si || undefined })} />}
      {kitchen && (
        <details className="mini-fold">
          <summary>Módulos <small className="muted">{mods || 'va en uno solo'}</small></summary>
          <div className="grupo">
          <div className="two">
            <label className="wide">
              ¿Cuántos módulos en total?
              <input value={form.nMod ?? ''} placeholder="Solos" inputMode="numeric" onChange={(e) => onChange({ ...form, nMod: e.target.value })} />
            </label>
            {!int(form.nMod ?? '') && (
              <label className="wide">
                Reparto
                <select value={form.reparto} onChange={(e) => onChange({ ...form, reparto: e.target.value as Reparto })}>
                  {(Object.keys(REPARTO_LABEL) as Reparto[]).map((r) => <option key={r} value={r}>{REPARTO_LABEL[r]}</option>)}
                </select>
              </label>
            )}
          </div>
          <p className="note-box" aria-live="polite">
            {mods ? `Se arma en ${mods}.` : 'Va en un solo módulo.'}
            {int(form.nMod ?? '') > 0 && widths.length > int(form.nMod ?? '') ? ` Pediste ${int(form.nMod ?? '')}, pero se ocupan ${widths.length} para que ninguno pase de 1 m.` : ''}
            {Math.abs(widthSum - spec.largo) > 0.05 ? ` Ojo: los módulos suman ${widthSum} cm y el largo es ${spec.largo} cm.` : ''}
          </p>
          <fieldset className="grupo">
            <legend>Módulos con cajones <small className="muted">({conCajones} de {nMods})</small></legend>
            <div className="two">
              {field('modCajones', '¿Cuántos llevan cajones?')}
              {field('cajones', 'Cajones por módulo')}
            </div>
          </fieldset>
          {nMods > 1 || form.fijos?.some((x) => (x ?? 0) > 0) ? (
            <details className="mini-fold">
              <summary>Medida de cada módulo <small className="muted">{widths.join(' · ')} cm</small></summary>
              <div className="mod-widths">
                {widths.map((w, i) => {
                  const fijo = (form.fijos?.[i] ?? 0) > 0
                  const tipo = i < conCajones ? 'Cajones' : 'Puertas'
                  return (
                    <div key={i} className="mod-w">
                      <small className="muted">{i + 1}. {tipo}</small>
                      <span className="mod-w-row">
                        <CampoCm nombre={`Ancho del módulo ${i + 1}, ${tipo.toLowerCase()} (cm)`} mm={w * 10} rango={[150, 1200]} normal={600} aviso={fijo ? pasaDe(w * 10, [150, 1200]) : undefined} alSalir onChange={(mm) => setFijo(i, mm / 10)} />
                        {fijo ? <button type="button" className="chip on" aria-label={`Quitar la medida fija del módulo ${i + 1}`} onClick={() => setFijo(i, null)}>fija</button> : <small className="muted">auto</small>}
                      </span>
                    </div>
                  )
                })}
              </div>
              <small className="muted">Los de cajones van primero. Escribe la medida del que quieras: se queda fija y los demás se acomodan en partes iguales (nunca más de 1 m). Toca «fija» para soltarla.</small>
            </details>
          ) : null}
          <fieldset className="grupo">
            <legend>Módulos con puertas <small className="muted">({nMods - conCajones} de {nMods})</small></legend>
            <div className="two">
              {field('puertas', 'Puertas por módulo')}
              {!form.banco && field('entrepanos', 'Entrepaños por módulo')}
            </div>
            {nMods - conCajones === 0 && <small className="muted">Todos los módulos son de cajones: no hay módulos con puertas.</small>}
          </fieldset>
          </div>
        </details>
      )}

      {kitchen && cuantos}
      {closet && (
        <>
          <div className="two">
            {field('torres', 'Torres')}
            {field('cajones', 'Cajones por torre')}
            {field('entrepanos', 'Entrepaños por torre')}
            {cuantos}
          </div>
          <details className="mini-fold">
            <summary>Puertas y tubos <small className="muted">{[spec.puertas > 0 ? `${spec.puertas} puerta${spec.puertas === 1 ? '' : 's'}` : 'sin puertas', `${spec.tubos} tubo${spec.tubos === 1 ? '' : 's'}`, spec.puertas > 0 && PUERTA_LABEL[form.puertaTipo].split(' (')[0].toLowerCase(), form.costados === '0' ? 'entre muros' : `${form.costados} costado${form.costados === '1' ? '' : 's'}`, form.maletero ? 'con maletero' : 'sin maletero'].filter(Boolean).join(' · ')}</small></summary>
            <div className="grupo">
              <div className="two">
                {field('tubos', 'Tubos para colgar')}
                {field('puertas', 'Puertas')}
              </div>
            <label>
              Tipo de puertas
              <select value={form.puertaTipo} onChange={(e) => onChange({ ...form, puertaTipo: e.target.value as PuertaTipo })}>
                {(Object.keys(PUERTA_LABEL) as PuertaTipo[]).map((t) => <option key={t} value={t}>{PUERTA_LABEL[t]}</option>)}
              </select>
            </label>
          <label>
            Costados exteriores
            <select value={form.costados} onChange={(e) => onChange({ ...form, costados: e.target.value })}>
              <option value="0">Ninguno (empotrado entre muros)</option>
              <option value="1">1 costado</option>
              <option value="2">2 costados</option>
            </select>
          </label>
          <label>
            Maletero
            <select value={form.maletero ? (form.aparte && tv >= 4 ? 'aparte' : 'si') : 'no'} onChange={(e) => onChange({ ...form, maletero: e.target.value !== 'no', aparte: e.target.value === 'aparte' || undefined })}>
              <option value="no">Sin maletero</option>
              <option value="si">De {altoMaletero({ tv })} cm, atrás de las mismas puertas</option>
              {tv >= 4 && <option value="aparte">De {altoMaletero({ tv })} cm aparte, con sus propias puertas</option>}
            </select>
          </label>
          <p className="note-box" id="closet-nota" aria-live="polite">
            {lay.n === 1 ? '1 torre' : `${lay.n} torres`} de {lay.ancho} cm de ancho × 60 de fondo
            {lay.libre > 0 ? `; quedan ${lay.libre} cm libres para colgar${lay.espacios > 1 ? ` (${lay.espacios} espacios de ${lay.espacio} cm)` : ''}.` : '; no queda espacio libre.'}
            {lay.n < towers(spec) ? ` En ${spec.largo} cm solo caben ${lay.n}.` : ''}
          </p>
          <p className="muted">
            Los cajones y entrepaños son por torre{spec.tubos ? '; cada tubo va al ancho de un espacio libre' : ''}.
            {spec.puertas > 0 ? (form.puertaTipo === 'corrediza' ? ' Las puertas corredizas cubren todo el largo, van en riel (mínimo 2) y se enciman 3 cm.' : ' Las puertas cubren todo el largo.') : ''}
          </p>
            </div>
          </details>
        </>
      )}

      {!kitchen && !closet && !desk && (
        <div className="two">
          {field('puertas', 'Puertas')}
          {field('cajones', 'Cajones')}
          {field('entrepanos', 'Entrepaños')}
          {field('divisiones', 'Divisiones verticales')}
          {cuantos}
        </div>
      )}

      {desk && <div className="two">{field('cajones', 'Cajones')}{cuantos}</div>}
    </>
  )
}
