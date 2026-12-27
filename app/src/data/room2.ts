// Más del plano del cuarto: contactos y salidas, escuadra y desplome, acomodo automático, opciones A/B,
// hoja para el instalador y el 3D empacado para el link del cliente.
import type { Box } from './design'
import { corners, FIXTURE_NAME, foot, freeSpot, newItem, obsItems, rectOf, rOverlap, roomWarnings, wallName, wallsOf, type Fixture, type RoomItem, type RoomState, type Rot, type Wall } from './room'

const cm = (mm: number) => Math.round(mm / 10)
const uid = () => crypto.randomUUID()

// ---------- Contactos y salidas ----------

/** Qué tanto toca un mueble una pared: distancia a ella y de dónde a dónde la cubre (a lo largo). */
function onWall(w: Wall, it: RoomItem): { dist: number; t0: number; t1: number } {
  const r = rectOf(it)
  const pts: [number, number][] = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]
  const n = pts.map(([x, z]) => (x - w.ax) * w.nx + (z - w.az) * w.nz)
  const t = pts.map(([x, z]) => (x - w.ax) * w.dx + (z - w.az) * w.dz)
  return { dist: Math.min(...n), t0: Math.min(...t), t1: Math.max(...t) }
}
const covers = (w: Wall, it: RoomItem, pos: number, y: number) => { const o = onWall(w, it); return o.dist > -10 && o.dist < 60 && pos > o.t0 + 20 && pos < o.t1 - 20 && y > it.y && y < it.y + it.h }
const WET = new Set(['bano', 'lavabo', 'excusado', 'lavadora', 'cocina', 'cocina_inf'])

export function fixtureWarnings(r: RoomState): string[] {
  const out: string[] = []
  const ws = wallsOf(r)
  const fx = r.fixtures ?? []
  for (const f of fx) {
    const w = ws[f.wall]
    if (!w) continue
    if (f.pos < 0 || f.pos > w.len) { out.push(`El ${FIXTURE_NAME[f.kind].toLowerCase()} quedó fuera de la ${wallName(r, f.wall).toLowerCase()}.`); continue }
    for (const it of r.items) {
      if (!covers(w, it, f.pos, f.y)) continue
      if (f.kind === 'contacto' || f.kind === 'apagador') out.push(`${it.name} tapa el ${FIXTURE_NAME[f.kind].toLowerCase()} de la ${wallName(r, f.wall).toLowerCase()} (a ${cm(f.y)} cm del piso)${it.mine ? ': hazle la perforación o recórrelo' : ''}.`)
      else if (!WET.has(it.ref)) out.push(`${it.name} queda encima de la ${FIXTURE_NAME[f.kind].toLowerCase()}: no se va a poder conectar ni dar servicio.`)
    }
  }
  // Muebles de baño, lavabo, excusado y lavadora: que queden sobre su salida de agua.
  const water = fx.filter((f) => f.kind === 'agua' || f.kind === 'desague')
  if (water.length) for (const it of r.items.filter((x) => ['bano', 'lavabo', 'excusado', 'lavadora'].includes(x.ref))) {
    let best = Infinity
    for (const f of water) {
      const w = ws[f.wall]
      if (!w) continue
      const o = onWall(w, it)
      if (o.dist > 300) continue
      best = Math.min(best, f.pos < o.t0 ? o.t0 - f.pos : f.pos > o.t1 ? f.pos - o.t1 : 0)
    }
    if (best === Infinity) out.push(`${it.name} no está en la pared de la salida de agua.`)
    else if (best > 0) out.push(`${it.name} queda a ${cm(best)} cm de la salida de agua: recórrelo o hay que mover la tubería.`)
  }
  // Estufa cerca del gas.
  const gas = fx.filter((f) => f.kind === 'gas')
  for (const it of r.items.filter((x) => x.ref === 'estufa')) {
    if (!gas.length) continue
    const c = { x: rectOf(it).x0 + foot(it).fw / 2, z: rectOf(it).z0 + foot(it).fd / 2 }
    const d = Math.min(...gas.map((f) => { const w = ws[f.wall]; return w ? Math.hypot(w.ax + w.dx * f.pos - c.x, w.az + w.dz * f.pos - c.z) : Infinity }))
    if (d > 900) out.push(`La estufa queda a ${cm(d)} cm de la toma de gas.`)
  }
  return out
}

