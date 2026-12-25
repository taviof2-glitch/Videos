// Llevar algo de un lado a otro en el editor 3D: qué se levanta, sobre qué lugar está el dedo y cómo se dice. Las reglas de dónde cabe están en data/designMove.
import { acomodoDe, type BaseState } from '../data/bases'
import type { BoxRef, DesignLayout } from '../data/design'
import type { Holgura } from '../data/designEdit'
import { cajasDe, lugarEn, lugares, mueve, noCaben, tomasDe, type Caja3D, type LugarMover, type Toma, type Zona } from '../data/designMove'
import { cmTexto } from '../data/medida'
import type { Apunta, Soltar } from './Design3D'
import type { Elegido } from './PiezaSheet'

/** Lo que se trae y desde dónde se levantó (mm, en su propia profundidad). */
export type Lleva = { t: Toma; label: string; caja: Caja3D; desde?: { x: number; y: number } }
/** Sobre qué está el dedo: un lugar donde sí cabe, uno donde no (y por qué) o nada. */
export type Destino = { l?: LugarMover; no?: string }

/** Las piezas sueltas y las otras cajas no van en un espacio: se dejan donde sea que no estorben. */
export const vaSuelto = (t: Toma): boolean => t.t === 'cuerpo' || (t.t === 'pieza' && t.ref.part === 'libre')
const junta = (cs: Caja3D[]): Caja3D => { const x = Math.min(...cs.map((c) => c.x)), y = Math.min(...cs.map((c) => c.y)), z = Math.min(...cs.map((c) => c.z)); return { x, y, z, w: Math.max(...cs.map((c) => c.x + c.w)) - x, h: Math.max(...cs.map((c) => c.y + c.h)) - y, d: Math.max(...cs.map((c) => c.z + c.d)) - z } }

/** Lo que se levanta al dejar presionado: la pieza tocada o, en un hueco, lo que lleva; si está vacío, su columna o su nivel. */
export const queSeToma = (base: BaseState, x: { ref: BoxRef } | { id: string; cuerpo?: string }): { t: Toma; label: string } | undefined => tomasDe(base, x)[0]

/** Las cajas de lo que se levanta; una columna vacía no trae ninguna y va su hueco. */
export function loQueSube(base: BaseState, t: Toma, L: DesignLayout, D: number): (Caja3D & { ref?: BoxRef })[] {
  const cs = cajasDe(base, t, L)
  if (cs.length) return cs
  const id = t.t === 'pieza' ? t.ref.node : t.id, r = [...L.regions, ...L.adentro].find((q) => q.id === id)
  return r ? [{ x: r.x, y: r.y, w: r.w, h: r.h, z: 0, d: D }] : []
}

const lejos = (z: Zona, p: { x: number; y: number }) => Math.hypot(Math.max(z.x - p.x, 0, p.x - z.x - z.w), Math.max(z.y - p.y, 0, p.y - z.y - z.h))
/** Los lugares vistos desde el dedo: cada uno a la profundidad de su frente, así en tres cuartos se le atina a lo que se ve. */
const vistos = (ls: LugarMover[], a: Apunta, D: number, p: { x: number; y: number }): LugarMover[] => ls.map((l) => { const q = a.en(l.caja.z + l.caja.d) ?? a.en(D); return q ? { ...l, zonas: l.zonas.map((z) => ({ ...z, x: z.x + p.x - q.x, y: z.y + p.y - q.y })) } : l })

