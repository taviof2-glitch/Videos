import { useState } from 'react'
import { Link } from 'react-router-dom'
import { baseTitle } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { anchoNormal, cabeBanco, ORILLA, ponBanco, ponBancoModulo, vaEnBanco, DEFAULT_KITCHEN, KIND_NAME, kitchenWarnings, modulesOf, STD, walls, type KitchenState, type KKind, type KModule, type Pared, type Spot } from '../../data/kitchen'
import { cmTexto } from '../../data/medida'
import { releaseModule, setModuleWidth } from '../../data/kitchen3d'
import { CampoCm, ConBanco, pasaDe } from '../MedFields'
import { CON_MODULOS } from '../quoterDraft'
import { Ir3D } from './BotonEn3D'
import type { Cot } from './useCotizador'

/** Cocina completa y mueble del diseñador 3D: forma, paredes y aparatos aquí mismo, y «Ver y mover en 3D». */
export default function CocinaCampos({ c }: { c: Cot }) {
  const st = c.form.base
  if (c.solo || !st || !CON_MODULOS.includes(st.key)) return null
  const libre = st.key === DESIGN_KEY
  return (
    <>
      {libre ? <small className="muted">{baseTitle(st)}</small> : <KitchenForm k={st.kitchen ?? DEFAULT_KITCHEN} onChange={(kitchen) => c.ponerMueble({ ...st, kitchen })} />}
      {libre ? <Ir3D c={c} base={st} /> : <Link className="btn ghost" to="/cocina-3d" title="Al terminar, toca allá el botón que lo manda al Cotizador y regresa cambiado." onClick={(ev) => { if (!c.abrirEn3D(st)) ev.preventDefault() }}>Ver y mover en 3D</Link>}
    </>
  )
}

const KINDS: KKind[] = ['bajo', 'cajonera', 'fregadero', 'estufa', 'alacena', 'torre', 'esquinero', 'refri', 'ajuste']

