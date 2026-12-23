// Apariencia: clara, oscura o como esté el teléfono. Se guarda en este aparato y se aplica con data-theme en <html>.
export type ThemePref = 'auto' | 'light' | 'dark'
const KEY = 'houselite-theme'

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch { return 'auto' }
}

const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

export function applyTheme(pref: ThemePref = getThemePref()): void {
  const dark = pref === 'dark' || (pref === 'auto' && systemDark())
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
}

export function setThemePref(pref: ThemePref): void {
  try { if (pref === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref) } catch { /* sin almacenamiento: solo esta vez */ }
  applyTheme(pref)
}

/** Aplica la apariencia al abrir y la cambia sola si el teléfono pasa a modo noche. */
export function initTheme(): void {
  applyTheme()
  applyBigText()
  applySimple()
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme())
}

// Letra grande: para usar la app en el taller sin acercarse. Sube toda la letra (la app mide casi todo en rem).
const BIG = 'houselite-letra-grande'
export const getBigText = (): boolean => { try { return localStorage.getItem(BIG) === '1' } catch { return false } }
export function applyBigText(on: boolean = getBigText()): void {
  document.documentElement.style.fontSize = on ? '18.5px' : ''
  if (on) document.documentElement.dataset.big = '1'; else delete document.documentElement.dataset.big // la hoja de estilos ajusta lo que ya no cabe
}
export function setBigText(on: boolean): void {
  try { if (on) localStorage.setItem(BIG, '1'); else localStorage.removeItem(BIG) } catch { /* solo esta vez */ }
  applyBigText(on)
}

// Modo sencillo: en este aparato se esconde lo que no es de diario (el menú Más queda en lo de todos los días e Inicio sin «Lo que más usas»).
const SIMPLE = 'houselite-sencillo'
/** Lo de todos los días; lo demás sigue ahí con «Ver todo el menú» o el buscador. */
export const SIMPLE_ROUTES = ['/cotizador', '/cotizaciones', '/obras', '/ventas', '/clientes', '/agenda', '/notas', '/material-necesario']
export const getSimple = (): boolean => { try { return localStorage.getItem(SIMPLE) === '1' } catch { return false } }
export function applySimple(on: boolean = getSimple()): void { if (on) document.documentElement.dataset.simple = '1'; else delete document.documentElement.dataset.simple }
export function setSimple(on: boolean): void {
  try { if (on) localStorage.setItem(SIMPLE, '1'); else localStorage.removeItem(SIMPLE) } catch { /* solo esta vez */ }
  applySimple(on)
}
