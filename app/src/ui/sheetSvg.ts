// Dibujo de una hoja del despiece (SVG en texto, sirve igual en pantalla y en la hoja de imprimir): cada pieza con su
// letra y medida, los cantos pintados en la orilla que llevan, la ranura, las cazoletas, la veta y los retazos rayados.
// Ninguna pieza sale muda: si la letra no cabe adentro, va al margen con una línea que la señala.
import type { BPiece, Sheet } from '../data/bases'
import type { CutMaterial } from '../data/cutProject'
import type { Cut } from '../data/cutOptimizer'

/** Lo mínimo para dibujar una hoja: sirve el plan de la lista de cortes y también el acomodo del Cotizador. */
export type SheetDraw = { material: Pick<CutMaterial, 'id' | 'l' | 'a' | 'veta'>; pieces: (Pick<BPiece, 'n' | 'e' | 'ranura'> & { /** Cazoletas de bisagra. */ caz?: number })[]; layout: { sheets: Sheet[] } }
export type SvgOpts = {
  /** Pieza resaltada (índice de la lista). */ sel?: number
  fmt?: (mm: number) => string
  /** La hoja de pie, con su largo hacia abajo: en el teléfono todo sale más grande. */ parada?: boolean
  /** Letra más chica que se lee, en mm del dibujo. Lo que no cabe a ese tamaño se señala desde el margen. */ min?: number
  /** Un corte de la sierra resaltado y las piezas (lugares en la hoja) que salen de él. */ corte?: { linea?: Cut; n: number; piezas: number[] }
  /** Esta hoja ya se cortó. */ cortada?: boolean
}

const EDGE: Record<string, string> = { D: '#1f8a4c', G: '#d2691e' }
/** Un tono suave por pieza, para distinguirlas de un vistazo (se imprime bien en blanco y negro). */
const TINT = ['#fffdf7', '#eaf3ff', '#eef8e8', '#fdf0e4', '#f3ecfb', '#e8f6f5', '#fbeef2', '#f6f4dc']
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
type Rect = { x: number; y: number; w: number; h: number }
/** Ancho aproximado de un texto para la letra `fs`. */
const wide = (t: string, fs: number, bold = false) => t.length * fs * (bold ? 0.68 : 0.57)
const r1 = (n: number) => Math.round(n * 10) / 10

/** Dónde van las cazoletas a lo largo de la puerta: a 100 mm de cada punta y las demás repartidas. */
const holes = (len: number, n: number) => (n <= 0 ? [] : n === 1 ? [100] : Array.from({ length: n }, (_, i) => 100 + (i * (len - 200)) / (n - 1)))

/** Reparte las letras del margen de arriba a abajo sin que se encimen. */
function spread(ys: number[], lo: number, hi: number, gap: number): number[] {
  const out: number[] = []
  for (const y of ys) out.push(Math.max(y, lo, (out[out.length - 1] ?? -Infinity) + gap))
  for (let i = out.length - 1, top = hi; i >= 0; i--, top -= gap) { if (out[i] <= top) break; out[i] = top }
  return out
}

