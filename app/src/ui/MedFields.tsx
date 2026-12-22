import { closetLayout, DEFAULT_SPECS, drawerModules, hasMaletero, MALETERO, modules, outerSides, isKitchen, modulesSummary, PUERTA_LABEL, REPARTO_LABEL, towers, type CutSpec, type FurnitureKind, type PuertaTipo, type Reparto } from '../data/cutlist'

/** Lo que se captura de un mueble por medidas (como texto, tal cual se escribe). */
export type MedForm = Record<'largo' | 'alto' | 'fondo' | 'puertas' | 'cajones' | 'entrepanos' | 'divisiones' | 'torres' | 'modCajones' | 'tubos', string> & { reparto: Reparto; /** Cocina: cuántos módulos en total (vacío = solos). */ nMod?: string; puertaTipo: PuertaTipo; maletero: boolean; costados: string; /** Cocina: ancho a mano de cada módulo (cm); vacío = se reparte solo. */ fijos?: (number | null)[] }

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
const int = (s: string) => Math.round(num(s))

export const medForm = (s: CutSpec): MedForm => ({
  largo: String(s.largo), alto: String(s.alto), fondo: String(s.fondo), puertas: String(s.puertas), cajones: String(isKitchen(s.kind) && !(s.cajones > 0) ? 3 : s.cajones), entrepanos: String(s.entrepanos),
  divisiones: String(s.divisiones), torres: String(towers(s)), modCajones: isKitchen(s.kind) ? (s.cajones > 0 ? String(s.modCajones ?? 1) : '0') : '1', tubos: String(s.tubos ?? 0), reparto: s.reparto ?? 'auto', nMod: s.nMod ? String(s.nMod) : '', ...(s.fijos?.length && { fijos: s.fijos }), puertaTipo: s.puertaTipo ?? 'abatible', maletero: hasMaletero(s), costados: String(outerSides(s)),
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
    ...(closet && { puertaTipo: f.puertaTipo, tubos: int(f.tubos), maletero: f.maletero, costados: Math.min(2, int(f.costados)) }),
  }
}

