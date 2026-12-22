// Cotizaciones y comprobantes con diseño: se dibujan en un canvas (en puntos, a 2× para que salgan nítidos)
// y del mismo dibujo salen la imagen PNG que se manda por WhatsApp y el PDF. Lleva siempre el sello del negocio:
// el logo que subió la dueña o, si no hay, el logo completo de Houselite.
import type { Sketch } from '../data/sketch'
import defaultLogo from '../assets/houselite-logo.webp'
import { formatMoney } from '../data/money'
import { buildImagePdf, type PdfImage } from '../data/pdf'
import { cantidad, formatQuantity } from '../data/quantity'
import { quoteWords, type QuoteDoc } from '../data/quote-document'
import type { Receipt } from '../data/receipt'
import { loadImage } from './logo'

const C = {
  night: '#0a0a0a',
  ink: '#12100d',
  muted: '#5c6660',
  line: '#e3e6e1',
  sage: '#1c1c1e',
  sageSoft: '#f2f2f7',
  gold: '#e4b467',
  goldSoft: '#fbf3e2',
  goldInk: '#6b4e12',
  onNight: '#b9bdb9',
  sale: '#167a4a',
  expense: '#b42318',
}
const FONT = '"Figtree Variable", system-ui, sans-serif'
const SCALE = 2
/** Carta en puntos (8.5 × 11 in). */
export const PAGE = { w: 612, h: 792 }

/** El logo de los documentos: el que subió la dueña o el sello de Houselite. */
export const documentLogoSrc = (logo?: string) => logo || defaultLogo

type Ctx = CanvasRenderingContext2D

function newCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * SCALE)
  canvas.height = Math.round(h * SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo dibujar el documento en este navegador')
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.textBaseline = 'alphabetic'
  return { canvas, ctx }
}

async function ready(logoSrc: string): Promise<HTMLImageElement | undefined> {
  try {
    await Promise.all(['400', '600', '700', '800'].map((w) => document.fonts.load(`${w} 16px "Figtree Variable"`)))
  } catch {
    // sin la letra de la app, el navegador usa la del sistema
  }
  return loadImage(logoSrc).catch(() => (logoSrc === defaultLogo ? undefined : loadImage(defaultLogo).catch(() => undefined)))
}