export const newFixture = (kind: Fixture['kind'], wall = 0, pos = 500): Fixture => ({ id: uid(), kind, wall, pos, y: ({ contacto: 300, apagador: 1200, agua: 550, desague: 450, gas: 600 } as const)[kind] })

// ---------- Escuadra y desplome ----------

/** Fuera de escuadra con las dos diagonales: cuánto se corre la pared de enfrente (mm). */
export function squareness(r: RoomState): { diff: number; shift: number } | null {
  const d1 = r.diag1 ?? 0, d2 = r.diag2 ?? 0
  if (r.forma !== 'rect' || d1 <= 0 || d2 <= 0) return null
  return { diff: Math.round(Math.abs(d1 - d2)), shift: Math.round(Math.abs(d1 * d1 - d2 * d2) / (4 * r.largo)) }
}
/** Diagonal que tendría si estuviera a escuadra. */
export const idealDiagonal = (r: RoomState) => Math.round(Math.hypot(r.largo, r.ancho))

export function squareWarnings(r: RoomState): string[] {
  const out: string[] = []
  const sq = squareness(r)
  if (sq && sq.shift >= 5) out.push(`El cuarto está fuera de escuadra: las diagonales difieren ${cm(sq.diff)} cm y la pared de enfrente se corre unos ${sq.shift} mm. A los muebles de pared a pared déjales ${sq.shift} mm de relleno o ajuste.`)
  const ws = wallsOf(r)
  for (const [k, mm] of Object.entries(r.plomo ?? {})) {
    const w = ws[Number(k)]
    if (!w || !(mm >= 5)) continue
    const tall = r.items.filter((it) => it.mine && it.h >= 1500 && onWall(w, it).dist < 60 && onWall(w, it).dist > -10)
    out.push(tall.length ? `La ${wallName(r, w.i).toLowerCase()} tiene ${mm} mm de desplome: a ${tall.map((t) => t.name).join(', ')} déjale ${mm} mm de holgura atrás o un relleno para que quede a plomo.` : `La ${wallName(r, w.i).toLowerCase()} tiene ${mm} mm de desplome.`)
  }
  return out
}

/** Todos los avisos del cuarto juntos. */
export const allWarnings = (r: RoomState) => [...new Set([...roomWarnings(r), ...fixtureWarnings(r), ...squareWarnings(r)])]

// ---------- Acomodo automático ----------

export const ARRANGE_PRESETS: { key: string; name: string; refs: string[] }[] = [
  { key: 'rec', name: 'Recámara principal', refs: ['cama_queen', 'buro', 'buro', 'closet', 'tv', 'tele'] },
  { key: 'rec_mat', name: 'Recámara matrimonial', refs: ['cama_mat', 'buro', 'buro', 'closet'] },
  { key: 'nino', name: 'Recámara de niño', refs: ['cama_ind', 'buro', 'closet', 'escritorio_m', 'silla'] },
  { key: 'sala', name: 'Sala', refs: ['sofa', 'sillon', 'mesa_centro', 'tv', 'tele'] },
  { key: 'comedor', name: 'Comedor', refs: ['comedor6', 'librero'] },
  { key: 'cocina', name: 'Cocina', refs: ['cocina_inf', 'cocina_sup', 'refri'] },
  { key: 'estudio', name: 'Estudio', refs: ['escritorio_m', 'silla', 'librero', 'sillon'] },
]
const MAIN = ['cama_king', 'cama_queen', 'cama_mat', 'cama_ind', 'sofa', 'sofa2', 'comedor6', 'comedor4', 'cocina_inf', 'escritorio_m', 'escritorio']
const LAST = ['buro', 'tele', 'silla', 'mesa_centro', 'cocina_sup']
const OPP: Record<Rot, Rot> = { 0: 180, 180: 0, 90: 270, 270: 90 }
const PERP: Record<Rot, Rot> = { 0: 270, 270: 0, 90: 180, 180: 90 }
const FRONT: Record<Rot, [number, number]> = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] }
const SIDES: Rot[] = [0, 270, 90, 180]
const orderFrom = (first: Rot): Rot[] => [first, ...SIDES.filter((s) => s !== first)]

