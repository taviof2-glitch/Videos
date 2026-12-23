import { useState } from 'react'
import { Link } from 'react-router-dom'
import { baseTitle } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { DEFAULT_KITCHEN, KIND_NAME, kitchenWarnings, modulesOf, STD, walls, type KitchenState, type KKind, type KModule, type Pared, type Spot } from '../../data/kitchen'
import { releaseModule, setModuleWidth } from '../../data/kitchen3d'
import { CON_MODULOS, llevarA3D } from '../quoterDraft'
import type { Cot } from './useCotizador'

/** Cocina completa y mueble del diseñador 3D: su resumen, sus módulos aquí mismo y «Editar en 3D». */
export default function CocinaCampos({ c }: { c: Cot }) {
  const [abierta, setAbierta] = useState(false)
  const st = c.form.base
  if (!st || !CON_MODULOS.includes(st.key)) return null
  const libre = st.key === DESIGN_KEY
  return (
    <div className="desk-box">
      <strong>{c.shownName}</strong>
      <small className="muted">{baseTitle(st)}</small>
      {!libre && (
        <details className="mini-fold" open={abierta} onToggle={(e) => setAbierta(e.currentTarget.open)}>
          <summary>Abrir sus módulos y medidas</summary>
          {abierta && <KitchenForm k={st.kitchen ?? DEFAULT_KITCHEN} onChange={(kitchen) => c.ponerMueble({ ...st, kitchen })} />}
        </details>
      )}
      <Link className="btn ghost" to={libre ? '/disenar' : '/cocina-3d'} onClick={(ev) => { if (llevarA3D(c.business.id, st, () => window.confirm('En el diseñador 3D tienes otro mueble sin guardar. ¿Lo cambias por este?'))) c.set({ en3D: true }); else ev.preventDefault() }}>Editar en 3D</Link>
      <small className="muted">Cuando termines, toca allá el botón que lo manda al Cotizador y este mueble regresa cambiado.</small>
    </div>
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
