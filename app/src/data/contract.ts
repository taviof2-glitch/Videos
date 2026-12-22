import { db } from './db'
import { formatMoney } from './money'
import { cantidad } from './quantity'
import type { Business, Contact, Quote, QuoteContract, QuoteItem } from './types'

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** '2026-12-04' → '4 de diciembre de 2026'. */
export const longDate = (d: string) => { const [y, m, day] = d.split('-').map(Number); return y && m && day ? `${day} de ${MONTHS[m - 1]} de ${y}` : d }

/** Día en que se firmó, en la hora del teléfono (no en UTC). */
export const signedDay = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : longDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) }

/** Contrato nuevo con lo que ya dice la cotización (entrega y garantía de la obra si las tiene). */
export function newContract(business: Pick<Business, 'address'>, quote: Quote, today: string): QuoteContract {
  return { date: today, place: (business.address || '').split(',').slice(-2).join(',').trim() || 'Tepatitlán de Morelos, Jalisco', deliveryDate: quote.job?.deliveryDate ?? '', warrantyMonths: quote.job?.warrantyMonths ?? 12, extra: '' }
}

export type ContractDoc = { title: string; intro: string; clauses: { title: string; text: string }[]; closing: string }

/** El texto del contrato, cláusula por cláusula, armado con los datos de la cotización. */
export function contractDoc(business: Pick<Business, 'name' | 'address' | 'phone' | 'currency'>, quote: Quote, items: Pick<QuoteItem, 'name' | 'quantity' | 'unit'>[], contact: Pick<Contact, 'name' | 'address' | 'phone'> | undefined, c: QuoteContract, folio: string): ContractDoc {
  const money = (n: number) => formatMoney(n, business.currency)
  const client = contact?.name?.trim() || 'EL CLIENTE'
  const rest = Math.max(0, quote.totalCents - quote.advanceCents)
  const work = items.length ? items.map((i) => `${cantidad(i.quantity, i.unit || 'pieza')} · ${i.name}`).join('; ') : quote.title
  const clauses: ContractDoc['clauses'] = [
    { title: 'Trabajo', text: `El taller fabricará${quote.title ? ` «${quote.title}»` : ''} según la cotización ${folio}, que forma parte de este contrato: ${work}.${quote.color ? ` Color o acabado: ${quote.color}.` : ''}${contact?.address ? ` Se entrega e instala en: ${contact.address}.` : ''}` },
    { title: 'Precio', text: `El precio total es de ${money(quote.totalCents)}${quote.taxCents > 0 ? ' (IVA incluido)' : ''}.` },
    { title: 'Forma de pago', text: quote.advanceCents > 0 ? `Anticipo de ${money(quote.advanceCents)} al firmar, para comprar el material. El resto, ${money(rest)}, se paga al entregar${quote.payBy ? ` (a más tardar el ${longDate(quote.payBy)})` : ''}. El trabajo empieza cuando se recibe el anticipo.` : `El total se paga al entregar${quote.payBy ? ` (a más tardar el ${longDate(quote.payBy)})` : ''}.` },
    { title: 'Entrega', text: `${c.deliveryDate ? `La fecha de entrega es el ${longDate(c.deliveryDate)}.` : 'La fecha de entrega se acuerda al recibir el anticipo.'} La fecha se recorre si el cliente cambia el diseño, si el lugar no está listo para instalar o si se atrasa un pago.` },
    { title: 'Cambios', text: 'Cualquier cambio de medidas, material o diseño después de firmar se cotiza aparte y se acepta por escrito antes de hacerlo. Puede mover el precio y la fecha de entrega.' },
    { title: 'Cancelación', text: 'Si el cliente cancela cuando ya se compró material o se empezó a cortar, el anticipo cubre el material comprado y el trabajo hecho; lo que sobre se le devuelve.' },
    { title: 'Garantía', text: c.warrantyMonths > 0 ? `El taller da ${c.warrantyMonths} ${c.warrantyMonths === 1 ? 'mes' : 'meses'} de garantía desde la entrega, por defectos de fabricación e instalación. No cubre humedad, golpes, mal uso ni cambios hechos por otras personas.` : 'Este trabajo no lleva garantía.' },
    { title: 'Propiedad', text: 'Los muebles son del taller hasta que se termine de pagar el total.' },
  ]
  if (c.extra.trim()) clauses.push({ title: 'Acuerdos especiales', text: c.extra.trim() })
  return {
    title: 'Contrato de fabricación e instalación de muebles',
    intro: `En ${c.place}, el ${longDate(c.date)}, ${business.name} («el taller»)${business.address ? `, con domicilio en ${business.address}` : ''}${business.phone ? `, tel. ${business.phone}` : ''}, y ${client} («el cliente»)${contact?.phone ? `, tel. ${contact.phone}` : ''}, acuerdan lo siguiente:`,
    clauses,
    closing: 'Las dos partes leyeron este contrato y están de acuerdo.',
  }
}

/** El contrato como texto corrido (para WhatsApp o copiar). */
export function contractText(d: ContractDoc): string {
  return [d.title.toUpperCase(), '', d.intro, '', ...d.clauses.map((x, i) => `${i + 1}. ${x.title}. ${x.text}`), '', d.closing].join('\n')
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
/** Cuerpo HTML para imprimir o guardar como PDF, con las firmas. */
export function contractHtml(d: ContractDoc, c: QuoteContract, business: string, client: string): string {
  const sig = (name: string, img?: string, when?: string) => `<div style="flex:1;text-align:center">${img ? `<img src="${img}" alt="Firma" style="height:26mm;max-width:100%">` : '<div style="height:26mm"></div>'}<div style="border-top:1px solid #000;padding-top:2mm">${esc(name)}${when ? `<br><small>Firmó el ${esc(when)}</small>` : ''}</div></div>`
  return `<h1 style="text-align:center">${esc(d.title)}</h1><p>${esc(d.intro)}</p><ol style="padding-left:5mm">${d.clauses.map((x) => `<li style="margin:0 0 3mm"><b>${esc(x.title)}.</b> ${esc(x.text)}</li>`).join('')}</ol><p>${esc(d.closing)}</p><div style="display:flex;gap:12mm;margin-top:10mm">${sig(business)}${sig(c.signer || client, c.signature, c.signedAt ? signedDay(c.signedAt) : undefined)}</div>`
}

/** Guarda, cambia o quita (undefined) el contrato de una cotización. */
export async function setContract(quoteId: string, c: QuoteContract | undefined): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q) return
  const { contract: _old, ...rest } = q
  await db.quote.put({ ...rest, ...(c && { contract: c }), updatedAt: new Date().toISOString() } as Quote)
}