/** Pone un mueble delante de otro (mesa de centro frente al sofá, silla frente al escritorio). */
function inFront(room: RoomState, base: RoomItem, it: RoomItem, gap: number, face: 'same' | 'opp'): RoomItem | null {
  const rot = face === 'same' ? base.rot : OPP[base.rot]
  const n = { ...it, rot }
  const b = rectOf(base), f = foot(n), [fx, fz] = FRONT[base.rot]
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
  const reach = (fx ? (b.x1 - b.x0) : (b.z1 - b.z0)) / 2 + gap + (fx ? f.fw : f.fd) / 2
  const x = Math.round(cx + fx * reach - f.fw / 2), z = Math.round(cz + fz * reach - f.fd / 2)
  const p = { ...n, x, z }
  const r = rectOf(p)
  if (r.x0 < 0 || r.z0 < 0 || r.x1 > room.largo || r.z1 > room.ancho) return null
  if ([...room.items, ...obsItems(room)].some((o) => o.id !== p.id && rOverlap(rectOf(o), r) && o.y < p.y + p.h && p.y < o.y + o.h)) return null
  return p
}

const touching = (a: RoomItem, b: RoomItem) => { const A = rectOf(a), B = rectOf(b); const xo = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), zo = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0); return (xo >= -5 && xo <= 5 && zo > 0) || (zo >= -5 && zo <= 5 && xo > 0) }

/** Varias formas de acomodar los mismos muebles; las primeras son las que menos avisos dejan. */
export function arrangeOptions(room: RoomState, refs: string[], keep: RoomItem[] = [], n = 3): RoomItem[][] {
  const specs = refs.map((ref, i) => keep[i] ?? newItem(ref, { ...room, items: [] }))
  const sorted = specs.map((it, i) => ({ it, i })).sort((a, b) => {
    const rank = (x: RoomItem) => (MAIN.includes(x.ref) ? 0 : LAST.includes(x.ref) ? 2 : 1)
    return rank(a.it) - rank(b.it) || b.it.w * b.it.d - a.it.w * a.it.d
  })
  const results: { items: RoomItem[]; score: number; key: string }[] = []
  for (const start of SIDES) for (const flip of [false, true]) {
    let cur: RoomState = { ...room, items: [] }
    let main: RoomItem | undefined, tv: RoomItem | undefined, desk: RoomItem | undefined
    for (const { it } of sorted) {
      const base: RoomItem = { ...it, id: it.id, rot: 0 }
      let placed: RoomItem | null = null
      if (it.ref === 'tele' && tv) {
        const r = rectOf(tv), f = foot({ ...base, rot: tv.rot })
        placed = { ...base, rot: tv.rot, x: Math.round((r.x0 + r.x1 - f.fw) / 2), z: Math.round((r.z0 + r.z1 - f.fd) / 2), y: Math.max(base.y, tv.y + tv.h + 300) }
        // La tele va pegada a la pared, no al frente del mueble.
        const [fx, fz] = FRONT[tv.rot]
        if (fz === 1) placed.z = r.z0
        if (fz === -1) placed.z = r.z1 - f.fd
        if (fx === 1) placed.x = r.x0
        if (fx === -1) placed.x = r.x1 - f.fw
      } else if (it.ref === 'mesa_centro' && main) placed = inFront(cur, main, base, 450, 'same')
      else if (it.ref === 'silla' && desk) placed = inFront(cur, desk, base, 50, 'opp')
      if (!placed) {
        const first = MAIN.includes(it.ref) && !main ? start : it.ref === 'tv' && main ? OPP[main.rot] : it.ref === 'buro' && main ? main.rot : main ? (flip ? OPP[main.rot] : PERP[main.rot]) : flip ? OPP[start] : start
        placed = { ...base, ...freeSpot(cur, base, orderFrom(first)) }
      }
      cur = { ...cur, items: [...cur.items, placed] }
      if (MAIN.includes(it.ref) && !main) main = placed
      if (it.ref === 'tv') tv = placed
      if (it.ref === 'escritorio_m' || it.ref === 'escritorio') desk = placed
    }
    const items = specs.map((s) => cur.items.find((x) => x.id === s.id)!).filter(Boolean)
    const key = items.map((x) => `${x.x},${x.z},${x.rot}`).join('|')
    if (results.some((r) => r.key === key)) continue
    // Burós que no quedaron junto a la cama cuentan como aviso.
    const bed = items.find((x) => x.ref.startsWith('cama'))
    const lonely = bed ? items.filter((x) => x.ref === 'buro' && !touching(x, bed)).length : 0
    results.push({ items, key, score: allWarnings({ ...room, items }).length + lonely })
  }
  return results.sort((a, b) => a.score - b.score).slice(0, n).map((r) => r.items)
}

