// Pantallas que se cargan por separado. Cuando sale una versión nueva, los archivos de la anterior ya no existen: si la
// app seguía abierta, la pantalla no cargaba y todo quedaba en blanco (negro en modo oscuro). Aquí se reintenta, se
// recarga la app una sola vez para tomar la versión nueva y, si aun así falla, se muestra un aviso con botón.
import { Component, lazy, type ComponentType, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

const KEY = 'houselite-recarga'
const report = (problem: string) => { if (import.meta.env.VITE_SYNC !== 'off') void import('../sync/diag').then(({ diag }) => diag('pantalla-falla', { problem: problem.slice(0, 300), path: location.pathname })).catch(() => undefined) }

/** Recarga la app una vez (como mucho cada 20 s, para no ciclarse). Regresa si recargó. */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < 20_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { return false }
  location.reload()
  return true
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try { return await load() } catch {
      await new Promise((ok) => setTimeout(ok, 600))
      try { return await load() } catch (e) {
        report(`no-carga: ${String(e)}`)
        // Sin terminar nunca mientras recarga, para que no parpadee el aviso de error.
        if (reloadOnce()) return new Promise<{ default: T }>(() => undefined)
        throw e
      }
    }
  })
}

/** Si una pantalla truena, en vez de quedar en blanco se avisa en palabras sencillas y se ofrece intentar de nuevo. */
export class ErrorBoundary extends Component<{ children: ReactNode; /** Al cambiar de pantalla se quita el aviso. */ path: string }, { err?: string; at?: string }> {
  state: { err?: string; at?: string } = {}
  static getDerivedStateFromError(e: unknown) { return { err: String(e) } }
  static getDerivedStateFromProps(p: { path: string }, s: { err?: string; at?: string }) { return s.at === p.path ? null : { at: p.path, ...(s.at !== undefined && { err: undefined }) } }
  componentDidCatch(e: unknown) { report(String((e as Error)?.stack ?? e)) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <section className="card form screen-error" role="alert">
        <h2>No se pudo abrir esta pantalla</h2>
        <p className="muted">Tus datos están bien. Revisa tu señal y vuelve a intentar.</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>Intentar de nuevo</button>
        {this.props.path !== '/' && <Link className="btn ghost" to="/">Ir al inicio</Link>}
        <details>
          <summary>Detalle técnico</summary>
          <small className="muted">{this.state.err.slice(0, 300)}</small>
        </details>
      </section>
    )
  }
}
