/** Vibración corta al guardar, donde el teléfono la permite. */
export function haptic(ms = 12): void {
  try { navigator.vibrate?.(ms) } catch { /* sin vibración */ }
}

// Confirmación al guardar: una palomita que aparece y se va sola, con una vibración corta donde el teléfono la permite.
export function celebrate(text = 'Listo'): void {
  try { navigator.vibrate?.(18) } catch { /* sin vibración */ }
  if (typeof document === 'undefined') return
  document.querySelector('.celebrate')?.remove()
  const el = document.createElement('div')
  el.className = 'celebrate'
  el.setAttribute('role', 'status')
  el.innerHTML = '<div><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l8 8 15-17"/></svg><span></span></div>'
  el.querySelector('span')!.textContent = text
  document.body.append(el)
  setTimeout(() => el.remove(), 1500)
}