/** Los campos de medidas de un mueble, con lo propio de cada tipo: módulos en cocina, torres, puertas y tubos en closet. */
export default function MedFields({ kind, form, onChange, legend = 'Medidas' }: { kind: FurnitureKind; form: MedForm; onChange: (f: MedForm) => void; legend?: string }) {
  const spec = medSpec(kind, form)
  const kitchen = isKitchen(kind)
  const closet = kind === 'closet'
  const desk = kind === 'escritorio'
  const mods = modulesSummary(spec)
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
  const lay = closetLayout(spec)
  const field = (k: keyof Omit<MedForm, 'reparto' | 'puertaTipo' | 'maletero' | 'costados' | 'fijos' | 'nMod'>, label: string, mode: 'decimal' | 'numeric' = 'numeric') => (
    <label>
      {label}
      <input value={form[k]} onChange={(e) => onChange({ ...form, [k]: e.target.value })} inputMode={mode} />
    </label>
  )
  return (
    <>
      <fieldset className="desk-box">
        <legend>{legend} <small className="muted">(cm)</small></legend>
        <div className="three">
          {field('largo', 'Largo', 'decimal')}
          {field('alto', 'Alto', 'decimal')}
          {closet ? <label>Fondo<input value="60" disabled aria-describedby="closet-nota" /></label> : field('fondo', 'Fondo', 'decimal')}
        </div>
      </fieldset>

      {kitchen && (
        <>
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
          <fieldset className="desk-box">
            <legend>Módulos con cajones <small className="muted">({conCajones} de {nMods})</small></legend>
            <div className="two">
              {field('modCajones', '¿Cuántos llevan cajones?')}
              {field('cajones', 'Cajones por módulo')}
            </div>
          </fieldset>
          {nMods > 1 || form.fijos?.some((x) => (x ?? 0) > 0) ? (
            <fieldset className="desk-box">
              <legend>Medida de cada módulo <small className="muted">(cm)</small></legend>
              <div className="mod-widths">
                {widths.map((w, i) => {
                  const fijo = (form.fijos?.[i] ?? 0) > 0
                  const tipo = i < conCajones ? 'Cajones' : 'Puertas'
                  return (
                    <label key={i} className="mod-w">
                      <small className="muted">{i + 1}. {tipo}</small>
                      <span className="mod-w-row">
                        <input aria-label={`Ancho del módulo ${i + 1}, ${tipo.toLowerCase()} (cm)`} key={`${i}-${w}`} defaultValue={w} inputMode="decimal" className={fijo ? 'fixed' : ''}
                          onBlur={(e) => { const v = num(e.target.value); if (v > 0 && Math.abs(v - w) > 0.05) setFijo(i, v) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                        {fijo ? <button type="button" className="chip on" aria-label={`Quitar la medida fija del módulo ${i + 1}`} onClick={() => setFijo(i, null)}>fija</button> : <small className="muted">auto</small>}
                      </span>
                    </label>
                  )
                })}
              </div>
              <small className="muted">Los de cajones van primero. Escribe la medida del que quieras: se queda fija y los demás se acomodan en partes iguales (nunca más de 1 m). Toca «fija» para soltarla.</small>
            </fieldset>
          ) : null}
          <fieldset className="desk-box">
            <legend>Módulos con puertas <small className="muted">({nMods - conCajones} de {nMods})</small></legend>
            <div className="two">
              {field('puertas', 'Puertas por módulo')}
              {field('entrepanos', 'Entrepaños por módulo')}
            </div>
            {nMods - conCajones === 0 && <small className="muted">Todos los módulos son de cajones: no hay módulos con puertas.</small>}
          </fieldset>
        </>
      )}

      {closet && (
        <>
          <div className="two">
            {field('torres', 'Torres')}
            {field('cajones', 'Cajones por torre')}
            {field('entrepanos', 'Entrepaños por torre')}
            {field('tubos', 'Tubos para colgar')}
            {field('puertas', 'Puertas')}
            <label>
              Tipo de puertas
              <select value={form.puertaTipo} onChange={(e) => onChange({ ...form, puertaTipo: e.target.value as PuertaTipo })}>
                {(Object.keys(PUERTA_LABEL) as PuertaTipo[]).map((t) => <option key={t} value={t}>{PUERTA_LABEL[t]}</option>)}
              </select>
            </label>
          </div>
          <label>
            Costados exteriores
            <select value={form.costados} onChange={(e) => onChange({ ...form, costados: e.target.value })}>
              <option value="0">Ninguno (empotrado entre muros)</option>
              <option value="1">1 costado</option>
              <option value="2">2 costados</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={form.maletero} onChange={(e) => onChange({ ...form, maletero: e.target.checked })} /><span>Lleva maletero (entrepaño corrido arriba, de {MALETERO} cm de alto)</span></label>
          <p className="note-box" id="closet-nota" aria-live="polite">
            {lay.n === 1 ? '1 torre' : `${lay.n} torres`} de 60 cm de ancho × 60 de fondo
            {lay.libre > 0 ? `; quedan ${lay.libre} cm libres para colgar${lay.espacios > 1 ? ` (${lay.espacios} espacios de ${lay.espacio} cm)` : ''}.` : '; no queda espacio libre.'}
            {lay.n < towers(spec) ? ` En ${spec.largo} cm solo caben ${lay.n}.` : ''}
          </p>
          <p className="muted">
            Los cajones y entrepaños son por torre{spec.tubos ? '; cada tubo va al ancho de un espacio libre' : ''}.
            {spec.puertas > 0 ? (form.puertaTipo === 'corrediza' ? ' Las puertas corredizas cubren todo el largo, van en riel (mínimo 2) y se enciman 3 cm.' : ' Las puertas cubren todo el largo.') : ''}
          </p>
        </>
      )}

      {!kitchen && !closet && !desk && (
        <div className="two">
          {field('puertas', 'Puertas')}
          {field('cajones', 'Cajones')}
          {field('entrepanos', 'Entrepaños')}
          {field('divisiones', 'Divisiones verticales')}
        </div>
      )}

      {desk && <div className="two">{field('cajones', 'Cajones')}</div>}
    </>
  )
}
