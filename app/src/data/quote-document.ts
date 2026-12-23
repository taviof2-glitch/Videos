import { specTitle } from './cutlist'
import { payLines } from './payinfo'
import { simpleClosetSketch, sketch, type Sketch } from './sketch'
import { simpleSummary, TAPIZ_KEY } from './quoter'
import { nidoSketch, nidoSummary } from './nido'
import { baseTitle, baseTitleMm } from './bases'
import { isVanity, vanitySketch } from './vanity-sketch'
import { tapizName, tapizSketch, tapizSummary, type TapizSpec } from './tapiz'
import { formatDay } from './dates'
import { docNumber } from './folio'
import { formatMoney } from './money'
import { buildPdf, layoutLine, LETTER_PAPER, twoColumns, wrapText, type PdfImage, type PdfLine } from './pdf'
import { cantidad, formatQuantity } from './quantity'
import { billedQuantity, isAreaItem, quoteLineDiscount, quoteLineGross } from './quotes'
import type { Business, Contact, Quote, QuoteItem } from './types'

/** Columnas del documento de cotización en hoja carta (80 columnas a 11 pt llenan el ancho útil). */
export const QUOTE_COLS = 80
const NAME_W = 38
const QTY_W = 12
const PRICE_W = 13
const TOTAL_W = 14

export type QuoteDoc = {
  businessName: string
  /** Datos para pagar (CLABE…) y opciones para el cliente. */
  pay: string[]
  options: { name: string; priceCents: number; desc: string }[]
  /** La opción que eligió el cliente (posición en `options`). */
  chosenOption?: number
  businessPhone: string
  businessAddress: string
  number: number
  /** «#8» o, mientras el servidor no asigna el número, «P-3F9A2C». */
  numberLabel: string
  title: string
  dateLabel: string
  validLabel: string
  customer: string
  lines: {
    name: string
    unit: string
    /** Lo que se cobra: piezas o m². */
    quantity: number
    unitPriceCents: number
    grossCents: number
    discountCents: number
    /** "10%" si el descuento fue en porcentaje. */
    discountLabel: string
    /** Medidas de un artículo por área, p. ej. "3 pza de 0.9 × 2 m". */
    detail: string
  }[]
  grossCents: number
  discountCents: number
  subtotalCents: number
  taxRate: number
  taxCents: number
  totalCents: number
  advanceCents: number
  payByLabel: string
  notes: string
  currency: string
  /** Bocetos de muestra de los muebles, si se eligió incluirlos. */
  sketches?: { title: string; sketch: Sketch }[]
  /** Fotos del espacio con medidas (salen en una hoja aparte). */
  photos?: string[]
  /** 'en' = el documento sale con los letreros en inglés. */
  lang?: 'en'
}

const ES = {
  quote: 'Cotización', date: 'Fecha', validUntil: 'Vigente hasta el', cont: '(continuación)', desc: 'DESCRIPCIÓN', qty: 'CANTIDAD', price: 'PRECIO', amount: 'IMPORTE',
  thanks: 'Gracias por tu preferencia.', page: 'Página', of: 'de', gross: 'Importe', discounts: 'Descuentos', subtotal: 'Subtotal', tax: 'IVA', total: 'Total', advance: 'Anticipo para iniciar', balance: 'Saldo',
  validity: 'Vigencia: hasta el', payBy: 'Fecha estimada de pago', terms: 'CONDICIONES', payHead: 'PARA APARTAR TU FECHA', notes: 'NOTAS', to: 'PARA', from: 'DE', customer: 'Cliente', discount: 'Descuento', tel: 'Tel.',
  sketch: 'BOCETO DE MUESTRA', sketches: 'BOCETOS DE MUESTRA', sketchNote: 'Dibujo ilustrativo, visto de frente. Las medidas finales se confirman en obra.',
  space: 'TU ESPACIO CON MEDIDAS', spaceNote: 'Fotos tomadas en la visita. Las medidas finales se confirman en obra.', options: 'Opciones', optionsHead: 'ELIGE TU OPCIÓN', optionsNote: 'Dinos cuál prefieres y la dejamos en esta cotización.', chosen: 'ELEGIDA', valid: 'Esta cotización es válida hasta el', each: 'c/', forWho: 'Para', adv: 'Anticipo', validText: 'Vigencia hasta el',
}
const EN: typeof ES = {
  quote: 'Quote', date: 'Date', validUntil: 'Valid until', cont: '(continued)', desc: 'DESCRIPTION', qty: 'QUANTITY', price: 'PRICE', amount: 'AMOUNT',
  thanks: 'Thank you for your business.', page: 'Page', of: 'of', gross: 'Amount', discounts: 'Discounts', subtotal: 'Subtotal', tax: 'VAT', total: 'Total', advance: 'Deposit to start', balance: 'Balance',
  validity: 'Valid until', payBy: 'Estimated payment date', terms: 'TERMS', payHead: 'TO BOOK YOUR DATE', notes: 'NOTES', to: 'TO', from: 'FROM', customer: 'Customer', discount: 'Discount', tel: 'Phone',
  sketch: 'SAMPLE SKETCH', sketches: 'SAMPLE SKETCHES', sketchNote: 'Illustrative drawing, front view. Final measurements are confirmed on site.',
  space: 'YOUR SPACE WITH MEASUREMENTS', spaceNote: 'Photos taken during the visit. Final measurements are confirmed on site.', options: 'Options', optionsHead: 'CHOOSE YOUR OPTION', optionsNote: 'Tell us which one you prefer and we will set it on this quote.', chosen: 'CHOSEN', valid: 'This quote is valid until', each: 'per ', forWho: 'For', adv: 'Deposit', validText: 'Valid until',
}
/** Los letreros del documento, en español o en inglés. Lo que escribió el dueño (muebles, notas) sale tal cual. */
export const quoteWords = (d: Pick<QuoteDoc, 'lang'>) => (d.lang === 'en' ? EN : ES)