// ---------- Opciones A, B… ----------

const LETTERS = 'ABCDEFGH'
export const activeName = (r: RoomState) => r.active ?? 'Opción A'
export const variantsOf = (r: RoomState) => [{ id: 'actual', name: activeName(r), items: r.items }, ...(r.variants ?? [])]
/** Otra propuesta: empieza como copia de la que se ve. */
export function addVariant(r: RoomState): RoomState {
  const used = new Set(variantsOf(r).map((v) => v.name))
  const name = `Opción ${[...LETTERS].find((l) => !used.has(`Opción ${l}`)) ?? used.size + 1}`
  return { ...r, active: name, items: r.items.map((it) => ({ ...it, id: uid(), lineId: undefined })), variants: [...(r.variants ?? []), { id: uid(), name: activeName(r), items: r.items }] }
}
export function switchVariant(r: RoomState, name: string): RoomState {
  const target = (r.variants ?? []).find((v) => v.name === name)
  if (!target) return r
  return { ...r, active: target.name, items: target.items, variants: [...(r.variants ?? []).filter((v) => v.id !== target.id), { id: uid(), name: activeName(r), items: r.items }].sort((a, b) => a.name.localeCompare(b.name)) }
}
export function removeVariant(r: RoomState): RoomState {
  const rest = r.variants ?? []
  if (!rest.length) return r
  const [next, ...others] = rest
  return { ...r, active: next.name, items: next.items, variants: others.length ? others : undefined }
}

// ---------- Dibujo como texto (hoja del instalador, comparación, casa completa) ----------

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const T = 100

