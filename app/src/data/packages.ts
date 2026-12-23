// Paquetes (varios muebles de un jalón, con un descuento) y electrodomésticos como renglón aparte de la cotización.
import { DEFAULT_FORM, lineOf, type JobOverrides, type JobType, type Mat, type QLine, type QuoterConfig, type QuoterForm } from './quoter'

export type Package = { key: string; name: string; hint: string; off: number; items: { type: string; q: number }[] }

export const PACKAGES: Package[] = [
  { key: 'cocina', name: 'Cocina completa', hint: '3 m de bajos + 3 m de alacenas', off: 5, items: [{ type: 'cocina_inf', q: 3 }, { type: 'cocina_sup', q: 3 }] },
  { key: 'recamara', name: 'Recámara', hint: '2 m de closet + 1.5 m de mueble de TV', off: 5, items: [{ type: 'closet', q: 2 }, { type: 'tv', q: 1.5 }] },
  { key: 'casa', name: 'Casa', hint: 'cocina completa + 2 closets de 2 m', off: 8, items: [{ type: 'cocina_inf', q: 3 }, { type: 'cocina_sup', q: 3 }, { type: 'closet', q: 4 }] },
]

/** Los renglones de un paquete, ya con su descuento (redondeado a pesos). Solo entran los muebles que existen en «Mis costos». */
export function packageLines(cfg: QuoterConfig, types: Record<string, JobType>, pk: Package, mats: Mat[] = [], over?: JobOverrides): QLine[] {
  return pk.items
    .filter((i) => types[i.type])
    .map((i) => {
      const form: QuoterForm = { ...DEFAULT_FORM, type: i.type, q: i.q, tv: 3, ...(i.type === 'cocina_sup' && { conBajos: true }) }
      const l = lineOf(cfg, types, form, mats, over)
      const priceCents = Math.round((l.priceCents * (100 - pk.off)) / 10000) * 100
      return { ...l, priceCents, detail: [l.detail, `paquete «${pk.name}», ${pk.off}% menos`].filter(Boolean).join(', ') }
    })
}

export const APPLIANCES = ['Estufa / parrilla', 'Campana', 'Horno', 'Tarja', 'Refrigerador', 'Microondas', 'Lavavajillas']

/** Un electrodoméstico como renglón de la cotización: se cobra tal cual, sin horas de taller. */
export function applianceLine(name: string, priceCents: number, costCents: number): QLine {
  return { name: `${name.trim()} (electrodoméstico)`, detail: 'opcional: se puede quitar sin mover lo demás', q: 1, u: 'piezas', priceCents, costCents: Math.min(costCents || priceCents, priceCents), materialCents: Math.min(costCents || priceCents, priceCents), hours: 0, form: { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false } }
}