/** Asistente de cocinas: forma, paredes y aparatos; luego la lista de módulos se puede cambiar a mano. */
function KitchenForm({ k, onChange }: { k: KitchenState; onChange: (k: KitchenState) => void }) {
  const [abiertos, setAbiertos] = useState(false)
  // Cambiar la forma, las paredes o los aparatos vuelve a repartir los módulos.
  const set = (patch: Partial<KitchenState>) => onChange({ ...k, ...patch, modules: undefined })
  const mods = modulesOf(k)
  const ws = walls(k)
  const editMods = (next: KModule[]) => onChange({ ...k, modules: next })
  const warn = kitchenWarnings(k)
  const spot = (name: 'fregadero' | 'estufa' | 'refri', label: string, widths: number[]) => {
    const sp: Spot = k[name]
    return (
      <details className="mini-fold">
        <summary>{label} <small className="muted">pared {sp.pared} · a {cmTexto(sp.pos)} cm · de {cmTexto(sp.ancho)}</small></summary>
        <div className="three cm-tres">
          <label><span>Pared</span><select value={sp.pared} onChange={(e) => set({ [name]: { ...sp, pared: e.target.value as Pared } })}>{ws.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
          <CampoCm label="Desde la orilla" mm={sp.pos} rango={ORILLA} onChange={(pos) => set({ [name]: { ...sp, pos } })} />
          <label><span>Ancho</span><select value={sp.ancho} onChange={(e) => set({ [name]: { ...sp, ancho: Number(e.target.value) } })}>{widths.map((w) => <option key={w} value={w}>{cmTexto(w)} cm</option>)}</select></label>
        </div>
      </details>
    )
  }
  return (
    <>
      <div className="seg three-seg" role="group" aria-label="Forma de la cocina">
        {(['lineal', 'L', 'U', 'paralela'] as const).map((f) => <button key={f} type="button" className={k.forma === f ? 'on' : ''} aria-pressed={k.forma === f} onClick={() => set({ forma: f })}>{f === 'lineal' ? 'Lineal' : f === 'paralela' ? 'Paralela' : `En ${f}`}</button>)}
      </div>
      <div className={ws.length === 3 ? 'three cm-tres' : 'two'}>
        {ws.map((w) => (
          <CampoCm key={w} label={ws.length > 1 ? `Pared ${w}` : 'Largo de la pared'} mm={k.paredes[w] ?? 0} rango={[600, 9000]} onChange={(mm) => set({ paredes: { ...k.paredes, [w]: mm } })} />
        ))}
      </div>
      <small className="muted">{k.forma === 'paralela' ? 'Dos filas frente a frente con pasillo de 1.20 m: A y B no se tocan.' : k.forma === 'L' ? 'A y B se juntan en la esquina (el final de A con el inicio de B).' : k.forma === 'U' ? 'B es la pared del fondo; A y C son los lados (A termina y C empieza en las esquinas con B).' : 'Todo en una sola pared.'}</small>
      {spot('fregadero', 'Fregadero', [600, 800, 900, 1000])}
      {spot('estufa', 'Estufa o parrilla', [600, 900])}
      {spot('refri', 'Refri (hueco)', [700, 750, 800, 900, 1000])}
      <label className="check"><input type="checkbox" checked={k.alacenas} onChange={(e) => set({ alacenas: e.target.checked })} /><span>Lleva alacenas</span></label>
      <label className="check"><input type="checkbox" checked={k.torre} onChange={(e) => set({ torre: e.target.checked })} /><span>Lleva torre / despensa de 60</span></label>
      <label className="check"><input type="checkbox" checked={!!k.sobreRefri} onChange={(e) => set({ sobreRefri: e.target.checked })} /><span>Lleva mueble arriba del refri (40 cm de alto)</span></label>
      <ConBanco si={!!k.banco} onChange={(si) => onChange(ponBanco(k, si))} />
      {warn.length > 0 && <ul className="warn-list">{warn.map((w) => <li key={w} className="warn">{w}</li>)}</ul>}
      <details className="mini-fold" onToggle={(e) => setAbiertos(e.currentTarget.open)}>
      <summary>{mods.filter((m) => m.kind !== 'refri' && m.kind !== 'ajuste').length} módulos <small className="muted">Editar</small></summary>
      {abiertos && <>
      <ul className="kitchen-mods">
        {mods.map((m, i) => (
          <li key={m.id}>
            <span className="badge muted">{m.pared}</span>
            <select aria-label={`Tipo del módulo ${i + 1}`} value={m.kind} onChange={(e) => editMods(mods.map((x) => (x.id === m.id ? { ...x, kind: e.target.value as KKind } : x)))}>
              {KINDS.map((kd) => <option key={kd} value={kd}>{KIND_NAME[kd]}</option>)}
            </select>
            <CampoCm nombre={`Ancho del módulo ${i + 1} (cm)`} mm={m.ancho} {...anchoNormal(m.kind)} aviso={m.kind === 'ajuste' ? undefined : pasaDe(m.ancho, anchoNormal(m.kind).rango)} alSalir lista="kitchen-std" onChange={(v) => { if (v >= 20) editMods(setModuleWidth(k, mods, m.id, v)) }} />
            {m.fijo ? <button type="button" className="chip on" aria-label={`Quitar la medida fija del módulo ${i + 1}`} onClick={() => editMods(releaseModule(k, mods, m.id))}>fija</button> : <span />}
            <button type="button" className="btn small ghost" aria-label={`Quitar el módulo ${i + 1}`} onClick={() => editMods(mods.filter((x) => x.id !== m.id))}>✕</button>
          </li>
        ))}
      </ul>
      <datalist id="kitchen-std">{STD.map((w) => <option key={w} value={cmTexto(w)} />)}</datalist>
      <small className="muted">Escribe el ancho en cm del módulo que quieras: queda fijo y los demás de esa pared se reparten en partes iguales. Toca «fija» para soltarlo.</small>
      {(k.banco || mods.some((m) => vaEnBanco(k, m))) && (
        <div className="chips wrap" role="group" aria-label="Cuáles van solo con marco">
          <small className="muted">Solo con marco</small>
          {mods.map((m, i) => cabeBanco(m) && <button key={m.id} type="button" className={`chip ${vaEnBanco(k, m) ? 'on' : ''}`} aria-pressed={vaEnBanco(k, m)} onClick={() => onChange(ponBancoModulo(k, m.id, !vaEnBanco(k, m)))}>{i + 1}. {KIND_NAME[m.kind]} {cmTexto(m.ancho)}</button>)}
        </div>
      )}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => editMods([...mods, { id: `n${Date.now()}`, pared: ws[0], kind: 'bajo', ancho: 600 }])}>Agregar módulo</button>
        {k.modules && <button type="button" className="btn ghost" onClick={() => onChange({ ...k, modules: undefined })}>Volver a repartir</button>}
      </div>
      </>}
      </details>
    </>
  )
}