/** El cuarto dibujado desde arriba, como SVG (en mm). `cotas` agrega medidas; `num` numera los muebles. */
export function planSvgInner(r: RoomState, o: { cotas?: boolean; num?: boolean; furn?: string } = {}): string {
  const fs = Math.max(r.largo, r.ancho) / 32
  const ws = wallsOf(r)
  const parts: string[] = []
  parts.push(`<polygon points="${corners(r).map((p) => p.join(',')).join(' ')}" fill="#f7f5ef"/>`)
  for (const w of ws) {
    const p = (t: number, off: number) => `${w.ax + w.dx * t - w.nx * off},${w.az + w.dz * t - w.nz * off}`
    parts.push(`<polygon points="${[p(-T, 0), p(w.len + T, 0), p(w.len + T, T), p(-T, T)].join(' ')}" fill="#3b3a37"/>`)
    if (o.cotas !== false) parts.push(`<text x="${w.ax + (w.dx * w.len) / 2 - w.nx * 260}" y="${w.az + (w.dz * w.len) / 2 - w.nz * 260}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#555">${(w.len / 1000).toFixed(2)} m</text>`)
  }
  for (const ob of r.obstacles ?? []) parts.push(`<rect x="${ob.x}" y="${ob.z}" width="${ob.w}" height="${ob.d}" fill="${ob.kind === 'columna' ? '#3b3a37' : 'none'}" stroke="#3b3a37" stroke-width="20" stroke-dasharray="${ob.kind === 'columna' ? '' : '60 40'}"/>`)
  for (const op of r.openings) {
    const w = ws[op.wall]
    if (!w) continue
    const ax = w.ax + w.dx * op.pos, az = w.az + w.dz * op.pos, bx = ax + w.dx * op.ancho, bz = az + w.dz * op.ancho
    const g = (c: string, sw: number) => `<line x1="${ax - (w.nx * T) / 2}" y1="${az - (w.nz * T) / 2}" x2="${bx - (w.nx * T) / 2}" y2="${bz - (w.nz * T) / 2}" stroke="${c}" stroke-width="${sw}"/>`
    if (op.kind === 'ventana') { parts.push(g('#fff', T + 4), g('#5f8fb3', 30)); continue }
    const out = op.swing === 'out', s0 = out ? -T : 0
    const [hx, hz, ox, oz] = op.hinge === 'b' ? [bx, bz, ax, az] : [ax, az, bx, bz]
    const Hx = hx + w.nx * s0, Hz = hz + w.nz * s0, Ox = ox + w.nx * s0, Oz = oz + w.nz * s0
    const lx = Hx + w.nx * op.ancho * (out ? -1 : 1), lz = Hz + w.nz * op.ancho * (out ? -1 : 1)
    const sweep = (lx - Hx) * (Oz - Hz) - (lz - Hz) * (Ox - Hx) > 0 ? 1 : 0
    parts.push(g('#fff', T + 4), `<line x1="${Hx}" y1="${Hz}" x2="${lx}" y2="${lz}" stroke="#8a5a36" stroke-width="30"/>`, `<path d="M ${lx} ${lz} A ${op.ancho} ${op.ancho} 0 0 ${sweep} ${Ox} ${Oz}" fill="none" stroke="#8a5a36" stroke-width="12" stroke-dasharray="40 30"/>`)
  }
  r.items.forEach((it, i) => {
    const { fw, fd } = foot(it)
    parts.push(`<rect x="${it.x}" y="${it.z}" width="${fw}" height="${fd}" fill="${it.mine ? (o.furn ?? '#c49a6c') : '#d9d5cc'}" fill-opacity="${it.y > 300 ? 0.45 : 0.85}" stroke="#55524c" stroke-width="15"${it.y > 300 ? ' stroke-dasharray="60 40"' : ''}/>`)
    const label = o.num ? String(i + 1) : esc(it.name.length > 16 ? `${it.name.slice(0, 15)}…` : it.name)
    parts.push(`<text x="${it.x + fw / 2}" y="${it.z + fd / 2}" font-size="${Math.max(60, Math.min(o.num ? fs * 1.3 : fs, Math.min(fw, fd) / (o.num ? 1.6 : 3)))}" text-anchor="middle" dominant-baseline="middle" fill="#222" font-weight="${o.num ? 700 : 400}">${label}</text>`)
  })
  for (const f of r.fixtures ?? []) {
    const w = ws[f.wall]
    if (!w) continue
    const x = w.ax + w.dx * f.pos + w.nx * 60, z = w.az + w.dz * f.pos + w.nz * 60
    const c = f.kind === 'agua' ? '#2f7fd1' : f.kind === 'desague' ? '#6b5b3e' : f.kind === 'gas' ? '#e0832b' : '#d13b3b'
    parts.push(`<circle cx="${x}" cy="${z}" r="55" fill="#fff" stroke="${c}" stroke-width="22"/><text x="${x}" y="${z}" font-size="70" text-anchor="middle" dominant-baseline="central" fill="${c}" font-weight="700">${f.kind === 'contacto' ? 'C' : f.kind === 'apagador' ? 'A' : f.kind === 'agua' ? 'H' : f.kind === 'desague' ? 'D' : 'G'}</text>`)
  }
  return parts.join('')
}
export function planSvg(r: RoomState, o: { cotas?: boolean; num?: boolean; furn?: string; width?: number } = {}): string {
  const pad = 500
  const vb = `${-pad} ${-pad} ${r.largo + pad * 2} ${r.ancho + pad * 2}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${o.width ? ` width="${o.width}" height="${Math.round((o.width * (r.ancho + pad * 2)) / (r.largo + pad * 2))}"` : ''}>${planSvgInner(r, o)}</svg>`
}

