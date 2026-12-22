import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useHere } from '../ui/from'
import { Search as SearchIcon, SearchX } from 'lucide-react'
import { searchAll, type Hit } from '../data/search'
import type { Business } from '../data/types'

const KIND_LABEL: Record<Hit['kind'], string> = { cliente: 'Cliente', proveedor: 'Proveedor', 'cotización': 'Cotización', obra: 'Obra', venta: 'Venta', gasto: 'Gasto', pedido: 'Pedido', producto: 'Producto', cita: 'Cita' }

/** Buscador general: clientes, obras, cotizaciones, ventas, pedidos, productos y citas. */
export default function Search({ business }: { business: Business }) {
  const here = useHere()
  const [params] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const [debounced, setDebounced] = useState(q)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 180); return () => clearTimeout(t) }, [q])
  const hits = useLiveQuery(() => searchAll(business, debounced), [business, debounced])
  return (
    <>
      <h1>Buscar</h1>
      <label className="search-box">
        <SearchIcon aria-hidden />
        <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, teléfono, folio, concepto…" aria-label="Buscar" enterKeyHint="search" />
      </label>
      {debounced.trim().length < 2 ? (
        <section className="empty-state">
          <SearchIcon aria-hidden strokeWidth={1.75} />
          <h2>Busca en toda la app</h2>
          <p className="muted">Escribe al menos 2 letras: clientes, proveedores, obras, cotizaciones, ventas, gastos, pedidos, productos y citas.</p>
        </section>
      ) : hits === undefined ? <p className="loading">Buscando…</p> : hits.length === 0 ? (
        <section className="empty-state">
          <SearchX aria-hidden strokeWidth={1.75} />
          <h2>No encontré nada</h2>
          <p className="muted">No hay nada con «{debounced}». Prueba con menos letras, el teléfono o el folio.</p>
        </section>
      ) : (
        <ul className="moves search-hits">
          {hits.map((h, i) => (
            <li key={`${h.to}-${i}`}>
              <Link to={h.to} state={here} className="grow plain">
                <span className={`badge kind-${h.kind === 'cotización' ? 'cotizacion' : h.kind}`}>{KIND_LABEL[h.kind]}</span> <strong>{h.title}</strong>
                {h.detail && <small className="muted"><br />{h.detail}</small>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