function font(ctx: Ctx, size: number, weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`
}

function text(ctx: Ctx, s: string, x: number, y: number, o: { size?: number; weight?: number; color?: string; align?: CanvasTextAlign; track?: number } = {}) {
  font(ctx, o.size ?? 10, o.weight ?? 400)
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  const c = ctx as Ctx & { letterSpacing?: string }
  if (o.track && 'letterSpacing' in c) c.letterSpacing = `${o.track}px`
  ctx.fillText(s, x, y)
  if (o.track && 'letterSpacing' in c) c.letterSpacing = '0px'
}

/** Parte un texto en líneas que caben en `width` con esa letra. */
function wrap(ctx: Ctx, s: string, width: number, size: number, weight = 400): string[] {
  font(ctx, size, weight)
  const out: string[] = []
  for (const para of s.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (ctx.measureText(next).width <= width) line = next
      else {
        if (line) out.push(line)
        // una palabra más larga que el ancho se corta a la fuerza
        let w = word
        while (ctx.measureText(w).width > width && w.length > 1) {
          let cut = w.length - 1
          while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > width) cut--
          out.push(w.slice(0, cut))
          w = w.slice(cut)
        }
        line = w
      }
    }
    out.push(line)
  }
  return out
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function hline(ctx: Ctx, x1: number, x2: number, y: number, color = C.line, width = 1) {
  ctx.fillStyle = color
  ctx.fillRect(x1, y, x2 - x1, width)
}

function drawLogo(ctx: Ctx, logo: HTMLImageElement | undefined, x: number, y: number, maxW: number, maxH: number, align: 'left' | 'center' = 'left') {
  if (!logo) return 0
  const k = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight)
  const w = logo.naturalWidth * k
  const h = logo.naturalHeight * k
  ctx.drawImage(logo, align === 'center' ? x - w / 2 : x, y + (maxH - h) / 2, w, h)
  return w
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<PdfImage> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9))
  if (!blob) throw new Error('No se pudo crear el PDF')
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }
}

async function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('No se pudo crear la imagen')
  return blob
}

/** Junta las páginas una debajo de otra, para mandarlas como una sola imagen. */
function stack(pages: HTMLCanvasElement[]): HTMLCanvasElement {
  if (pages.length === 1) return pages[0]
  const out = document.createElement('canvas')
  out.width = pages[0].width
  out.height = pages.reduce((s, p) => s + p.height, 0)
  const ctx = out.getContext('2d')!
  let y = 0
  for (const p of pages) {
    ctx.drawImage(p, 0, y)
    y += p.height
  }
  return out
}

// ───────────────────────────── Cotización (hoja carta) ─────────────────────────────

const M = 40 // margen
const COL = { qty: 372, price: 470, total: PAGE.w - M - 12 }
const NAME_W = 236
const FOOT_GAP = 46

type QuoteRow = { lines: string[]; sub: string[]; qty: string; price: string; total: string; h: number }

function quoteRows(ctx: Ctx, d: QuoteDoc): QuoteRow[] {
  const money = (c: number) => formatMoney(c, d.currency)
  return d.lines.map((l) => {
    const lines = wrap(ctx, l.name, NAME_W, 10.5, 600)
    const sub = [
      ...(l.detail ? wrap(ctx, l.detail, NAME_W, 9) : []),
      ...(l.discountCents ? [`${quoteWords(d).discount}${l.discountLabel ? ` ${l.discountLabel}` : ''}: −${money(l.discountCents)}`] : []),
    ]
    return {
      lines,
      sub,
      qty: cantidad(l.quantity, l.unit),
      price: money(l.unitPriceCents),
      total: money(l.grossCents - l.discountCents),
      h: 18 + lines.length * 14 + sub.length * 12,
    }
  })
}

/** Franja negra con un brillo dorado en la esquina, como la tarjeta de Inicio. */
function nightBand(ctx: Ctx, h: number) {
  ctx.fillStyle = C.night
  ctx.fillRect(0, 0, PAGE.w, h)
  const g = ctx.createRadialGradient(PAGE.w, 0, 0, PAGE.w, 0, PAGE.w * 0.75)
  g.addColorStop(0, 'rgba(228,180,103,.30)'); g.addColorStop(1, 'rgba(228,180,103,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, PAGE.w, h)
}

function quoteHeader(ctx: Ctx, d: QuoteDoc, logo: HTMLImageElement | undefined, page: number) {
  if (page === 0) {
    nightBand(ctx, 150)
    hline(ctx, 0, PAGE.w, 150, C.gold, 3)
    drawLogo(ctx, logo, M - 6, 14, 200, 122)
    const R = PAGE.w - M
    text(ctx, quoteWords(d).quote.toUpperCase(), R, 52, { size: 10, weight: 700, color: C.gold, align: 'right', track: 3 })
    text(ctx, d.numberLabel, R, 86, { size: 30, weight: 800, color: '#ffffff', align: 'right' })
    text(ctx, `${quoteWords(d).date}: ${d.dateLabel}`, R, 110, { size: 10, color: C.onNight, align: 'right' })
    text(ctx, `${quoteWords(d).validUntil} ${d.validLabel}`, R, 125, { size: 10, weight: 600, color: C.gold, align: 'right' })
    return 150
  }
  // Páginas siguientes: una franja corta con el sello y el número.
  nightBand(ctx, 58)
  hline(ctx, 0, PAGE.w, 58, C.gold, 2)
  drawLogo(ctx, logo, M - 4, 6, 70, 46)
  text(ctx, `${quoteWords(d).quote} ${d.numberLabel} ${quoteWords(d).cont}`, PAGE.w - M, 35, { size: 11, weight: 700, color: '#ffffff', align: 'right' })
  return 58
}

function tableHead(ctx: Ctx, y: number, W: ReturnType<typeof quoteWords>) {
  roundRect(ctx, M, y, PAGE.w - 2 * M, 26, 6, C.sageSoft)
  const o = { size: 8.5, weight: 700, color: C.sage, track: 1 }
  text(ctx, W.desc, M + 12, y + 17, o)
  text(ctx, W.qty, COL.qty, y + 17, { ...o, align: 'right' })
  text(ctx, W.price, COL.price, y + 17, { ...o, align: 'right' })
  text(ctx, W.amount, COL.total, y + 17, { ...o, align: 'right' })
  return y + 26
}

function footer(ctx: Ctx, d: QuoteDoc, page: number, pages: number, h: number) {
  const FOOT_Y = h - FOOT_GAP
  hline(ctx, M, PAGE.w - M, FOOT_Y - 14, C.gold, 1)
  text(ctx, quoteWords(d).thanks, M, FOOT_Y + 2, { size: 10, weight: 700 })
  const contact = [d.businessPhone && `WhatsApp ${d.businessPhone}`, d.businessName].filter(Boolean).join(' · ')
  text(ctx, contact, PAGE.w - M, FOOT_Y + 2, { size: 9, color: C.muted, align: 'right' })
  if (pages > 1) text(ctx, `${quoteWords(d).page} ${page + 1} ${quoteWords(d).of} ${pages}`, PAGE.w / 2, h - 18, { size: 8, color: C.muted, align: 'center' })
}

/**
 * Dibuja la cotización en una o más páginas carta. Con `fit`, una cotización de una sola página se recorta a lo que
 * ocupa (para la imagen de WhatsApp, sin media hoja en blanco); el PDF siempre va en carta.
 */
export async function renderQuotePages(d: QuoteDoc, logoSrc?: string, fit = false): Promise<HTMLCanvasElement[]> {
  const logo = await ready(documentLogoSrc(logoSrc))
  const measure = newCanvas(1, 1).ctx
  const money = (c: number) => formatMoney(c, d.currency)
  const rows = quoteRows(measure, d)
  const W = quoteWords(d)
  const shots = (await Promise.all((d.photos ?? []).map((src) => loadImage(src).catch(() => undefined)))).filter((x): x is HTMLImageElement => !!x)

  // Totales y condiciones: se calculan antes para saber si caben en la página.
  const totals: { label: string; value: string; strong?: boolean; color?: string }[] = []
  if (d.discountCents > 0) totals.push({ label: W.gross, value: money(d.grossCents) }, { label: W.discounts, value: `−${money(d.discountCents)}`, color: C.expense })
  if (d.taxCents > 0) totals.push({ label: W.subtotal, value: money(d.subtotalCents) }, { label: `${W.tax} ${d.taxRate}%`, value: money(d.taxCents) })
  const after: { label: string; value: string; strong?: boolean }[] = []
  if (d.advanceCents > 0) after.push({ label: W.advance, value: money(d.advanceCents) }, { label: W.balance, value: money(d.totalCents - d.advanceCents), strong: true })
  const terms = [`${W.validity} ${d.validLabel}`]
  if (d.advanceCents > 0) terms.push(`${W.advance}: ${money(d.advanceCents)}`)
  if (d.payByLabel) terms.push(`${W.payBy}: ${d.payByLabel}`)
  const totalsH = totals.length * 20 + 64 + after.length * 20
  const boxH = 30 + terms.length * 15 + 4
  // Con anticipo y datos de pago: recuadro «Para apartar tu fecha» debajo de las condiciones (el primer renglón de `pay` es su título en el texto).
  const payRows = d.advanceCents > 0 ? d.pay.slice(1).flatMap((t) => { const bold = t.startsWith('CLABE'); return wrap(measure, t, 242, 9.5, bold ? 700 : 400).map((line) => ({ line, bold })) }) : []
  const PAY_GAP = 10
  const payH = payRows.length ? 30 + payRows.length * 15 + 4 : 0
  const leftH = boxH + (payH ? PAY_GAP + payH : 0)
  const blockH = Math.max(totalsH, leftH)
  // Opciones para el cliente (básica, media, premium): tarjetas a lo ancho, debajo de totales, condiciones y notas.
  const OG = 10
  const optW = d.options.length ? (PAGE.w - 2 * M - OG * (d.options.length - 1)) / d.options.length : 0
  const opts = d.options.map((o) => ({ ...o, lines: o.desc ? wrap(measure, o.desc, optW - 24, 9).slice(0, 6) : [] }))
  const optCardH = opts.length ? 62 + Math.max(...opts.map((o) => o.lines.length)) * 12 + 12 : 0
  // El nombre del cliente se parte en dos renglones si es largo (la columna «DE» empieza en x = 340).
  const customer = wrap(measure, d.customer || W.customer, 270, 15, 700).slice(0, 2)
  const headH = 150 + 112 + (customer.length - 1) * 18

  // Reparte todo en páginas: filas, luego totales y condiciones, luego las notas (renglón por renglón) y las opciones.
  // Cada bloque lleva la altura donde empieza; nada pasa de `limit`, que es donde empieza el pie.
  type Page = { rows: QuoteRow[]; totalsAt?: number; notes?: { y: number; lines: string[]; wide: boolean; cont: boolean }; optsAt?: number }
  const NEXT_TOP = 58 + 24
  const NOTE_LH = 13
  const plan: Page[] = []
  let current: Page = { rows: [] }
  let y = headH + 26 // cabecera + bloque de datos + encabezado de tabla
  const limit = PAGE.h - FOOT_GAP - 30
  const turn = () => { plan.push(current); current = { rows: [] }; y = NEXT_TOP }
  for (const r of rows) {
    if (y + r.h > limit && current.rows.length) { turn(); y += 26 }
    current.rows.push(r)
    y += r.h
  }
  if (y + 18 + blockH > limit) turn()
  else y += 18
  current.totalsAt = y
  const narrow = d.notes ? wrap(measure, d.notes, 260, 9.5) : []
  if (narrow.length && y + leftH + 22 + 16 + (narrow.length - 1) * NOTE_LH <= limit) {
    // Notas cortas: caben junto a los totales, debajo de las condiciones.
    current.notes = { y: y + leftH + 22, lines: narrow, wide: false, cont: false }
    y = Math.max(y + blockH, y + leftH + 22 + 16 + (narrow.length - 1) * NOTE_LH)
  } else {
    y += blockH
    // Notas largas: a todo lo ancho debajo de los totales, y siguen en las páginas que hagan falta.
    let left = narrow.length ? wrap(measure, d.notes, PAGE.w - 2 * M, 9.5) : []
    let cont = false
    while (left.length) {
      const fits = Math.floor((limit - (y + 22 + 16)) / NOTE_LH) + 1
      if (fits < Math.min(3, left.length)) { turn(); continue }
      current.notes = { y: y + 22, lines: left.slice(0, fits), wide: true, cont }
      y += 22 + 16 + (Math.min(fits, left.length) - 1) * NOTE_LH
      left = left.slice(fits)
      cont = true
      if (left.length) turn()
    }
  }
  if (opts.length) {
    if (y + 30 + 12 + optCardH > limit) { turn(); y -= 12 }
    current.optsAt = y + 30
  }
  plan.push(current)

  const total = plan.length + (d.sketches?.length ? 1 : 0) + (shots.length ? 1 : 0)
  const drawPage = (pg: Page, i: number, h: number): { canvas: HTMLCanvasElement; end: number } => {
    const { canvas, ctx } = newCanvas(PAGE.w, h)
    let y = quoteHeader(ctx, d, logo, i)
    let end = y
    if (i === 0) {
      // Para / De
      y += 30
      text(ctx, W.to, M, y, { size: 8.5, weight: 700, color: C.muted, track: 1.5 })
      text(ctx, W.from, 340, y, { size: 8.5, weight: 700, color: C.muted, track: 1.5 })
      customer.forEach((t, k) => text(ctx, t, M, y + 20 + k * 18, { size: 15, weight: 700 }))
      const titleY = y + 38 + (customer.length - 1) * 18
      if (d.title) wrap(ctx, d.title, 270, 10.5, 600).slice(0, 2).forEach((t, k) => text(ctx, t, M, titleY + k * 14, { size: 10.5, color: C.sage, weight: 600 }))
      text(ctx, d.businessName, 340, y + 20, { size: 12, weight: 700 })
      const from = [d.businessPhone && `${W.tel} ${d.businessPhone}`, ...(d.businessAddress ? wrap(ctx, d.businessAddress, 232, 10) : [])].filter(Boolean) as string[]
      from.slice(0, 3).forEach((t, k) => text(ctx, t, 340, y + 37 + k * 14, { size: 10, color: C.muted }))
      y = headH
    } else y += 24
    if (pg.rows.length) {
      y = tableHead(ctx, y, W)
      for (const r of pg.rows) {
        let ty = y + 18
        r.lines.forEach((t, k) => text(ctx, t, M + 12, ty + k * 14, { size: 10.5, weight: 600 }))
        text(ctx, r.qty, COL.qty, ty, { size: 10.5, color: C.muted, align: 'right' })
        text(ctx, r.price, COL.price, ty, { size: 10.5, color: C.muted, align: 'right' })
        text(ctx, r.total, COL.total, ty, { size: 10.5, weight: 700, align: 'right' })
        ty += r.lines.length * 14 - 2
        r.sub.forEach((t, k) => text(ctx, t, M + 12, ty + k * 12, { size: 9, color: t.startsWith(W.discount) ? C.expense : C.muted }))
        y += r.h
        hline(ctx, M, PAGE.w - M, y - 1)
      }
    }
    if (pg.totalsAt !== undefined) {
      y = pg.totalsAt
      // Totales a la derecha
      const X1 = 330
      const X2 = PAGE.w - M
      let ty = y
      for (const t of totals) {
        text(ctx, t.label, X1 + 4, ty + 13, { size: 10.5, color: C.muted })
        text(ctx, t.value, X2 - 12, ty + 13, { size: 10.5, weight: 600, color: t.color ?? C.ink, align: 'right' })
        ty += 20
      }
      roundRect(ctx, X1, ty + 2, X2 - X1, 54, 12, C.night)
      const tg = ctx.createRadialGradient(X2, ty + 2, 0, X2, ty + 2, 170)
      tg.addColorStop(0, 'rgba(228,180,103,.34)'); tg.addColorStop(1, 'rgba(228,180,103,0)')
      ctx.save(); ctx.beginPath(); ctx.roundRect(X1, ty + 2, X2 - X1, 54, 12); ctx.clip(); ctx.fillStyle = tg; ctx.fillRect(X1, ty + 2, X2 - X1, 54); ctx.restore()
      text(ctx, W.total.toUpperCase(), X1 + 14, ty + 34, { size: 10, weight: 700, color: C.gold, track: 2 })
      text(ctx, money(d.totalCents), X2 - 14, ty + 38, { size: 23, weight: 800, color: '#ffffff', align: 'right' })
      ty += 64
      for (const a of after) {
        text(ctx, a.label, X1 + 4, ty + 13, { size: 10.5, color: a.strong ? C.ink : C.muted, weight: a.strong ? 700 : 400 })
        text(ctx, a.value, X2 - 12, ty + 13, { size: 10.5, weight: 700, color: a.strong ? C.sage : C.ink, align: 'right' })
        ty += 20
      }
      // Condiciones a la izquierda
      roundRect(ctx, M, y, 270, boxH, 9, C.goldSoft)
      text(ctx, W.terms, M + 14, y + 20, { size: 8.5, weight: 700, color: C.goldInk, track: 1.5 })
      terms.forEach((t, k) => text(ctx, t, M + 14, y + 38 + k * 15, { size: 9.5, color: C.goldInk, weight: k === 0 ? 600 : 400 }))
      if (payH) {
        const py = y + boxH + PAY_GAP
        roundRect(ctx, M, py, 270, payH, 9, C.goldSoft)
        text(ctx, W.payHead, M + 14, py + 20, { size: 8.5, weight: 700, color: C.goldInk, track: 1.5 })
        payRows.forEach((p, k) => text(ctx, p.line, M + 14, py + 38 + k * 15, { size: 9.5, color: C.goldInk, weight: p.bold ? 700 : 400 }))
      }
      end = Math.max(end, ty, y + leftH)
    }
    if (pg.notes) {
      const ny = pg.notes.y
      text(ctx, pg.notes.cont ? `${W.notes} ${W.cont.toUpperCase()}` : W.notes, M, ny, { size: 8.5, weight: 700, color: C.muted, track: 1.5 })
      pg.notes.lines.forEach((t, k) => text(ctx, t, M, ny + 16 + k * NOTE_LH, { size: 9.5, color: C.ink }))
      end = Math.max(end, ny + 16 + (pg.notes.lines.length - 1) * NOTE_LH + 4)
    }
    if (pg.optsAt !== undefined) {
      const oy = pg.optsAt
      text(ctx, W.optionsHead, M, oy, { size: 8.5, weight: 700, color: C.muted, track: 1.5 })
      if (d.chosenOption === undefined) text(ctx, W.optionsNote, PAGE.w - M, oy, { size: 8.5, color: C.muted, align: 'right' })
      opts.forEach((o, k) => {
        const x = M + k * (optW + OG)
        const cy = oy + 12
        const on = d.chosenOption === k
        roundRect(ctx, x, cy, optW, optCardH, 10, on ? C.night : C.goldSoft)
        text(ctx, wrap(ctx, o.name, optW - (on ? 84 : 24), 11, 700)[0] ?? '', x + 12, cy + 22, { size: 11, weight: 700, color: on ? C.gold : C.goldInk })
        if (on) text(ctx, `✓ ${W.chosen}`, x + optW - 12, cy + 21, { size: 7.5, weight: 700, color: C.gold, align: 'right', track: 1 })
        text(ctx, money(o.priceCents), x + 12, cy + 46, { size: 17, weight: 800, color: on ? '#ffffff' : C.ink })
        o.lines.forEach((t, j) => text(ctx, t, x + 12, cy + 66 + j * 12, { size: 9, color: on ? C.onNight : C.goldInk }))
      })
      end = Math.max(end, oy + 12 + optCardH)
    }
    end = Math.max(end, y)
    footer(ctx, d, i, total, h)
    return { canvas, end }
  }
  const pages = plan.map((pg, i) => drawPage(pg, i, PAGE.h))
  const extra = d.sketches?.length ? [sketchPage(d, fit, plan.length, total)] : []
  if (shots.length) extra.push(photoPage(d, shots, fit, total - 1, total))
  if (fit && pages.length === 1) {
    const h = Math.min(PAGE.h, Math.ceil(pages[0].end + 40 + FOOT_GAP + 14))
    return [drawPage(plan[0], 0, h).canvas, ...extra]
  }
  return [...pages.map((p) => p.canvas), ...extra]
}

const GARMENTS = ['#aebfd0', '#d9b7a6', '#b9c9b4', '#d8cfa8']

/** Dibuja un boceto (geometría en cm) dentro de la caja dada, centrado y a escala. Devuelve el alto que ocupó. Mismo estilo que el de pantalla. */
function drawSketch(ctx: Ctx, sk: Sketch, x: number, y: number, maxW: number, maxH: number): number {
  const W = sk.w, H = sk.h, tapiz = !!sk.tapiz
  const fs = Math.max(W, H * 1.4) / 27
  const person = !tapiz && !sk.front && H >= 180
  const fw = sk.front?.w ?? W, dy1 = sk.front?.y1 ?? 0, dy2 = sk.front?.y2 ?? H
  const hasTop = sk.shapes.some((h) => h.t === 'text' && h.role === 'note' && h.y < 0)
  const pad = { l: fs * 4.4, r: person ? fs * 1.6 + 46 : fs * 1.6, t: fs * (hasTop ? 3 : 1.6), b: fs * 6 }
  const fullW = W + pad.l + pad.r
  const chips = sk.notes.map((n) => ({ n, w: n.length * fs * 0.41 + fs * 1.3 }))
  const rows: (typeof chips)[] = [[]]
  let acc = 0
  for (const c of chips) {
    if (acc + c.w > fullW - fs * 1.2 && rows[rows.length - 1].length) { rows.push([]); acc = 0 }
    rows[rows.length - 1].push(c)
    acc += c.w + fs * 0.4
  }
  const fullH = H + pad.t + pad.b + fs * 1.9 * (rows.length - 1)
  const scale = Math.min(maxW / fullW, maxH / fullH)
  const ox = x + (maxW - fullW * scale) / 2 + pad.l * scale
  const oy = y + pad.t * scale
  const X = (v: number) => ox + v * scale
  const Y = (v: number) => oy + v * scale
  const sw = Math.max(0.5, (fs / 13) * scale)
  const INK = '#1c1c1e'
  const grad = (y0: number, y1: number, a: string, b: string, horiz?: [number, number]) => {
    const g = horiz ? ctx.createLinearGradient(X(horiz[0]), 0, X(horiz[1]), 0) : ctx.createLinearGradient(0, Y(y0), 0, Y(y1))
    g.addColorStop(0, a); g.addColorStop(1, b)
    return g
  }
  const rr = (rx: number, ry: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(X(rx), Y(ry), w * scale, h * scale, Math.min(r * scale, (w * scale) / 2, (h * scale) / 2)) }
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, width: number) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(X(x1), Y(y1)); ctx.lineTo(X(x2), Y(y2)); ctx.stroke() }
  ctx.save()
  ctx.lineCap = 'round'
  // pared, sombra y piso
  ctx.fillStyle = grad(-pad.t, H, '#fafafc', '#f1f1f5')
  rr(-pad.l + fs * 0.4, -pad.t + fs * 0.4, fullW - fs * 0.8, H + pad.t + fs * 0.5, fs * 0.9); ctx.fill()
  ctx.save(); ctx.filter = `blur(${Math.max(1, fs * 0.35 * scale)}px)`; ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(X(fw / 2), Y(H + fs * 0.15), fw * 0.53 * scale, fs * 0.45 * scale, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore()
  line(-pad.l + fs * 1.2, H, W + pad.r - fs * 1.2, H, '#c9c9d1', sw)
  let tube = 0
  for (const s of sk.shapes) {
    if (s.t === 'poly') {
      const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
      ctx.beginPath(); s.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.closePath()
      ctx.fillStyle = s.role === 'side' ? '#c9b189' : s.role === 'cap' ? '#f5ecd9' : s.role === 'frame' ? grad(y0, y1, '#eedfc4', '#dfc9a3') : s.role === 'mirror' ? grad(y0, y1, '#eef4f7', '#c6d5dd') : '#ffffff'
      ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = s.role === 'mirror' ? '#9fb0ba' : s.role === 'sink' ? '#aeb4bb' : '#8b7654'; ctx.lineWidth = sw * 0.8; ctx.stroke()
      if (s.role === 'mirror') { ctx.save(); ctx.globalAlpha = 0.6; for (const k of [0.56, 0.66]) line(x0 + (x1 - x0) * k, y0 + (y1 - y0) * 0.5, x0 + (x1 - x0) * (k + 0.18), y0 + (y1 - y0) * 0.12, '#ffffff', sw * 2.2); ctx.restore() }
      continue
    }
    if (s.t === 'rect') {
      if (s.role === 'ghost') { ctx.strokeStyle = '#a1a1aa'; ctx.lineWidth = sw * 0.8; ctx.setLineDash([sw * 5, sw * 4]); ctx.strokeRect(X(s.x), Y(s.y), s.w * scale, s.h * scale); ctx.setLineDash([]); continue }
      const front = s.role === 'door' || s.role === 'drawer', fabric = tapiz && s.role === 'drawer'
      ctx.fillStyle = s.role === 'body' ? grad(0, 0, '#e9e4da', '#f8f6f1', [s.x, s.x + s.w]) : s.role === 'zoclo' ? '#2c2c2e' : s.role === 'top' ? grad(s.y, s.y + s.h, '#a9784f', '#85593a') : fabric ? grad(s.y, s.y + s.h, '#dfe5e3', '#c3ceca') : grad(s.y, s.y + s.h, '#eedfc4', '#dfc9a3')
      ctx.save()
      if (front || tapiz) { ctx.shadowColor = 'rgba(58,47,30,.28)'; ctx.shadowBlur = fs * 0.16 * scale; ctx.shadowOffsetY = fs * 0.08 * scale }
      rr(s.x, s.y, s.w, s.h, fabric ? Math.min(4.5, s.h / 3) : tapiz ? 1.2 : front ? 0.9 : 0.3); ctx.fill()
      ctx.restore()
      ctx.strokeStyle = fabric ? '#8d9a96' : s.role === 'zoclo' ? '#2c2c2e' : s.role === 'body' ? '#b4ab9b' : '#8b7654'
      ctx.lineWidth = s.role === 'body' ? sw * 1.3 : sw * 0.8
      ctx.stroke()
      if (front && !tapiz && s.w > 12 && s.h > 8) for (const k of [1, 2]) {
        const gy = s.y + (s.h * k) / 3
        ctx.save(); ctx.globalAlpha = 0.45; ctx.strokeStyle = '#b99f73'; ctx.lineWidth = sw * 0.5
        ctx.beginPath(); ctx.moveTo(X(s.x + 2), Y(gy)); ctx.quadraticCurveTo(X(s.x + 2 + s.w / 4), Y(gy - 1.2), X(s.x + s.w / 2), Y(gy)); ctx.quadraticCurveTo(X(s.x + (s.w * 3) / 4 - 2), Y(gy + 1.2), X(s.x + s.w - 2), Y(gy)); ctx.stroke(); ctx.restore()
      }
    } else if (s.t === 'line') {
      if (s.role === 'handle') {
        if (tapiz) { ctx.fillStyle = '#97a5a1'; ctx.beginPath(); ctx.arc(X((s.x1 + s.x2) / 2), Y(s.y1), 0.95 * scale, 0, Math.PI * 2); ctx.fill() }
        else line(s.x1, s.y1, s.x2, s.y2, INK, sw * 2.4)
      } else if (s.role === 'tube') {
        const t = tube++, len = s.x2 - s.x1, n = Math.max(1, Math.floor(len / 11))
        line(s.x1, s.y1, s.x2, s.y2, '#8f969d', 2.4 * scale)
        for (let k = 0; k < n; k++) {
          const cx = s.x1 + (len * (k + 0.5)) / n, gw = Math.min(9, len / n - 1.5), gh = Math.min(t % 2 ? 44 : 62 + ((k * 7) % 3) * 8, Math.max(10, H - s.y1 - 14))
          line(cx, s.y1, cx, s.y1 + 3.5, '#6b7280', sw * 0.6)
          ctx.beginPath(); ctx.moveTo(X(cx - gw / 2), Y(s.y1 + 7.5)); ctx.lineTo(X(cx), Y(s.y1 + 3.5)); ctx.lineTo(X(cx + gw / 2), Y(s.y1 + 7.5)); ctx.stroke()
          ctx.save(); ctx.globalAlpha = 0.92; ctx.fillStyle = GARMENTS[(k + t) % 4]; rr(cx - gw / 2, s.y1 + 7.5, gw, gh, 1.6); ctx.fill(); ctx.restore()
        }
      } else line(s.x1, s.y1, s.x2, s.y2, s.role === 'shelf' ? '#cdbd9d' : '#b4ab9b', s.role === 'shelf' ? 1.7 * scale : sw)
    } else if (s.role === 'note') {
      const top = s.y < 0, size = fs * 0.74 * scale
      text(ctx, top && /^[\d.]+$/.test(s.text) ? `${s.text} cm` : s.text, X(s.x), Y(top ? -fs * 1.05 : s.y), { size, weight: 600, color: '#6e6e73', align: 'center' })
    }
  }
  // cotas con flechas y la medida en una pastilla
  const dims = sk.shapes.filter((h): h is Extract<Sketch['shapes'][number], { t: 'text' }> => h.t === 'text' && h.role === 'dim')
  const pill = (cx: number, cy: number, label: string, vert: boolean) => {
    const size = fs * 0.92 * scale, w = label.length * size * 0.6 + size, hh = size * 1.6
    ctx.save(); ctx.translate(X(cx), Y(cy)); if (vert) ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(-w / 2, -hh / 2, w, hh, hh / 2); ctx.fill()
    text(ctx, label, 0, size * 0.35, { size, weight: 700, color: '#ffffff', align: 'center' })
    ctx.restore()
  }
  const a = fs * 0.42
  const tri = (px: number, py: number, dx: number, dy: number) => { ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(X(px), Y(py)); ctx.lineTo(X(px + dx * a - dy * a * 0.55), Y(py + dy * a - dx * a * 0.55)); ctx.lineTo(X(px + dx * a + dy * a * 0.55), Y(py + dy * a + dx * a * 0.55)); ctx.closePath(); ctx.fill() }
  if (dims[0]) { const dy = H + fs * 1.7; line(0, dy, fw, dy, INK, sw * 0.8); line(0, dy - fs * 0.5, 0, dy + fs * 0.5, INK, sw * 0.8); line(fw, dy - fs * 0.5, fw, dy + fs * 0.5, INK, sw * 0.8); tri(0, dy, 1, 0); tri(fw, dy, -1, 0); pill(fw / 2, dy, dims[0].text, false) }
  if (dims[1]) { const dx = -fs * 1.9; line(dx, dy1, dx, dy2, INK, sw * 0.8); line(dx - fs * 0.5, dy1, dx + fs * 0.5, dy1, INK, sw * 0.8); line(dx - fs * 0.5, dy2, dx + fs * 0.5, dy2, INK, sw * 0.8); tri(dx, dy1, 0, 1); tri(dx, dy2, 0, -1); pill(dx, (dy1 + dy2) / 2, dims[1].text, true) }
  if (person) {
    const px = W + fs * 1.2 + 22
    ctx.fillStyle = '#c9c9d1'
    ctx.beginPath(); ctx.arc(X(px), Y(H - 153), 11 * scale, 0, Math.PI * 2); ctx.fill()
    for (const [bx, by, bw, bh, br] of [[px - 17, H - 138, 34, 64, 9], [px - 16, H - 80, 14, 80, 6], [px + 2, H - 80, 14, 80, 6], [px - 26, H - 136, 9, 58, 4.5], [px + 17, H - 136, 9, 58, 4.5]]) { rr(bx, by, bw, bh, br); ctx.fill() }
    text(ctx, '1.65 m', X(px), Y(H - 170), { size: fs * 0.66 * scale, weight: 600, color: '#8e8e93', align: 'center' })
  }
  rows.forEach((r, ri) => {
    let cx = -pad.l + fullW / 2 - r.reduce((t, c) => t + c.w + fs * 0.4, -fs * 0.4) / 2
    const cy = H + fs * 3.3 + ri * fs * 1.9
    for (const c of r) {
      ctx.fillStyle = '#f2f2f7'; rr(cx, cy, c.w, fs * 1.5, fs * 0.75); ctx.fill()
      const size = fs * 0.72 * scale
      text(ctx, c.n, X(cx + c.w / 2), Y(cy + fs * 0.75) + size * 0.35, { size, weight: 600, color: '#48484a', align: 'center' })
      cx += c.w + fs * 0.4
    }
  })
  ctx.restore()
  return fullH * scale
}

/** La hoja de bocetos que acompaña a la cotización. Con `fit` mide solo lo que ocupa (para la imagen). */
function sketchPage(d: QuoteDoc, fit: boolean, page: number, pages: number): HTMLCanvasElement {
  const list = d.sketches ?? []
  const each = Math.min(460, (PAGE.h - 150 - FOOT_GAP) / list.length - 34)
  const draw = (h: number) => {
    const { canvas, ctx } = newCanvas(PAGE.w, h)
    let y = 44
    text(ctx, list.length === 1 ? quoteWords(d).sketch : quoteWords(d).sketches, M, y, { size: 9.5, weight: 700, color: C.sage, track: 2.5 })
    text(ctx, `${quoteWords(d).quote} ${d.numberLabel}`, PAGE.w - M, y, { size: 9, color: C.muted, align: 'right' })
    hline(ctx, M, PAGE.w - M, y + 12, C.gold, 1)
    y += 34
    for (const s of list) {
      text(ctx, s.title, M, y, { size: 10.5, weight: 700 })
      y += 10
      y += drawSketch(ctx, s.sketch, M, y, PAGE.w - 2 * M, each) + 24
    }
    text(ctx, quoteWords(d).sketchNote, M, y, { size: 8.5, color: C.muted })
    if (!fit) footer(ctx, d, page, pages, h)
    return { canvas, end: y + 20 }
  }
  const full = draw(PAGE.h)
  return fit ? draw(Math.min(PAGE.h, Math.ceil(full.end))).canvas : full.canvas
}

/** La hoja con las fotos del espacio (las que se marcaron con medidas en la visita). */
function photoPage(d: QuoteDoc, shots: HTMLImageElement[], fit: boolean, page: number, pages: number): HTMLCanvasElement {
  const W = quoteWords(d)
  const maxW = PAGE.w - 2 * M
  const maxH = (PAGE.h - 150 - FOOT_GAP) / shots.length - 20
  const draw = (h: number) => {
    const { canvas, ctx } = newCanvas(PAGE.w, h)
    let y = 44
    text(ctx, W.space, M, y, { size: 9.5, weight: 700, color: C.sage, track: 2.5 })
    text(ctx, `${W.quote} ${d.numberLabel}`, PAGE.w - M, y, { size: 9, color: C.muted, align: 'right' })
    hline(ctx, M, PAGE.w - M, y + 12, C.gold, 1)
    y += 30
    for (const img of shots) {
      const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight)
      const w = img.naturalWidth * k
      const hh = img.naturalHeight * k
      ctx.drawImage(img, M + (maxW - w) / 2, y, w, hh)
      y += hh + 20
    }
    text(ctx, W.spaceNote, M, y, { size: 8.5, color: C.muted })
    if (!fit) footer(ctx, d, page, pages, h)
    return { canvas, end: y + 20 }
  }
  const full = draw(PAGE.h)
  return fit ? draw(Math.min(PAGE.h, Math.ceil(full.end))).canvas : full.canvas
}

export async function quoteImage(d: QuoteDoc, logo?: string): Promise<Blob> {
  return toPng(stack(await renderQuotePages(d, logo, true)))
}

export async function quoteDesignedPdf(d: QuoteDoc, logo?: string): Promise<Uint8Array> {
  const pages = await renderQuotePages(d, logo)
  return buildImagePdf(await Promise.all(pages.map(toJpeg)), PAGE.w, PAGE.h)
}

/**
 * Etiquetas de corte: una por pieza, numeradas igual que en el dibujo de cada hoja («H2-5» = hoja 2 de melamina, pieza 5; «F1-2» = hoja 1 de fondo),
 * 24 por página carta, para pegarlas al cortar y no revolver piezas.
 */
export async function cutLabelsPdf(title: string, groups: { label: string; sheets: { pieces: { name: string; w: number; h: number }[] }[] }[]): Promise<Uint8Array> {
  const labels = groups.flatMap((g) => g.sheets.flatMap((sh, si) => sh.pieces.map((p, pi) => ({ code: `${g.label.startsWith('Fondo') ? 'F' : 'H'}${si + 1}-${pi + 1}`, name: p.name, size: `${p.w} × ${p.h} cm`, material: g.label }))))
  const COLS = 3
  const ROWS = 8
  const W = (PAGE.w - 2 * 24) / COLS
  const H = (PAGE.h - 2 * 30) / ROWS
  const pages: HTMLCanvasElement[] = []
  for (let start = 0; start < Math.max(1, labels.length); start += COLS * ROWS) {
    const { canvas, ctx } = newCanvas(PAGE.w, PAGE.h)
    labels.slice(start, start + COLS * ROWS).forEach((l, i) => {
      const x = 24 + (i % COLS) * W
      const y = 30 + Math.floor(i / COLS) * H
      ctx.strokeStyle = C.line
      ctx.lineWidth = 1
      ctx.setLineDash([3, 3])
      ctx.strokeRect(x + 3, y + 3, W - 6, H - 6)
      ctx.setLineDash([])
      text(ctx, l.code, x + 12, y + 28, { size: 17, weight: 800 })
      text(ctx, l.size, x + W - 12, y + 27, { size: 11.5, weight: 700, align: 'right' })
      wrap(ctx, l.name, W - 24, 10, 600).slice(0, 2).forEach((t, k) => text(ctx, t, x + 12, y + 46 + k * 12, { size: 10, weight: 600 }))
      text(ctx, l.material, x + 12, y + H - 22, { size: 8, color: C.muted })
      wrap(ctx, title, W - 24, 7.5).slice(0, 1).forEach((t) => text(ctx, t, x + 12, y + H - 12, { size: 7.5, color: C.muted }))
    })
    pages.push(canvas)
  }
  return buildImagePdf(await Promise.all(pages.map(toJpeg)), PAGE.w, PAGE.h)
}

// ───────────────────────────── Comprobante (formato angosto) ─────────────────────────────

const RW = 380

export async function renderReceipt(r: Receipt, logoSrc?: string): Promise<HTMLCanvasElement> {
  const logo = await ready(documentLogoSrc(logoSrc))
  const money = (c: number) => formatMoney(c, r.currency)
  const measure = newCanvas(1, 1).ctx
  const P = 26
  const items = r.lines.length
    ? r.lines.map((l) => ({ name: wrap(measure, `${formatQuantity(l.quantity)} × ${l.name}`, RW - 2 * P - 110, 10.5, 600), total: money(l.totalCents), note: l.discountCents ? `Descuento −${money(l.discountCents)}` : '' }))
    : [{ name: wrap(measure, r.concept || 'Venta', RW - 2 * P - 110, 10.5, 600), total: money(r.totalCents), note: '' }]
  const extra = [r.customer && `Cliente: ${r.customer}`].filter(Boolean) as string[]
  const credit = r.credit
    ? [
        ...(r.credit.paidCents > 0 ? [['Anticipo', money(r.credit.paidCents)]] : []),
        ['Saldo pendiente', money(r.credit.remainingCents)],
        ...(r.credit.dueLabel && !r.restNote ? [['Fecha de liquidación', r.credit.dueLabel]] : []),
      ]
    : []
  // Se dibuja en una hoja alta y al final se recorta a lo que ocupó.
  const { canvas, ctx } = newCanvas(RW, 2400)

  ctx.fillStyle = C.night
  ctx.fillRect(0, 0, RW, 150)
  hline(ctx, 0, RW, 150, C.gold, 3)
  drawLogo(ctx, logo, RW / 2, 12, 230, 126, 'center')

  let y = 150 + 34
  text(ctx, r.title.toUpperCase(), RW / 2, y, { size: 9.5, weight: 700, color: C.sage, align: 'center', track: 2.5 })
  text(ctx, r.businessName, RW / 2, y + 22, { size: 13, weight: 700, align: 'center' })
  const meta = [`Folio ${r.folio}`, r.dateLabel].join(' · ')
  text(ctx, meta, RW / 2, y + 40, { size: 9.5, color: C.muted, align: 'center' })
  if (r.businessPhone) text(ctx, `Tel. ${r.businessPhone}`, RW / 2, y + 54, { size: 9.5, color: C.muted, align: 'center' })
  y += 70
  extra.forEach((t) => {
    text(ctx, t, P, y, { size: 10, weight: 600 })
    y += 15
  })
  y += 8
  hline(ctx, P, RW - P, y)
  y += 6
  for (const i of items) {
    let ty = y + 16
    i.name.forEach((t, k) => text(ctx, t, P, ty + k * 14, { size: 10.5, weight: 600 }))
    text(ctx, i.total, RW - P, ty, { size: 10.5, weight: 700, align: 'right' })
    ty += i.name.length * 14 - 2
    if (i.note) text(ctx, i.note, P, ty, { size: 9, color: C.expense })
    y += 16 + i.name.length * 14 + (i.note ? 12 : 0)
  }
  y += 8
  roundRect(ctx, P, y, RW - 2 * P, 46, 10, C.night)
  text(ctx, 'TOTAL', P + 14, y + 28, { size: 10, weight: 700, color: C.gold, track: 2 })
  text(ctx, money(r.totalCents), RW - P - 14, y + 31, { size: 19, weight: 800, color: '#ffffff', align: 'right' })
  y += 62
  text(ctx, 'Pago', P, y, { size: 10, color: C.muted })
  text(ctx, r.payment, RW - P, y, { size: 10, weight: 700, align: 'right', color: C.ink })
  y += 18
  for (const [label, value] of credit) {
    text(ctx, label, P, y, { size: 10, color: C.muted })
    text(ctx, value, RW - P, y, { size: 10, weight: 700, align: 'right' })
    y += 18
  }
  y += 8
  hline(ctx, P, RW - P, y, C.gold)
  for (const t of [r.restNote, r.deliveryLabel, r.warranty].flatMap((s) => (s ? wrap(ctx, s, RW - 2 * P, 10, 600) : []))) {
    text(ctx, t, RW / 2, y + 22, { size: 10, weight: 600, align: 'center' })
    y += 18
  }
  text(ctx, r.thanks, RW / 2, y + 26, { size: 11, weight: 700, align: 'center' })
  const H = Math.ceil(y + 48)
  const out = newCanvas(RW, H)
  out.ctx.drawImage(canvas, 0, 0, canvas.width, H * SCALE, 0, 0, RW, H)
  return out.canvas
}

export async function receiptImage(r: Receipt, logo?: string): Promise<Blob> {
  return toPng(await renderReceipt(r, logo))
}

export async function receiptDesignedPdf(r: Receipt, logo?: string): Promise<Uint8Array> {
  const canvas = await renderReceipt(r, logo)
  return buildImagePdf([await toJpeg(canvas)], canvas.width / SCALE, canvas.height / SCALE)
}
