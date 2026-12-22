// Dibujo de una hoja del despiece (SVG en texto, sirve igual en pantalla y en la hoja de imprimir): cada pieza con su
// número y medida, los cantos pintados en la orilla que llevan, la veta, y los retazos rayados con su medida.
import type { BPiece, Sheet } from '../data/bases'
import type { CutMaterial, MaterialPlan } from '../data/cutProject'

/** Lo mínimo para dibujar una hoja: sirve el plan del despiece y también el acomodo de Bases. */
export type SheetPlan = { material: Pick<CutMaterial, 'id' | 'l' | 'a' | 'veta'>; pieces: Pick<BPiece, 'n' | 'e'>[]; layout: { sheets: Sheet[]; cuts?: MaterialPlan['layout']['cuts'] } }

const EDGE: Record<string, string> = { D: '#1f8a4c', G: '#d2691e' }
/** Un tono suave por tipo de pieza, para distinguirlas de un vistazo (se imprime bien en blanco y negro). */
const TINT = ['#fffdf7', '#eaf3ff', '#eef8e8', '#fdf0e4', '#f3ecfb', '#e8f6f5', '#fbeef2', '#f6f4dc']
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** `nums[i]` = número que se le muestra a la pieza i del plan; `sel` = pieza resaltada. */
export function sheetSvg(pl: SheetPlan, si: number, nums: number[], sel = -1, fmt: (mm: number) => string = (mm) => String(Math.round(mm)), order = false): string {
  const { veta } = pl.material
  const s = pl.layout.sheets[si]
  const W = s.size?.l ?? pl.material.l, H = s.size?.a ?? pl.material.a
  const out: string[] = []
  const id = `h${pl.material.id.replace(/\W/g, '')}${si}`
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -30 ${W + 60} ${H + 60}" class="sheet-map" role="img" aria-label="Hoja ${si + 1}">`)
  out.push(`<defs><pattern id="${id}" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="46" stroke="#b9b4a6" stroke-width="7"/></pattern></defs>`)
  out.push(`<rect width="${W}" height="${H}" fill="#e9e5da" stroke="#6f6c63" stroke-width="8"/>`)
  for (const f of s.free) {
    if (f.w < 40 || f.h < 40) continue
    out.push(`<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="url(#${id})" opacity=".55"/>`)
    const big = Math.max(f.w, f.h) >= 300 && Math.min(f.w, f.h) >= 100
    if (big) {
      const vert = f.h > f.w * 1.2
      const label = `retazo ${fmt(Math.max(f.w, f.h))}×${fmt(Math.min(f.w, f.h))}`
      // Que el letrero quepa a lo largo del retazo.
      const fs = Math.max(26, Math.min(64, Math.min(f.w, f.h) / 3.2, ((vert ? f.h : f.w) - 30) / (label.length * 0.52)))
      out.push(`<text x="${f.x + f.w / 2}" y="${f.y + f.h / 2}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" fill="#6b675c" font-style="italic"${vert ? ` transform="rotate(-90 ${f.x + f.w / 2} ${f.y + f.h / 2})"` : ''}>${label}</text>`)
    }
  }
  for (const q of s.placed) {
    const p = pl.pieces[q.i]
    const on = q.i === sel
    out.push(`<g data-i="${q.i}" style="cursor:pointer"><rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="${on ? '#ffd766' : TINT[(nums[q.i] - 1 + TINT.length * 99) % TINT.length]}" stroke="${on ? '#b8860b' : '#444'}" stroke-width="${on ? 9 : 4}"/>`)
    // Cantos: c1, c2 son los lados largos; l1, l2 los cortos. Girada, los largos quedan a los lados.
    const [c1, c2, l1, l2] = (p.e ?? '----').split('')
    const t = 13, m = 9
    const top = q.rot ? l1 : c1, bottom = q.rot ? l2 : c2, left = q.rot ? c1 : l1, right = q.rot ? c2 : l2
    if (EDGE[top]) out.push(`<line x1="${q.x + m}" y1="${q.y + m}" x2="${q.x + q.w - m}" y2="${q.y + m}" stroke="${EDGE[top]}" stroke-width="${t}"/>`)
    if (EDGE[bottom]) out.push(`<line x1="${q.x + m}" y1="${q.y + q.h - m}" x2="${q.x + q.w - m}" y2="${q.y + q.h - m}" stroke="${EDGE[bottom]}" stroke-width="${t}"/>`)
    if (EDGE[left]) out.push(`<line x1="${q.x + m}" y1="${q.y + m}" x2="${q.x + m}" y2="${q.y + q.h - m}" stroke="${EDGE[left]}" stroke-width="${t}"/>`)
    if (EDGE[right]) out.push(`<line x1="${q.x + q.w - m}" y1="${q.y + m}" x2="${q.x + q.w - m}" y2="${q.y + q.h - m}" stroke="${EDGE[right]}" stroke-width="${t}"/>`)
    const short = Math.min(q.w, q.h), long = Math.max(q.w, q.h)
    const cx = q.x + q.w / 2, cy = q.y + q.h / 2
    const vert = q.h > q.w * 1.3
    const rot = vert ? ` transform="rotate(-90 ${cx} ${cy})"` : ''
    const dims = `${fmt(q.w)}×${fmt(q.h)}`
    if (short >= 150 && long >= 330) {
      const fs = Math.max(40, Math.min(78, short / 3.4, long / 6))
      out.push(`<text x="${cx}" y="${cy - fs * 0.55}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="700" fill="#111"${rot}>${nums[q.i]}</text>`)
      out.push(`<text x="${cx}" y="${cy + fs * 0.6}" text-anchor="middle" dominant-baseline="central" font-size="${fs * 0.72}" fill="#333"${rot}>${dims}</text>`)
    } else if (short >= 46) {
      const fs = Math.max(30, Math.min(52, short * 0.62, long / 5))
      out.push(`<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="700" fill="#111"${rot}>${long >= fs * 7 ? `${nums[q.i]} · ${dims}` : nums[q.i]}</text>`)
    }
    out.push(`<title>${nums[q.i]}. ${esc(p.n)} ${dims}</title></g>`)
  }
  // Orden de los cortes de sierra: cada uno va de lado a lado del pedazo que se está cortando.
  if (order) (pl.layout.cuts?.[si] ?? []).forEach((c, n) => {
    const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2
    out.push(`<line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="#c0392b" stroke-width="7" stroke-dasharray="26 14"/><circle cx="${mx}" cy="${my}" r="34" fill="#c0392b"/><text x="${mx}" y="${my}" text-anchor="middle" dominant-baseline="central" font-size="38" font-weight="700" fill="#fff">${n + 1}</text>`)
  })
  if (veta) out.push(`<g stroke="#8a5a2b" stroke-width="9" fill="none" opacity=".8"><line x1="${W - 330}" y1="${H + 16}" x2="${W - 40}" y2="${H + 16}"/><path d="M${W - 70} ${H + 2} L${W - 40} ${H + 16} L${W - 70} ${H + 30}"/><path d="M${W - 300} ${H + 2} L${W - 330} ${H + 16} L${W - 300} ${H + 30}"/></g>`)
  out.push('</svg>')
  return out.join('')
}