/** `cods[i]` = letra o número de la pieza i de la lista. */
export function sheetSvg(pl: SheetDraw, si: number, cods: (string | number)[], o: SvgOpts = {}): string {
  const { sel = -1, fmt = (mm) => String(Math.round(mm)), parada = false, min = 46, corte } = o
  const s = pl.layout.sheets[si], L = s.size?.l ?? pl.material.l, A = s.size?.a ?? pl.material.a
  const VW = parada ? A : L, VH = parada ? L : A
  // De pie, el largo corre hacia abajo.
  const pt = (x: number, y: number): [number, number] => (parada ? [r1(A - y), r1(x)] : [r1(x), r1(y)])
  const box = (q: Rect): Rect => (parada ? { x: r1(A - q.y - q.h), y: r1(q.x), w: q.h, h: q.w } : { x: r1(q.x), y: r1(q.y), w: q.w, h: q.h })
  const line = (x1: number, y1: number, x2: number, y2: number, attrs: string) => { const [a, b] = pt(x1, y1), [c, d] = pt(x2, y2); return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" ${attrs}/>` }
  const text = (t: string, x: number, y: number, fs: number, extra = '', turn = false) => `<text x="${r1(x)}" y="${r1(y)}" text-anchor="middle" dominant-baseline="central" font-size="${r1(fs)}" ${extra}${turn ? ` transform="rotate(-90 ${r1(x)} ${r1(y)})"` : ''}>${esc(t)}</text>`
  const out: string[] = []
  const id = `h${pl.material.id.replace(/\W/g, '')}${si}${parada ? 'p' : ''}`
  out.push(`<rect width="${VW}" height="${VH}" fill="#e9e5da" stroke="#6f6c63" stroke-width="8"/>`)
  for (const f0 of s.free) {
    if (f0.w < 40 || f0.h < 40) continue
    const f = box(f0)
    out.push(`<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="url(#${id})" opacity=".55"/>`)
    const vert = f.h > f.w * 1.2, len = Math.max(f.w, f.h), low = Math.min(f.w, f.h)
    const label = `retazo ${fmt(Math.max(f0.w, f0.h))}×${fmt(Math.min(f0.w, f0.h))}`
    const fs = Math.min(min * 1.35, low / 1.6, (len - 50) / (label.length * 0.58))
    if (len >= 300 && low >= 100 && fs >= min * 0.85) out.push(text(label, f.x + f.w / 2, f.y + f.h / 2, fs, 'fill="#5d594f" font-style="italic"', vert))
  }
  const away: { j: number; code: string; x: number; y: number }[] = []
  s.placed.forEach((q, j) => {
    const p = pl.pieces[q.i], r = box(q), code = String(cods[q.i])
    const on = q.i === sel || !!corte?.piezas.includes(j)
    const [w0, h0] = q.rot ? [q.h, q.w] : [q.w, q.h], dims = `${fmt(w0)}×${fmt(h0)}`
    out.push(`<g data-i="${q.i}" data-j="${j}" style="cursor:pointer"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${on ? '#ffd766' : TINT[q.i % TINT.length]}" stroke="${on ? '#b8860b' : '#444'}" stroke-width="${on ? 9 : 4}"${corte && !on ? ' opacity=".55"' : ''}/>`)
    // Un punto de la pieza (a lo largo, a lo ancho) puesto en la hoja: girada, el largo corre hacia abajo.
    const on2 = (u: number, v: number): [number, number] => (q.rot ? [q.x + v, q.y + u] : [q.x + u, q.y + v])
    const own = (u1: number, v1: number, u2: number, v2: number, attrs: string) => line(...on2(u1, v1), ...on2(u2, v2), attrs)
    // Cantos: los dos primeros son los lados largos y los otros dos los cortos.
    const [c1, c2, l1, l2] = (p.e ?? '----').split(''), m = 9, thick = 'stroke-width="13"'
    if (EDGE[c1]) out.push(own(m, m, w0 - m, m, `stroke="${EDGE[c1]}" ${thick}`))
    if (EDGE[c2]) out.push(own(m, h0 - m, w0 - m, h0 - m, `stroke="${EDGE[c2]}" ${thick}`))
    if (EDGE[l1]) out.push(own(m, m, m, h0 - m, `stroke="${EDGE[l1]}" ${thick}`))
    if (EDGE[l2]) out.push(own(w0 - m, m, w0 - m, h0 - m, `stroke="${EDGE[l2]}" ${thick}`))
    if (p.ranura && h0 > 60) out.push(own(0, h0 - 22, w0, h0 - 22, 'stroke="#2b5fa8" stroke-width="7" stroke-dasharray="22 12" data-ranura="1"'))
    if (p.caz) for (const at of holes(Math.max(w0, h0), p.caz)) { const [x, y] = pt(...(w0 >= h0 ? on2(at, 30) : on2(30, at))); out.push(`<circle cx="${x}" cy="${y}" r="17.5" fill="#fff" stroke="#2b5fa8" stroke-width="6" data-caz="1"/>`) }
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, tag = `data-cod="${j}" font-weight="700" fill="#111"`
    const halo = 'paint-order="stroke" stroke="#fff" stroke-opacity=".75" stroke-linejoin="round"'
    const hv = fmt(r.w), vv = fmt(r.h), one = `${code} · ${dims}`, thin = min * 1.05
    if (r.w >= min * 4 && r.h >= min * 4 && r.w >= wide(hv, min) + min * 2.6 && r.h >= wide(vv, min) + min * 2.6) {
      // Con lugar: la letra al centro y cada medida junto a su lado.
      const fs = Math.max(min * 1.2, Math.min(min * 2.6, Math.min(r.w, r.h) / 2.8, (r.w - min * 3) / (code.length * 0.68))), d = Math.min(min * 1.25, Math.min(r.w, r.h) / 5), off = 24 + d * 0.55
      out.push(text(code, cx, cy, fs, tag), text(hv, cx, r.y + r.h - off, d, `fill="#333" ${halo} stroke-width="${r1(d * 0.2)}"`), text(vv, r.x + off, cy, d, `fill="#333" ${halo} stroke-width="${r1(d * 0.2)}"`, true))
    } else {
      const flat = r.w >= r.h, len = flat ? r.w : r.h, low = flat ? r.h : r.w
      const grow = (t: string, bold: boolean) => Math.min(min * 1.5, low / 1.05, (len - 16) / (t.length * (bold ? 0.68 : 0.57)))
      const both = grow(one, true), alone = Math.min(min * 2, low / 1.05, (len - 12) / (code.length * 0.68))
      if (low >= thin && both >= min) out.push(text(one, cx, cy, both, `${tag} ${halo} stroke-width="${r1(both * 0.2)}"`, !flat))
      else if (low >= thin && alone >= min) out.push(text(code, cx, cy, alone, `${tag} ${halo} stroke-width="${r1(alone * 0.2)}"`))
      else away.push({ j, code, x: cx, y: cy })
    }
    out.push(`<title>${esc(code)}. ${esc(p.n)} ${dims}</title></g>`)
  })
  if (corte?.linea) {
    // El número va sobre la línea, metido en la hoja para que la orilla no lo corte.
    const c = corte.linea, r = min * 0.85, k = Math.min(0.5, r / Math.max(1, Math.hypot(c.x2 - c.x1, c.y2 - c.y1))), [x, y] = pt(c.x1 + (c.x2 - c.x1) * k, c.y1 + (c.y2 - c.y1) * k)
    out.push(line(c.x1, c.y1, c.x2, c.y2, 'stroke="#c0392b" stroke-width="16" data-corte="1"'))
    out.push(`<circle cx="${x}" cy="${y}" r="${r1(r)}" fill="#c0392b"/>`, text(String(corte.n), x, y, r * 1.05, 'font-weight="700" fill="#fff"'))
  }
  // Las que no caben: al margen más cercano, en orden, para que las líneas no se crucen.
  let padL = parada && pl.material.veta ? 64 : 30, padR = 30
  const fit = Math.max(1, Math.floor(VH / (min * 1.15)))
  const left = away.filter((q) => q.x < VW / 2), right = away.filter((q) => q.x >= VW / 2)
  while (left.length > fit && right.length < fit) right.push(left.sort((a, b) => a.x - b.x).pop()!)
  while (right.length > fit && left.length < fit) left.push(right.sort((a, b) => b.x - a.x).pop()!)
  for (const [list, side] of [[left, -1], [right, 1]] as const) {
    if (!list.length) continue
    list.sort((a, b) => a.y - b.y || (a.x - b.x) * -side)
    const fs = Math.min(min * 1.1, VH / (list.length * 1.12)), room = Math.max(...list.map((q) => wide(q.code, fs, true))) + 46, base = side < 0 ? padL : padR
    const ys = spread(list.map((q) => q.y), fs * 0.6, VH - fs * 0.6, Math.min(fs * 1.12, (VH - fs * 1.2) / Math.max(1, list.length - 1)))
    list.forEach((q, n) => {
      const edge = side < 0 ? -base - 6 : VW + base + 6, tx = edge + side * ((room - 40) / 2 + 4)
      out.push(`<path d="M${r1(q.x)} ${r1(q.y)} L${side < 0 ? -8 : VW + 8} ${r1(ys[n])} L${edge} ${r1(ys[n])}" fill="none" stroke="#333" stroke-width="5" data-guia="${q.j}"/><circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="11" fill="#333"/>`, text(q.code, tx, ys[n], fs, `data-cod="${q.j}" font-weight="700" fill="#111"`))
    })
    if (side < 0) padL += room; else padR += room
  }
  if (pl.material.veta) out.push(`<g stroke="#8a5a2b" stroke-width="9" fill="none" opacity=".8">${line(L - 330, A + 16, L - 40, A + 16, '')}${[[L - 70, 2, L - 40, 16], [L - 70, 30, L - 40, 16], [L - 300, 2, L - 330, 16], [L - 300, 30, L - 330, 16]].map(([a, b, c, d]) => line(a, A + b, c, A + d, '')).join('')}</g>`)
  if (o.cortada) out.push(`<rect width="${VW}" height="${VH}" fill="none" stroke="#1f8a4c" stroke-width="22"/>`)
  const vb = [-padL, -30, VW + padL + padR, VH + 60].map((n) => r1(n))
  // Fondo claro propio: las letras del margen se leen igual con la app en oscuro.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" class="sheet-map" role="img" aria-label="Hoja ${si + 1}, ${s.placed.length} ${s.placed.length === 1 ? 'pieza' : 'piezas'}"><defs><pattern id="${id}" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="46" stroke="#b9b4a6" stroke-width="7"/></pattern></defs><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>${out.join('')}</svg>`
}

/** Dibujo chico de una pieza sola con sus cantos, para la etiqueta. */
export function pieceSvg(p: { l: number; a: number; e: string }, w = 120, h = 60): string {
  const k = Math.min((w - 12) / p.l, (h - 12) / p.a), L = Math.max(14, p.l * k), A = Math.max(10, p.a * k), x = (w - L) / 2, y = (h - A) / 2
  const [c1, c2, l1, l2] = p.e.padEnd(4, '-').split('')
  const side = (c: string, x1: number, y1: number, x2: number, y2: number) => (EDGE[c] ? `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="#000" stroke-width="${c === 'G' ? 6 : 3}"/>` : '')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Cantos de la pieza"><rect x="${r1(x)}" y="${r1(y)}" width="${r1(L)}" height="${r1(A)}" fill="#fff" stroke="#888"/>${side(c1, x, y, x + L, y)}${side(c2, x, y + A, x + L, y + A)}${side(l1, x, y, x, y + A)}${side(l2, x + L, y, x + L, y + A)}</svg>`
}