/** Los muebles tapizados de una cotización del Cotizador (el que se armó y los demás productos), máximo 4 dibujos. */
function tapizSpecs(quote: Quote): TapizSpec[] {
  const s = quote.quoter
  if (!s) return []
  const out = [...(s.lines ?? []).filter((l) => l.form.type === TAPIZ_KEY && l.form.tapiz).map((l) => l.form.tapiz!), ...(s.type === TAPIZ_KEY && s.tapiz ? [s.tapiz] : [])]
  return out.filter((t, i) => out.findIndex((x) => x.kind === t.kind && x.ancho === t.ancho && x.alto === t.alto && x.fondo === t.fondo) === i).slice(0, 4)
}

/** Desde este día el boceto dice sus medidas en centímetros; el de una cotización de antes sale como se mandó. */
const TITULO_CM = '2026-12-24'
/** Los bocetos que le tocan a la cotización por lo que trae (sin ver si el dueño los quitó con `noSketch`). */
export function quoteSketches(quote: Quote): { title: string; sketch: Sketch }[] {
  if (quote.quoter?.sketch && quote.quoter.cut) return [quote.quoter.cut.spec, ...(quote.quoter.cut.more ?? [])].map((spec) => ({ title: specTitle(spec), sketch: sketch(spec) }))
  if (tapizSpecs(quote).length > 0 && !quote.quoter?.cut && !quote.quoter?.simple) return tapizSpecs(quote).map((t) => ({ title: `${tapizName(t)} · ${tapizSummary(t)}`, sketch: tapizSketch(t) }))
  if (quote.quoter?.nido && !quote.quoter.cut && !quote.quoter.simple && !tapizSpecs(quote).length) return [{ title: `Base de cama · ${nidoSummary(quote.quoter.nido)}`, sketch: nidoSketch(quote.quoter.nido) }]
  if (quote.quoter?.sketch && !quote.quoter.cut && quote.quoter.base && isVanity(quote.quoter.base.key)) { const sk = vanitySketch(quote.quoter.base); if (sk) return [{ title: quote.createdAt < TITULO_CM ? baseTitleMm(quote.quoter.base) : baseTitle(quote.quoter.base), sketch: sk }] }
  if (quote.quoter?.sketch && !quote.quoter.cut && quote.quoter.simple) return [{ title: `Clóset sencillo abierto ${simpleSummary(quote.quoter.simple)}`, sketch: simpleClosetSketch(quote.quoter.simple) }]
  return []
}

