// Elegir qué se va a cotizar: un botón con el dibujo del mueble puesto y, al tocarlo, una hoja con buscador,
// familias (cocinas, closets, recámara…) y cada mueble con su dibujo. Reemplaza a la lista larga.
import { useEffect, useMemo, useState } from 'react'
import TypeGlyph from './TypeGlyph'

export type PickItem = { /** Valor que regresa (clave del trabajo o `base:<plantilla>`). */ v: string; n: string; g: string; /** Cómo se cotiza, en corto. */ tag: string; /** Otras palabras con las que se le busca. */ alias?: string }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const glyphOf = (i: PickItem) => `${i.v} ${i.n.toLowerCase()}`

export default function FurniturePicker({ value, items, onPick }: { value: string; items: PickItem[]; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const cur = items.find((i) => i.v === value)
  const groups = useMemo(() => [...new Set(items.map((i) => i.g))], [items])
  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    if (!words.length) return items.filter((i) => !group || i.g === group)
    // Primero los que lo traen en el nombre, luego por sus otras palabras y al final por familia; sin repetir.
    const score = (i: PickItem) => (words.every((w) => norm(i.n).includes(w)) ? 0 : words.every((w) => norm(`${i.n} ${i.alias ?? ''}`).includes(w)) ? 1 : words.every((w) => norm(`${i.n} ${i.alias ?? ''} ${i.g}`).includes(w)) ? 2 : 9)
    const seen = new Set<string>()
    return items.map((i) => [score(i), i] as const).filter(([sc, i]) => sc < 9 && !seen.has(i.v) && !!seen.add(i.v)).sort((x, y) => x[0] - y[0]).map(([, i]) => i)
  }, [items, q, group])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = '' }
  }, [open])

  const pick = (v: string) => { setOpen(false); setQ(''); onPick(v) }
  const byGroup = q.trim() || group ? [['', shown] as const] : groups.map((g) => [g, shown.filter((i) => i.g === g)] as const)

  return (
    <>
      <button type="button" className="pick-open" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Qué se va a hacer: ${cur?.n ?? 'elegir'}. Cambiar`}>
        <TypeGlyph kind={cur ? glyphOf(cur) : 'otro'} />
        <span className="pick-open-txt"><strong>{cur?.n ?? 'Elige el mueble'}</strong><small>{cur ? `${cur.g} · ${cur.tag}` : 'Toca para ver todos'}</small></span>
        <span className="pick-open-go">Cambiar</span>
      </button>
      {open && (
        <div className="pick-sheet" role="dialog" aria-modal="true" aria-label="Elegir qué se va a hacer">
          <header className="pick-head">
            <strong>¿Qué vas a cotizar?</strong>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Cerrar</button>
          </header>
          <input className="pick-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca: buró, clóset, cocina, litera…" aria-label="Buscar mueble" enterKeyHint="search" />
          {!q.trim() && (
            <div className="pick-groups" role="group" aria-label="Familias de muebles">
              <button type="button" className={`chip ${group ? '' : 'on'}`} aria-pressed={!group} onClick={() => setGroup('')}>Todos</button>
              {groups.map((g) => <button key={g} type="button" className={`chip ${group === g ? 'on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
            </div>
          )}
          <div className="pick-body">
            {shown.length === 0 && <p className="note-box">No encontré «{q}». Prueba con otra palabra o usa «Mueble a la medida (caja libre)» y ponle tus medidas.</p>}
            {byGroup.filter(([, list]) => list.length > 0).map(([g, list]) => (
              <section key={g || 'x'}>
                {g && <h3 className="pick-h">{g}</h3>}
                <div className="pick-grid">
                  {list.map((i) => (
                    <button key={i.v} type="button" className={`pick-card ${i.v === value ? 'on' : ''}`} aria-pressed={i.v === value} onClick={() => pick(i.v)}>
                      <TypeGlyph kind={glyphOf(i)} />
                      <span>{i.n}</span>
                      <small>{i.tag}</small>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