const FACING: Record<Rot, string> = { 0: 'hacia abajo del plano', 90: 'hacia la izquierda', 180: 'hacia arriba del plano', 270: 'hacia la derecha' }

/** Hoja para el instalador: plano numerado, cada mueble con su lugar exacto, puertas y contactos. */
export function installerHtml(r: RoomState, business: string, customer = ''): string {
  const rows = r.items.map((it, i) => {
    const b = rectOf(it)
    return `<tr><td><b>${i + 1}</b></td><td>${esc(it.name)}${it.mine ? '' : ' <small>(del cliente)</small>'}</td><td>${it.w} × ${it.h} × ${it.d}</td><td>${Math.round(b.x0)} de la izq. · ${Math.round(b.z0)} de arriba${it.y ? ` · a ${it.y} del piso` : ''}</td><td>${FACING[it.rot]}</td></tr>`
  }).join('')
  const doors = r.openings.map((o) => `<li>${o.kind === 'puerta' ? 'Puerta' : 'Ventana'} en la ${esc(wallName(r, o.wall).toLowerCase())}: a ${o.pos} mm de la esquina, ${o.ancho} × ${o.alto}${o.kind === 'ventana' ? `, a ${o.sill} del piso` : `, abre hacia ${o.swing === 'out' ? 'afuera' : 'adentro'}, bisagras a la ${o.hinge === 'b' ? 'derecha' : 'izquierda'}`}</li>`).join('')
  const fx = (r.fixtures ?? []).map((f) => `<li>${FIXTURE_NAME[f.kind]} en la ${esc(wallName(r, f.wall).toLowerCase())}: a ${f.pos} mm de la esquina y ${f.y} mm del piso</li>`).join('')
  const obs = (r.obstacles ?? []).map((o) => `<li>${o.kind === 'columna' ? 'Columna' : o.kind === 'viga' ? 'Viga' : 'Bajada de plafón'}: ${o.w} × ${o.d} mm, a ${o.x} de la izq. y ${o.z} de arriba${o.kind !== 'columna' ? `, de ${o.y} a ${o.y + o.h} mm de alto` : ''}</li>`).join('')
  const sq = squareness(r)
  const notes = [...squareWarnings(r), ...fixtureWarnings(r)].map((w) => `<li>${esc(w)}</li>`).join('')
  return `<style>body{font:13px system-ui,sans-serif;margin:16px}h1{font-size:18px;margin:0}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}svg{width:100%;max-height:520px}ul{margin:4px 0 8px;padding-left:18px}</style>
<p>${esc(business)}${customer ? ` · Cliente: ${esc(customer)}` : ''} · Medidas por dentro: ${r.largo} × ${r.ancho} mm, alto ${r.alto} mm${sq ? ` · Diagonales ${r.diag1} y ${r.diag2} mm` : ''}. Todo en milímetros.</p>
${planSvg(r, { num: true })}
<table><thead><tr><th>#</th><th>Mueble</th><th>Ancho × alto × fondo</th><th>Dónde va (desde las paredes)</th><th>Frente</th></tr></thead><tbody>${rows}</tbody></table>
${doors ? `<b>Puertas y ventanas</b><ul>${doors}</ul>` : ''}${fx ? `<b>Contactos y salidas</b><ul>${fx}</ul>` : ''}${obs ? `<b>Columnas y vigas</b><ul>${obs}</ul>` : ''}${notes ? `<b>Ojo</b><ul>${notes}</ul>` : ''}
<p><small>«De la izq.» es desde la pared izquierda del plano y «de arriba» desde la pared de arriba, hasta la orilla del mueble.</small></p>`
}

