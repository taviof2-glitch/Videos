// ¿Cabe en la camioneta? Cada mueble se acomoda en la orientación que menos piso ocupa sin pasar el alto de la caja;
// los viajes se arman llenando el piso (con margen) y sin pasar la carga.
export type Truck = { l: number; a: number; h: number; kg: number }
export type Load = { id: string; name: string; l: number; a: number; h: number; kg: number }
export type Placed = Load & { foot: number; dims: [number, number, number]; ok: boolean; why?: string }

export const DEFAULT_TRUCK: Truck = { l: 2400, a: 1500, h: 1200, kg: 1000 }

/** Mejor manera de subir un mueble: la que ocupa menos piso y cabe en la caja (parado, acostado o de lado). */
export function fitOne(t: Truck, x: Load): Placed {
  const d = [x.l, x.a, x.h]
  const orients: [number, number, number][] = [[d[0], d[1], d[2]], [d[1], d[0], d[2]], [d[0], d[2], d[1]], [d[2], d[0], d[1]], [d[1], d[2], d[0]], [d[2], d[1], d[0]]]
  // Un mueble que sobresale hasta 60 cm de la caja con la puerta abierta todavía se puede llevar amarrado.
  const ok = orients.filter(([l, a, h]) => l <= t.l + 600 && a <= t.a && h <= t.h + 400)
  if (!ok.length) return { ...x, foot: 0, dims: [x.l, x.a, x.h], ok: false, why: 'No cabe ni acostado: va desarmado o en otro vehículo' }
  const best = ok.sort((p, q) => p[0] * p[1] - q[0] * q[1] || (p[0] <= t.l ? 0 : 1) - (q[0] <= t.l ? 0 : 1))[0]
  return { ...x, foot: best[0] * best[1], dims: best, ok: true, ...(best[0] > t.l && { why: `Sobresale ${Math.round((best[0] - t.l) / 10)} cm: llévalo con la puerta abierta y bien amarrado` }), ...(best[2] > t.h && { why: 'Va más alto que la caja: amárralo bien' }) }
}

export function planTrips(t: Truck, loads: Load[]): { trips: Placed[][]; noFit: Placed[] } {
  const floor = t.l * t.a * 0.85 // no se aprovecha todo el piso
  const placed = loads.map((x) => fitOne(t, x))
  const noFit = placed.filter((p) => !p.ok)
  const trips: { items: Placed[]; foot: number; kg: number }[] = []
  for (const p of placed.filter((x) => x.ok).sort((a, b) => b.foot - a.foot)) {
    const trip = trips.find((tr) => tr.foot + p.foot <= floor && tr.kg + p.kg <= t.kg)
    if (trip) { trip.items.push(p); trip.foot += p.foot; trip.kg += p.kg }
    else trips.push({ items: [p], foot: p.foot, kg: p.kg })
  }
  return { trips: trips.map((x) => x.items), noFit }
}
