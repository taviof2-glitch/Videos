// Cómo recibe las citas ESTE teléfono: solas (Google o el enlace del iPhone) o a mano con «Agregar con alarma».
// Se apunta en el teléfono, no se sincroniza: cada uno tiene su calendario. Sirve para no poner dos veces la misma cita.
import { useSyncExternalStore } from 'react'
import { addDays, dayKey } from './dates'

export type Via = 'google' | 'iphone'
/** `seen`: la última vez que el calendario se puso al día. `bad`: hay que volver a conectar. */
export type PhoneLink = { via: Via; id: string; seen?: string; bad?: boolean }

const KEY = (businessId: string) => `houselite-mi-calendario-${businessId}`
/** Si lleva más que esto sin ponerse al día se vuelve a ofrecer «Agregar con alarma»: mejor repetida que sin sonar. */
const FRESH_DAYS: Record<Via, number> = { google: 3, iphone: 7 }

const listeners = new Set<() => void>()
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const read = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
const raw = (businessId: string): string => read(KEY(businessId))
/** Apunta (o borra, con '') y avisa a las pantallas. */
function write(key: string, value: string): void {
  if (value === read(key)) return
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch { /* sin espacio: solo se seguirá ofreciendo agregarla a mano */ }
  listeners.forEach((f) => f())
}

function parse(text: string): PhoneLink | undefined {
  try {
    const l = JSON.parse(text || 'null') as PhoneLink | null
    return l && (l.via === 'google' || l.via === 'iphone') && typeof l.id === 'string' ? l : undefined
  } catch {
    return undefined
  }
}

export const phoneLink = (businessId: string): PhoneLink | undefined => parse(raw(businessId))

export function setPhoneLink(businessId: string, link: PhoneLink | undefined): void {
  write(KEY(businessId), link ? JSON.stringify(link) : '')
}

// --- Lo que falta por mandar al calendario: queda anotado aunque se cierre la app o no haya señal ---

const PENDING = 'houselite-google-pendiente-'
/** `v` cambia con cada anotación. `ids`: las citas que faltan; vacío, solo conviene preguntar. `late`: el servidor dijo que quedó algo a medias. */
export type CalendarMark = { v: string; ids: string[]; late?: boolean }

function parseMark(text: string): CalendarMark | undefined {
  try {
    const m = JSON.parse(text || 'null') as CalendarMark | null
    return m && typeof m.v === 'string' && Array.isArray(m.ids) ? m : undefined
  } catch {
    return undefined
  }
}
export const calendarMark = (businessId: string): CalendarMark | undefined => parseMark(read(PENDING + businessId))

export function markCalendarDirty(businessId: string, ids: string[] = [], late = false): void {
  const old = calendarMark(businessId)
  write(PENDING + businessId, JSON.stringify({ v: crypto.randomUUID(), ids: [...new Set([...(old?.ids ?? []), ...ids])].slice(-500), ...((late || old?.late) && { late: true }) }))
}
export const clearCalendarMark = (businessId: string): void => write(PENDING + businessId, '')
/** Negocios con algo anotado. */
export const dirtyBusinesses = (): string[] =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(PENDING)).map((k) => k.slice(PENDING.length))

/** Las citas que faltan por mandar, al día aunque cambie en otra parte de la app. */
export function usePendingCalendar(businessId: string): { ids: string[]; some: boolean } {
  const m = parseMark(useSyncExternalStore(subscribe, () => read(PENDING + businessId)))
  return { ids: m?.ids ?? [], some: !!m && (m.ids.length > 0 || !!m.late) }
}

// --- Qué opciones automáticas contestó la nube que ya se pueden usar ---

const READY = (businessId: string) => `houselite-calendario-listo-${businessId}`
export function noteReady(businessId: string, via: Via, ready: boolean): void {
  const now = read(READY(businessId)).split(',').filter((v) => v && v !== via)
  write(READY(businessId), [...now, ...(ready ? [via] : [])].sort().join(','))
}
/** ¿Hay una forma automática para este teléfono? Sin saberlo, no: es mejor no ofrecer lo que quizá no se puede. En computadora basta cualquiera. */
export function useAutoReady(businessId: string, device: Via | undefined): boolean {
  const list = useSyncExternalStore(subscribe, () => read(READY(businessId))).split(',').filter(Boolean)
  return device ? list.includes(device) : list.length > 0
}

/** ¿El calendario de este teléfono se está poniendo al día solo? */
export function linkWorks(l: PhoneLink | undefined, now = Date.now()): boolean {
  if (!l || l.bad || !l.seen) return false
  return now - Date.parse(l.seen) < FRESH_DAYS[l.via] * 86_400_000
}

/** El servidor manda las citas de aquí a 12 meses (0023 y 0024); una más lejana llega cuando falte un año. */
const lastDay = (today: string) => `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`

/**
 * ¿Esta cita llega sola al calendario de este teléfono? En iPhone, una de hoy o de mañana no se da por hecha:
 * el teléfono puede tardar horas en leer los cambios.
 */
export function arrivesAlone(l: PhoneLink | undefined, date: string, timeZone: string, now = Date.now()): boolean {
  if (!linkWorks(l, now)) return false
  const today = dayKey(now, timeZone)
  return date <= lastDay(today) && (l!.via === 'google' || date > addDays(today, 1))
}

/** La conexión de este teléfono, al día aunque cambie en otra parte de la app. */
export function usePhoneLink(businessId: string): PhoneLink | undefined {
  return parse(useSyncExternalStore(subscribe, () => raw(businessId)))
}

/** Qué teléfono es, por lo que dice el navegador. En una computadora no se sabe. */
export function detectPhone(nav: { userAgent: string; platform?: string; maxTouchPoints?: number } = navigator): Via | undefined {
  if (/iPhone|iPad|iPod/i.test(nav.userAgent) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)) return 'iphone'
  return /Android/i.test(nav.userAgent) ? 'google' : undefined
}