// ---------- 3D empacado (para el link del cliente) ----------

const ROLES: Box['role'][] = ['casco', 'fondo', 'frente', 'repisa', 'tubo', 'zoclo', 'cubierta', 'aparato', 'tarja', 'parrilla', 'pared', 'piso', 'vidrio', 'ref', 'colchon', 'tela', 'madera']
const FACES = ['+z', '-z', '+x', '-x'] as const
export type Packed = number[][]
/** Cajas en números redondos y cortos: [rol, x, y, z, w, h, d, cara, bisagra(1=der), cajón] y, solo en la hoja corrediza, cuánto se recorre. */
/** Los colores distintos al del mueble, en el orden en que van en el paquete. */
export const tonosDe = (boxes: Box[]): string[] => [...new Set(boxes.flatMap((b) => [b.tono?.hex, b.caja?.tono?.hex]).filter((x): x is string => !!x))]
/** De la 10 en adelante: lo que se recorre (0 = no es corrediza), su color, sus bisagras y la caja del cajón (dónde va, ancho, alto, largo y color). */
export function packBoxes(boxes: Box[], tonos: string[] = tonosDe(boxes)): Packed {
  // Lo que va pegado a una puerta no se manda: al abrirla se quedaría en el aire.
  return boxes.filter((b) => !b.acc?.pega).map((b) => {
    const k = b.caja, mas = k || b.bis || b.tono ? [Math.round(b.corre ?? 0), b.tono ? tonos.indexOf(b.tono.hex) : -1, b.bis?.n ?? 0, ...(k ? [k.x, k.y, k.w, k.h, k.l].map(Math.round).concat(k.tono ? tonos.indexOf(k.tono.hex) : -1) : [])] : b.corre != null ? [Math.round(b.corre)] : []
    return [ROLES.indexOf(b.role), Math.round(b.x), Math.round(b.y), Math.round(b.z), Math.round(b.w), Math.round(b.h), Math.round(b.d), b.face ? FACES.indexOf(b.face) : -1, b.hinge === 'r' ? 1 : 0, b.drawer ? 1 : 0, ...mas]
  })
}
export function unpackBoxes(p: Packed, tonos: string[] = []): Box[] {
  const tono = (i?: number) => (i != null && tonos[i] ? { tono: { n: '', hex: tonos[i] } } : {})
  return p.map(([r, x, y, z, w, h, d, f, hi, dr, co, to, bi, ...k]) => ({ name: '', role: ROLES[r] ?? 'casco', x, y, z, w, h, d, ...(f >= 0 && { face: FACES[f] }), ...(hi && { hinge: 'r' as const }), ...(dr && { drawer: true }), ...(co && { corre: co }), ...tono(to), ...(bi && { bis: { n: bi } }), ...(k.length >= 5 && { caja: { x: k[0], y: k[1], w: k[2], h: k[3], l: k[4], corr: k[4], ...tono(k[5]) } }) }))
}

