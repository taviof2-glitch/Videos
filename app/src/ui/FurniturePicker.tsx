// Elegir qué se va a cotizar: un botón con el dibujo del mueble puesto y, al tocarlo, una hoja con buscador,
// familias (cocinas, closets, recámara…) y cada mueble con su dibujo. «Por estilo» enseña los módulos por colección.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { buscaIgual, searchPicks, type PickItem } from './pickSearch'
import TypeGlyph from './TypeGlyph'
import { useAtras } from './useAtras'
import { useOverlay } from './useOverlay'

const glyphOf = (i: PickItem) => `${i.v} ${i.n.toLowerCase()}`

export default function FurniturePicker({ value, nombre, items, onPick, arriba, porEstilo, pide = 0, apagados, onEncender }: { /** Sube cuando hay que abrir la lista sin tocar el botón («Agregar otro»). */ pide?: number; /** Lo que existe pero está apagado en Mis costos. */ apagados?: PickItem[]; onEncender?: () => void; value: string; /** Cómo se llama lo que está puesto, si no es uno de la lista (un diseño 3D). */ nombre?: string; items: PickItem[]; onPick: (v: string) => void; /** Lo que va arriba de la lista (los muebles de siempre). */ arriba?: (cerrar: () => void) => ReactNode; /** La vista «Por estilo»: módulos por colección y proyecto. */ porEstilo?: (cerrar: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState(''), [estilo, setEstilo] = useState(false)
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

  const [pedida, setPedida] = useState(pide)
  if (pedida !== pide) { setPedida(pide); setEstilo(false); setQ(''); setGroup(''); setOpen(true) }
  const off = useMemo(() => (q.trim() && apagados ? buscaIgual(apagados, q) : []), [apagados, q])

  const sheet = useRef<HTMLDivElement>(null)
  useOverlay(open, () => setOpen(false), sheet)
  useAtras(open, () => setOpen(false))
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [open])

  const pick = (v: string) => { setOpen(false); setQ(''); onPick(v) }
  const byGroup = q.trim() || group ? [['', shown] as const] : groups.map((g) => [g, shown.filter((i) => i.g === g)] as const)

  return (
    <>
      <button type="button" className="pick-open" onClick={() => { setEstilo(false); setOpen(true) }} aria-haspopup="dialog" aria-label={`Qué se va a hacer: ${nombre ?? cur?.n ?? 'elegir'}. Cambiar`}>
        <TypeGlyph kind={cur ? glyphOf(cur) : 'otro'} />
        <span className="pick-open-txt"><strong>{nombre ?? cur?.n.replace(/ \(.*\)$/, '') ?? 'Elige el mueble'}</strong><small>{nombre ? 'Mueble 3D · Tu diseño' : cur ? `${cur.g} · ${cur.tag}` : 'Toca para ver todos'}</small></span>
        <span className="pick-open-go">Cambiar</span>
      </button>
      {open && (
        <div className="pick-sheet" ref={sheet} role="dialog" aria-modal="true" aria-label="Elegir qué se va a hacer">
          <header className="pick-head">
            <strong>¿Qué vas a cotizar?</strong>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Cerrar</button>
          </header>
          {porEstilo && (
            <div className="seg" role="group" aria-label="Cómo buscar">
              <button type="button" className={estilo ? '' : 'on'} aria-pressed={!estilo} onClick={() => setEstilo(false)}>Por mueble</button>
              <button type="button" className={estilo ? 'on' : ''} aria-pressed={estilo} onClick={() => setEstilo(true)}>Por estilo</button>
            </div>
          )}
          {estilo && porEstilo ? <div className="pick-body">{porEstilo(() => setOpen(false))}</div> : <>
          <input className="pick-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca: buró, clóset, cocina, litera…" aria-label="Buscar mueble" enterKeyHint="search" />
          {!q.trim() && (
            <div className="pick-groups" role="group" aria-label="Familias de muebles">
              <button type="button" className={`chip ${group ? '' : 'on'}`} aria-pressed={!group} onClick={() => setGroup('')}>Todos</button>
              {groups.map((g) => <button key={g} type="button" className={`chip ${group === g ? 'on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
            </div>
          )}
          <div className="pick-body">
            {!q.trim() && !group && arriba?.(() => setOpen(false))}
            {off.length > 0 && <p className="note-box row-between"><span>{off.map((i) => i.n).join(', ')}: lo tienes apagado.</span>{onEncender && <button type="button" className="btn ghost small" onClick={() => { setOpen(false); setQ(''); onEncender() }}>Encender</button>}</p>}
            {shown.length === 0 && !off.length && <p className="note-box">No encontré «{q}». Prueba con otra palabra o usa «Mueble a la medida (caja libre)» y ponle tus medidas.</p>}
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
          </>}
        </div>
      )}
    </>
  )
}
