import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useHere } from '../ui/from'
import { Search as SearchIcon, SearchX } from 'lucide-react'
import { putQuoteInbox } from '../data/quoteInbox'
import { mueblesQueCotizar, searchAll, type Hit } from '../data/search'
import type { Business } from '../data/types'

const KIND_LABEL: Record<Hit['kind'], string> = { cotizar: 'Cotizar', cliente: 'Cliente', proveedor: 'Proveedor', 'cotización': 'Cotización', obra: 'Obra', venta: 'Venta', gasto: 'Gasto', pedido: 'Pedido', producto: 'Producto', cita: 'Cita', nota: 'Nota', 'por comprar': 'Por comprar' }

/** Buscador general: clientes, obras, cotizaciones, ventas, pedidos, productos, citas, notas y lista de compras. */
export default function Search({ business }: { business: Business }) {
  const here = useHere()
  const [params] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const [debounced, setDebounced] = useState(q)
  const [problema, setProblema] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 180); return () => clearTimeout(t) }, [q])
  const hits = useLiveQuery(async () => {
    // Arriba, el mueble listo para cotizar; un problema ahí no debe tirar la búsqueda.
    const [muebles, lo] = await Promise.all([mueblesQueCotizar(business, debounced).catch(() => []), searchAll(business, debounced)])
    return [...muebles, ...lo]
  }, [business, debounced])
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
          <p className="muted">Escribe al menos 2 letras: clientes, proveedores, obras, cotizaciones, ventas, gastos, pedidos, productos, citas, notas y tu lista de compras. Si escribes un mueble, como «litera», lo abres ya cotizado.</p>
        </section>
      ) : hits === undefined ? <p className="loading">Buscando…</p> : hits.length === 0 ? (
        <section className="empty-state">
          <SearchX aria-hidden strokeWidth={1.75} />
          <h2>No encontré nada</h2>
          <p className="muted">No hay nada con «{debounced}». Prueba con menos letras, el teléfono o el folio.</p>
        </section>
      ) : (
        <>
        {problema && <p className="error" role="alert">{problema}</p>}
        <ul className="moves search-hits">
          {hits.map((h, i) => (
            <li key={`${h.to}-${i}`}>
              <Link to={h.to} state={here} className="grow plain" onClick={(e) => { if (h.entrada && !putQuoteInbox(business.id, h.entrada)) { e.preventDefault(); setProblema('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.') } }}>
                <span className={`badge kind-${h.kind === 'cotización' ? 'cotizacion' : h.kind === 'cotizar' ? 'venta' : h.kind === 'por comprar' ? 'producto' : h.kind}`}>{KIND_LABEL[h.kind]}</span> <strong>{h.title}</strong>
                {h.detail && <small className="muted"><br />{h.detail}</small>}
              </Link>
            </li>
          ))}
        </ul>
        </>
      )}
    </>
  )
}