export function buildQuoteDoc(input: { business: Business; quote: Quote; items: QuoteItem[]; contact?: Contact; lang?: 'en' }): QuoteDoc {
  const { business, quote, items, contact, lang } = input
  const day = (key: string) => (lang === 'en' ? new Date(`${key.slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' }) : formatDay(key))
  return {
    ...(lang && { lang }),
    ...(quote.measurePhotos?.length && { photos: quote.measurePhotos.slice(0, 2) }),
    businessName: business.name,
    pay: payLines(business, lang),
    options: quote.options ?? [],
    ...(quote.chosenOption !== undefined && quote.options?.[quote.chosenOption] && { chosenOption: quote.chosenOption }),
    businessPhone: business.phone,
    businessAddress: business.address,
    number: quote.number,
    numberLabel: docNumber(quote),
    title: quote.title,
    dateLabel: new Date(quote.createdAt).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { timeZone: business.timezone, dateStyle: 'medium' }),
    validLabel: day(quote.validUntil),
    customer: contact?.name ?? '',
    lines: items.map((i) => ({
      name: i.name,
      unit: i.unit,
      quantity: billedQuantity(i),
      unitPriceCents: i.unitPriceCents,
      grossCents: quoteLineGross(i),
      discountCents: quoteLineDiscount(i),
      discountLabel: i.discountType === 'percent' ? `${i.discountValue}%` : '',
      detail: isAreaItem(i) ? `${formatQuantity(i.quantity)} ${lang === 'en' ? 'pcs of' : 'pza de'} ${formatQuantity(i.width!)} × ${formatQuantity(i.height!)} m` : '',
    })),
    grossCents: quote.subtotalCents + (quote.discountCents ?? 0),
    discountCents: quote.discountCents ?? 0,
    subtotalCents: quote.subtotalCents,
    taxRate: quote.taxRate,
    taxCents: quote.taxCents,
    totalCents: quote.totalCents,
    advanceCents: quote.advanceCents ?? 0,
    payByLabel: quote.payBy ? day(quote.payBy) : '',
    notes: quote.notes,
    currency: business.currency,
    ...(!quote.noSketch && quoteSketches(quote).length > 0 && { sketches: quoteSketches(quote) }),
  }
}

const heading = (d: QuoteDoc) => `${quoteWords(d).quote} ${d.numberLabel}${d.title ? ` · ${d.title}` : ''}`

/** Texto para WhatsApp (el asterisco pone negritas allí). */
export function quoteText(d: QuoteDoc): string {
  const money = (c: number) => formatMoney(c, d.currency)
  const W = quoteWords(d)
  const out = [`*${d.businessName}*`, `*${heading(d)}*`, `${W.date}: ${d.dateLabel} · ${W.validText} ${d.validLabel}`]
  if (d.customer) out.push(`${W.forWho}: ${d.customer}`)
  out.push('')
  for (const l of d.lines) {
    out.push(`${formatQuantity(l.quantity)} × ${l.name}${l.detail ? ` [${l.detail}]` : ''} (${money(l.unitPriceCents)} ${W.each}${l.unit}) — ${money(l.grossCents)}`)
    if (l.discountCents) out.push(`   ${W.discount}${l.discountLabel ? ` ${l.discountLabel}` : ''}: -${money(l.discountCents)}`)
  }
  out.push('')
  if (d.discountCents > 0) out.push(`${W.gross}: ${money(d.grossCents)}`, `${W.discounts}: -${money(d.discountCents)}`)
  if (d.taxCents > 0) out.push(`${W.subtotal}: ${money(d.subtotalCents)}`, `${W.tax} ${d.taxRate}%: ${money(d.taxCents)}`)
  out.push(`*${W.total}: ${money(d.totalCents)}*`)
  if (d.advanceCents > 0) out.push(`${W.adv}: ${money(d.advanceCents)}`, `${W.balance}: ${money(d.totalCents - d.advanceCents)}`)
  if (d.payByLabel) out.push(`${W.payBy}: ${d.payByLabel}`)
  if (d.options.length) out.push('', `*${W.options}:*`, ...d.options.map((o) => `• ${o.name}: ${money(o.priceCents)}${o.desc ? ` — ${o.desc}` : ''}`))
  if (d.notes) out.push('', d.notes)
  if (d.pay.length) out.push('', ...d.pay)
  out.push('', `${W.valid} ${d.validLabel}.`)
  return out.join('\n')
}

const SEP: PdfLine = { text: '-'.repeat(QUOTE_COLS) }

function row(name: string, qty: string, price: string, total: string): string {
  return name.padEnd(NAME_W) + ' ' + qty.padStart(QTY_W) + ' ' + price.padStart(PRICE_W) + ' ' + total.padStart(TOTAL_W)
}

/** El documento como líneas monoespaciadas; sirven para el PDF y para la vista previa. */
/** Parte del nombre del archivo: «0008» o «P-3F9A2C». */
const fileNumber = (d: QuoteDoc) => (d.numberLabel.startsWith('#') ? String(d.number).padStart(4, '0') : d.numberLabel)

export function quoteLines(d: QuoteDoc): PdfLine[] {
  const money = (c: number) => formatMoney(c, d.currency)
  const wrap = (text: string, extra: Partial<PdfLine> = {}) => wrapText(text, QUOTE_COLS).map((t): PdfLine => ({ text: t, ...extra }))
  const lines: PdfLine[] = [...wrap(d.businessName, { bold: true })]
  if (d.businessPhone) lines.push(...wrap(`Tel. ${d.businessPhone}`))
  if (d.businessAddress) lines.push(...wrap(d.businessAddress))
  lines.push(SEP, ...wrap(`COTIZACIÓN ${d.numberLabel}${d.title ? ` · ${d.title}` : ''}`, { bold: true }), { text: twoColumns(`Fecha: ${d.dateLabel}`, `Vigencia hasta el ${d.validLabel}`, QUOTE_COLS) })
  if (d.customer) lines.push(...wrap(`Para: ${d.customer}`))
  lines.push(SEP, { text: row('Descripción', 'Cantidad', 'Precio', 'Importe'), bold: true }, SEP)
  for (const l of d.lines) {
    const [first, ...rest] = wrapText(l.name, NAME_W)
    const qty = cantidad(l.quantity, l.unit).slice(0, QTY_W)
    lines.push({ text: row(first, qty, money(l.unitPriceCents), money(l.grossCents)) }, ...rest.map((t): PdfLine => ({ text: t })))
    if (l.detail) lines.push(...wrapText(l.detail, NAME_W - 2).map((t): PdfLine => ({ text: `  ${t}` })))
    if (l.discountCents) lines.push({ text: twoColumns(`  Descuento${l.discountLabel ? ` ${l.discountLabel}` : ''}`, `-${money(l.discountCents)}`, QUOTE_COLS) })
  }
  lines.push(SEP)
  if (d.discountCents > 0) lines.push({ text: twoColumns('Importe', money(d.grossCents), QUOTE_COLS) }, { text: twoColumns('Descuentos', `-${money(d.discountCents)}`, QUOTE_COLS) })
  if (d.taxCents > 0) lines.push({ text: twoColumns('Subtotal', money(d.subtotalCents), QUOTE_COLS) }, { text: twoColumns(`IVA ${d.taxRate}%`, money(d.taxCents), QUOTE_COLS) })
  lines.push({ text: twoColumns('TOTAL', money(d.totalCents), QUOTE_COLS), bold: true })
  if (d.advanceCents > 0) lines.push({ text: twoColumns('Anticipo', money(d.advanceCents), QUOTE_COLS) }, { text: twoColumns('Saldo', money(d.totalCents - d.advanceCents), QUOTE_COLS), bold: true })
  if (d.payByLabel) lines.push(...wrap(`Fecha estimada de pago: ${d.payByLabel}`))
  if (d.options.length) lines.push(SEP, { text: 'Opciones', bold: true }, ...d.options.flatMap((o) => wrap(`${o.name}: ${formatMoney(o.priceCents, d.currency)}${o.desc ? ` — ${o.desc}` : ''}`)))
  if (d.notes) lines.push(SEP, { text: 'Notas', bold: true }, ...wrap(d.notes))
  if (d.pay.length) lines.push(SEP, ...d.pay.flatMap((t, i) => (i === 0 ? [{ text: t, bold: true }] : wrap(t))))
  lines.push(SEP, ...wrap(`Esta cotización es válida hasta el ${d.validLabel}.`, { align: 'center' }), { text: 'Gracias por tu preferencia.', align: 'center' })
  return lines
}

/** PDF en hoja carta, con páginas numeradas si la cotización es larga. */
export const quotePdf = (d: QuoteDoc, logo?: PdfImage): Uint8Array => buildPdf(quoteLines(d), QUOTE_COLS, LETTER_PAPER, logo)
export const quotePreview = (d: QuoteDoc) => quoteLines(d).map((l) => ({ text: layoutLine(l, QUOTE_COLS), bold: !!l.bold }))
export const quoteFileName = (d: QuoteDoc) => `cotizacion-${fileNumber(d)}.pdf`
export const quoteImageName = (d: QuoteDoc) => `cotizacion-${fileNumber(d)}.png`
