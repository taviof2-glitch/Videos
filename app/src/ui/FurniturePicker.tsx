// Elegir qué se va a cotizar: un botón con el dibujo del mueble puesto y, al tocarlo, una hoja con buscador,
// familias (cocinas, closets, recámara…) y cada mueble con su dibujo. Reemplaza a la lista larga.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { searchPicks, type PickItem } from './pickSearch'
import TypeGlyph from './TypeGlyph'
import { useOverlay } from './useOverlay'

const glyphOf = (i: PickItem) => `${i.v} ${i.n.toLowerCase()}`

export default function FurniturePicker({ value, nombre, items, onPick }: { value: string; /** Cómo se llama lo que está puesto, si no es uno de la lista (un diseño 3D). */ nombre?: string; items: PickItem[]; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const cur = items.find((i) => i.v === value)
  const groups = useMemo(() => [...new Set(items.map((i) => i.g))], [items])
  const shown = useMemo(() => {
    if (q.trim()) return searchPicks(items, q)
    return items.filter((i) => !group || i.g === group)
  }, [items, q, group])

  // El Cotizador se queda montado al cambiar de pantalla: al irse (con «atrás» o por el menú) la hoja se cierra y suelta la página.
  const at = useLocation()
  const place = `${at.key} ${at.pathname}${at.search}`
  const [openAt, setOpenAt] = useState(place)
  if (openAt !== place) { setOpenAt(place); setOpen(false) }

  const sheet = useRef<HTMLDivElement>(null)
  useOverlay(open, () => setOpen(false), sheet)
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [open])

  const pick = (v: string) => { setOpen(false); setQ(''); onPick(v) }
  const byGroup = q.trim() || group ? [['', shown] as const] : groups.map((g) => [g, shown.filter((i) => i.g === g)] as const)

  return (
    <>
      <button type="button" className="pick-open" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Qué se va a hacer: ${nombre ?? cur?.n ?? 'elegir'}. Cambiar`}>
        <TypeGlyph kind={cur ? glyphOf(cur) : 'otro'} />
        <span className="pick-open-txt"><strong>{nombre ?? cur?.n ?? 'Elige el mueble'}</strong><small>{nombre ? 'Mueble 3D · Tu diseño' : cur ? `${cur.g} · ${cur.tag}` : 'Toca para ver todos'}</small></span>
        <span className="pick-open-go">Cambiar</span>
      </button>
      {open && (
        <div className="pick-sheet" ref={sheet} role="dialog" aria-modal="true" aria-label="Elegir qué se va a hacer">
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
