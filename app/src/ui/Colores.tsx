import { useState } from 'react'
import type { GrupoTono, Tono } from '../data/design'
import type { Business } from '../data/types'
import { paletaDe, tonoListo } from './cliente3D'

const muestra = (t: { hex: string; foto?: string }) => (t.foto ? { backgroundImage: `url(${t.foto})`, backgroundSize: 'cover' } : { background: t.hex })

/** Una fila de colores: los de siempre, los del muestrario y uno a su gusto. `como`: regresar al color de lo demás. */
export function FilaColores({ business, label, valor, como, onPon }: { business: Business; label: string; valor?: Tono; /** Nombre de «sin color propio»; sin él, siempre lleva uno. */ como?: string; onPon: (t: Tono | null) => void }) {
  const lista = paletaDe(business), [otro, setOtro] = useState(false), [n, setN] = useState(''), [hex, setHex] = useState('#a08060')
  const suyo = valor && !lista.some((t) => t.n === valor.n) ? valor : undefined
  return (
    <div className="colores">
      <div className="chips scroll-x" role="group" aria-label={label}>
        {como && <button type="button" className={`chip ${valor ? '' : 'on'}`} aria-pressed={!valor} onClick={() => onPon(null)}>{como}</button>}
        {suyo && <button type="button" className="chip on" aria-pressed><span className="swatch" style={muestra(suyo)} />{suyo.n}</button>}
        {lista.map((t) => <button key={t.m ?? t.n} type="button" className={`chip ${valor?.n === t.n ? 'on' : ''}`} aria-pressed={valor?.n === t.n} onClick={() => void tonoListo(t).then(onPon)}><span className="swatch" style={muestra(t)} />{t.n}</button>)}
        <button type="button" className="chip" aria-expanded={otro} onClick={() => setOtro(!otro)}>Otro color</button>
      </div>
      {otro && (
        <form className="colores-otro" onSubmit={(e) => { e.preventDefault(); if (!n.trim()) return; onPon({ n: n.trim().slice(0, 40), hex }); setOtro(false); setN('') }}>
          <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} aria-label="Cómo se ve" />
          <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Cómo se llama el tablero" aria-label="Nombre del color" />
          <button type="submit" className="btn ghost small" disabled={!n.trim()}>Poner</button>
        </form>
      )}
    </div>
  )
}

const GRUPOS: [GrupoTono, string][] = [['todo', 'Todo'], ['frentes', 'Puertas y tapas'], ['cajones', 'Cajones por dentro'], ['dentro', 'Divisiones y repisas'], ['fondo', 'Fondo']]
/** Qué parte se pinta y de qué color. `todo`: el color del mueble lo guarda quien la usa (no es un tono de sus piezas). */
export function PintaMueble<G extends string = GrupoTono>({ business, tonos, todo, hay = {}, grupos = GRUPOS as [G, string][], como = 'Como el mueble', onPon }: { business: Business; tonos?: Partial<Record<G, Tono>>; /** El color del mueble, si va aparte. */ todo?: Tono; /** Qué grupos lleva este mueble. */ hay?: Partial<Record<G, boolean>>; /** Las partes, si no son las de un mueble (la cocina). */ grupos?: [G, string][]; /** Cómo se dice «sin color propio». */ como?: string; onPon: (g: G, t: Tono | null) => void }) {
  const [g, setG] = useState<G>('todo' as G), van = grupos.filter(([k]) => hay[k] !== false), en = van.some(([k]) => k === g) ? g : van[0]?.[0]
  const de = (k: G) => tonos?.[k] ?? (k === 'todo' ? todo : undefined)
  if (!en) return null
  return (
    <div className="pinta-mueble">
      <div className="chips scroll-x" role="group" aria-label="Qué parte se pinta">
        {van.map(([k, l]) => <button key={k} type="button" className={`chip parte ${en === k ? 'on' : ''}`} aria-pressed={en === k} onClick={() => setG(k)}>{de(k) && <span className="swatch" style={{ background: de(k)!.hex }} />}{l}</button>)}
      </div>
      <FilaColores key={en} business={business} label={`Color: ${van.find(([k]) => k === en)![1].toLowerCase()}`} valor={de(en)} {...(en !== 'todo' && { como: en === 'fondo' ? 'El de siempre' : como })} onPon={(t) => onPon(en, t)} />
    </div>
  )
}
/** Qué se puede pintar en un mueble, según lo que lleva. */
// eslint-disable-next-line react-refresh/only-export-components
export const gruposDe = (boxes: { role: string; drawer?: boolean; ref?: { part: string } }[]): Partial<Record<GrupoTono, boolean>> => ({
  frentes: boxes.some((b) => b.role === 'frente'), cajones: boxes.some((b) => b.drawer), dentro: boxes.some((b) => b.ref && ['division', 'repisa', 'repisa_fija'].includes(b.ref.part)), fondo: boxes.some((b) => b.role === 'fondo'),
})
