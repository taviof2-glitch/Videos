import type { Permission } from '../data/team'
import { MENU, type MenuItem } from './menu'

const KEY = 'houselite-menu-usadas'

/** Cuántas veces se ha abierto cada pantalla del menú en este teléfono. */
export function readMenuUse(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number> } catch { return {} }
}

export function bumpMenuUse(to: string): void {
  try { const used = readMenuUse(); localStorage.setItem(KEY, JSON.stringify({ ...used, [to]: (used[to] ?? 0) + 1 })) } catch { /* sin espacio */ }
}

/** Si esa pantalla le toca a quien está usando la app. */
export const menuAllowed = (it: MenuItem, isOwner: boolean, can: (p: Permission) => boolean): boolean =>
  !it.need || (it.need === 'owner' ? isOwner : it.need === 'ai' ? can('balance') && import.meta.env.VITE_SYNC !== 'off' : can(it.need))

export type UsedItem = { it: MenuItem; color: string }

/** Lo más usado del menú (dos veces o más), de más a menos. Si no alcanza, se completa con `fill`, en ese orden. */
export function topMenu(used: Record<string, number>, o: { allowed: (it: MenuItem) => boolean; count?: number; fill?: string[]; skip?: string[] }): UsedItem[] {
  const count = o.count ?? 6
  const all = MENU.flatMap((g) => g.items.filter((it) => o.allowed(it) && !o.skip?.includes(it.to)).map((it) => ({ it, color: g.color })))
  const top = all.filter((x) => (used[x.it.to] ?? 0) >= 2).sort((a, b) => used[b.it.to] - used[a.it.to]).slice(0, count)
  for (const to of o.fill ?? []) {
    const x = all.find((y) => y.it.to === to)
    if (x && top.length < count && !top.includes(x)) top.push(x)
  }
  return top
}
