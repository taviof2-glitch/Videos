import '@fontsource-variable/figtree'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import App from './App'
import StorageGate from './ui/StorageGate'
import { reloadOnce } from './ui/lazyPage'
import './index.css'
import './styles/dinero.css'
import './styles/deudas.css'
import './styles/inventario.css'
import './styles/cotizador.css'
import './styles/bases.css'
import './styles/obras.css'
import './styles/taller.css'
import './styles/diseno3d.css'
import './styles/varios.css'
import './styles/cortes.css'
import './styles/servidor.css'
import './styles/lote.css'
import { initTheme } from './ui/theme'

initTheme()

// Pide que el navegador no borre los datos locales por falta de espacio.
void navigator.storage?.persist?.()

// Sincronización con el servidor (T15). La versión de claude.ai se compila sin ella (VITE_SYNC=off).
if (import.meta.env.VITE_SYNC !== 'off') {
  // Diagnóstico: qué versión corre este aparato y cómo va la sincronización a los 25 s de abrir.
  void import('./sync/diag').then(({ diag }) => {
    diag('arranque')
    // Errores que no tumban la pantalla (un botón que no responde, una promesa que falla): también se reportan solos.
    const where = () => location.pathname.replace(/[0-9a-f-]{20,}/g, ':id')
    window.addEventListener('error', (e) => diag('error', { problem: String(e.error?.stack ?? e.message).slice(0, 400), at: where() }))
    window.addEventListener('unhandledrejection', (e) => diag('error', { problem: String((e.reason as Error)?.stack ?? e.reason).slice(0, 400), at: where() }))
    const loaded = Promise.all([import('./sync/supabase'), import('./sync/runner')])
    loaded.then(([s, r]) => r.initSync(s.supabaseBackend)).catch((e) => diag('no-inicia', { problem: String(e).slice(0, 200) }))
    // Calendario de Google: las citas que cambian (también sin señal) se mandan en cuanto suben.
    void loaded.then(() => import('./sync/googleCalendar')).then((g) => g.watchGoogleCalendar()).catch(() => undefined)
    setTimeout(() => {
      void loaded
        .then(([, r]) => {
          const st = r.getSyncStatus()
          diag('estado', { phase: st.phase, step: st.step, detail: st.detail, pending: st.pending, linked: !!st.link, session: !!st.session, lastSyncAt: st.lastSyncAt, lastProblem: st.lastProblem })
        })
        .catch(() => undefined)
    }, 25_000)
  })
}

// Actualizaciones: al volver a la app se busca versión nueva y, cuando llega, la página se recarga sola
// (sin esto había que cerrar la app por completo dos veces para ver los cambios).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return
    reloaded = true
    location.reload()
  })
  const check = () => void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  setInterval(check, 30 * 60_000)
}

// Un archivo de una versión vieja que ya no existe: se recarga una vez para tomar la nueva.
window.addEventListener('vite:preloadError', (e) => { if (reloadOnce()) e.preventDefault() })

// La versión publicada en claude.ai (npm run build:artifact) no mantiene rutas en la dirección: navega en memoria.
const Router = import.meta.env.VITE_ROUTER === 'memory' ? MemoryRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <StorageGate>
        <App />
      </StorageGate>
    </Router>
  </StrictMode>,
)
