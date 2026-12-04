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
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme())
}