/** Qué hay bajo el dedo. Si no cae justo, se va al lugar más cercano (unos 36 px; menos si está sobre uno donde no cabe). */
export function destino(base: BaseState, { t, caja, desde }: Lleva, a: Apunta, D: number, holg?: Holgura, abierto = true): Destino {
  const p = a.en(D)
  if (!p) return {}
  if (vaSuelto(t)) {
    const q = a.en(caja.z + caja.d)
    if (!q || !desde) return {}
    // Un movimiento chico de lado no la levanta del piso ni la corre: solo cuenta hacia donde se jala.
    const dx = q.x - desde.x, dy = q.y - desde.y, x = caja.x + (Math.abs(dx) < 3 * a.mmPx + 20 ? 0 : dx), y = caja.y + (Math.abs(dy) < 6 * a.mmPx + 20 ? 0 : dy)
    if (Math.abs(x - caja.x) < 5 && Math.abs(y - caja.y) < 5) return {}
    let no = ''
    for (const punto of [{ x, y }, { x, y: caja.y }, { x: caja.x, y }]) {
      const r = mueve(base, t, 'punto', holg, punto)
      if (r.ok && r.base !== base) { const c = cajaEn(r.base, r.sel, holg); return c ? { l: { id: 'punto', label: Math.abs(c.x - caja.x) >= Math.abs(c.y - caja.y) ? `A ${cmTexto(Math.round(c.x))} cm de la izquierda` : `A ${cmTexto(Math.round(c.y))} cm del piso`, caja: c, zonas: [], base: r.base, avisos: r.avisos, sel: r.sel } } : {} }
      no ||= r.avisos[0] ?? ''
    }
    return { no }
  }
  const ls = vistos(lugares(base, t, holg), a, D, p), nos = noCaben(base, t, holg), o = { abierto, mide: { w: caja.w, h: caja.h } }, no = lugarEn(nos, p, o)?.razon
  let l = lugarEn(ls, p, o)
  const justo = !!l
  if (!l) {
    const cerca = ls.map((x) => ({ x, d: Math.min(...x.zonas.map((z) => lejos(z, p))) })).sort((x, y) => x.d - y.d)[0]
    if (cerca && cerca.d <= (no ? 14 : 36) * a.mmPx) l = cerca.x
  }
  if (!l) return { no }
  const l0 = lugares(base, t, holg).find((x) => x.id === l.id)!, parte = t.t === 'pieza' && t.ref.part
  // Una repisa queda a la altura del dedo, salvo cerca de donde queda pareja. Un tubo solo en su mismo espacio: en otro va arriba, donde se cuelga.
  const mismo = t.t === 'pieza' && l0.sel.t === 'pieza' && l0.sel.ref.node === t.ref.node && l0.sel.ref.cuerpo === t.ref.cuerpo, y = a.en(l0.caja.z + l0.caja.d)?.y
  if (justo && l0.rango && y != null && (parte === 'repisa' || parte === 'repisa_fija' || mismo) && Math.abs(y - l0.caja.y) > Math.max(30, 5 * a.mmPx)) {
    // Pegada a la tabla de arriba o de abajo no sirve de nada: se deja al menos un palmo chico.
    const [y0, y1] = l0.rango, r = mueve(base, t, l0.id, holg, { y: y1 - y0 > 200 ? Math.min(y1 - 80, Math.max(y0 + 80, y)) : y }), c = r.ok ? cajaEn(r.base, r.sel, holg) : undefined
    if (c) return { l: { ...l0, label: `${l0.label} · a ${cmTexto(Math.round(c.y))} cm del piso`, caja: c, base: r.base, avisos: r.avisos, sel: r.sel } }
  }
  return { l: l0 }
}
const cajaEn = (base: BaseState, t: Toma, holg?: Holgura): Caja3D | undefined => { const cs = cajasDe(base, t, acomodoDe(base, typeof holg === 'number' ? { holgCajon: holg } : holg)); return cs.length ? junta(cs) : undefined }

export const lleva = (t: Toma, label: string, cajas: Caja3D[], a?: Apunta): Lleva => { const caja = junta(cajas); return { t, label, caja, desde: a?.en(caja.z + caja.d) } }
/** Lo que se pinta en verde. */
export function soltarEn(base: BaseState, t: Toma, d: Destino | undefined, holg?: Holgura): Soltar {
  const ls = vaSuelto(t) ? [] : lugares(base, t, holg)
  // De frente y sin tocarse, para que se cuenten de un vistazo.
  return { zonas: ls.flatMap((l) => l.zonas.map((z) => ({ x: z.x + 8, y: z.y + 8, w: Math.max(4, z.w - 16), h: Math.max(4, z.h - 16), z: l.caja.z + l.caja.d - 2, d: 4 }))), on: d?.l?.caja, puertas: ls.some((l) => l.adentro) }
}
/** Cómo queda elegido en la pantalla lo que se movió. */
export function elegidoDe(base: BaseState, t: Toma, L: DesignLayout): Elegido | undefined {
  if (t.t === 'pieza') return { t: 'pieza', ref: t.ref }
  if (t.t === 'cuerpo') { const ref = cajasDe(base, t, L).find((b) => b.ref?.part === 'lateral')?.ref; return ref && { t: 'pieza', ref } }
  return [...L.regions, ...L.adentro].some((r) => r.id === t.id && r.cuerpo === t.cuerpo) ? { t: 'espacio', id: t.id, ...(t.cuerpo && { cuerpo: t.cuerpo }) } : undefined
}

// La pista de que las piezas se pueden llevar sale una sola vez en este teléfono.
const PISTA = 'houselite-pista-llevar3d'
export const faltaPista = (): boolean => { try { return !localStorage.getItem(PISTA) } catch { return false } }
export const vioPista = (): void => { try { localStorage.setItem(PISTA, '1') } catch { /* sin acceso */ } }
