// Revisión antes de enviar una cotización: errores y olvidos comunes, y si el precio se sale de lo que sí se ha vendido
// en trabajos parecidos. Son reglas (no manda nada a internet), así que sale al instante y sin costo.
import { categoryLabel, categoryOf } from './galleryCats'
import { quoteMaterialCents } from './jobProfit'
import type { Business, Quote, QuoteItem } from './types'

export type CheckLevel = 'error' | 'aviso' | 'dato'
export type QuoteWarning = { level: CheckLevel; text: string; /** Se arregla con un toque: poner la entrega que sale hoy. */ fix?: 'entrega' }

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0
}

/** Precio por unidad de medida de una cotización del cotizador (por metro o por pieza), sin IVA. */
const unitPrice = (q: Quote) => (q.quoter && q.quoter.q > 0 ? q.subtotalCents / q.quoter.q : 0)

export function checkQuote(o: { quote: Quote; items: QuoteItem[]; business: Business; all: Quote[]; today: string; hasPhone: boolean; fmt: (cents: number) => string; /** La entrega que saldría hoy con la carga del taller. */ deliveryNow?: { from: string; to: string; text: string } }): QuoteWarning[] {
  const { quote: q, items, all, today, fmt } = o
  const out: QuoteWarning[] = []
  const add = (level: CheckLevel, text: string, fix?: QuoteWarning['fix']) => out.push({ level, text, ...(fix && { fix }) })
  const words = `${q.title} ${items.map((i) => i.name).join(' ')} ${q.notes}`.toLowerCase()

  if (!items.length || q.totalCents <= 0) add('error', 'La cotización está en ceros: no tiene artículos con precio.')
  for (const i of items) if (i.unitPriceCents <= 0) add('error', `«${i.name}» va sin precio.`)
  if (q.validUntil < today && q.status === 'pending') add('error', 'La vigencia ya pasó: cambia la fecha antes de mandarla.')

  const cost = q.quoter?.costCents ?? 0
  if (cost > 0) {
    if (q.subtotalCents < cost) add('error', `Estás cobrando menos de lo que te cuesta: el costo es ${fmt(cost)} y cobras ${fmt(q.subtotalCents)} sin IVA.`)
    else if ((q.subtotalCents - cost) / cost < 0.15) add('aviso', `La ganancia es de solo ${Math.round(((q.subtotalCents - cost) / cost) * 100)} % sobre el costo (${fmt(q.subtotalCents - cost)}).`)
  }

  // Contra lo que sí se vendió del mismo tipo de trabajo.
  if (q.quoter && unitPrice(q) > 0) {
    const sold = all.filter((x) => x.id !== q.id && !x.deletedAt && x.quoter?.type === q.quoter!.type && (x.status === 'accepted' || x.status === 'converted') && unitPrice(x) > 0)
    if (sold.length >= 2) {
      const m = median(sold.map(unitPrice))
      const diff = Math.round((unitPrice(q) / m - 1) * 100)
      if (diff <= -20) add('aviso', `Va ${-diff} % más barata que tus ${sold.length} trabajos parecidos ya vendidos (normal: ${fmt(Math.round(m))} por unidad).`)
      else if (diff >= 30) add('dato', `Va ${diff} % más cara que tus ${sold.length} trabajos parecidos ya vendidos; si el cliente duda, ahí tienes margen.`)
    }
  } else if (!q.quoter && q.totalCents > 0) {
    const cat = categoryOf(q.title)
    const same = all.filter((x) => x.id !== q.id && !x.deletedAt && categoryOf(x.title) === cat && (x.status === 'accepted' || x.status === 'converted') && x.totalCents > 0)
    if (cat !== 'otro' && same.length >= 3) {
      const m = median(same.map((x) => x.totalCents))
      if (q.totalCents < m * 0.5) add('aviso', `Es menos de la mitad de lo que normalmente cobras en ${categoryLabel(cat).toLowerCase()} (${fmt(Math.round(m))}). Revisa que no falte nada.`)
    }
  }

  if (!q.advanceCents && q.totalCents >= 300000) add('aviso', 'No pide anticipo. En muebles a la medida conviene pedirlo para comprar el material.')
  // El Cotizador ya sugiere un anticipo que cubre el material: esto avisa cuando se bajó a mano.
  if (q.advanceCents > 0 && q.advanceCents < q.totalCents) {
    const material = quoteMaterialCents(o.business, q)
    if (material && q.advanceCents < material) add('aviso', `El anticipo (${fmt(q.advanceCents)}) no alcanza para el material (${fmt(material)}): pondrías el resto de tu bolsa.`)
  }
  if (!o.hasPhone) add('dato', 'El cliente no tiene teléfono guardado: no podrás mandársela por WhatsApp con un toque.')
  if (!q.color && q.quoter && /closet|cocina|mueble|ropero|librero|escritorio|barra|recep/.test(words)) add('dato', 'No tiene color o acabado elegido (Muestrario → escoger color).')
  if (/cocina/.test(words) && !/cubierta|granito|cuarzo|postformado/.test(words)) add('aviso', 'Es una cocina y no dice nada de la cubierta: aclara si va incluida o no.')
  if (/closet|cocina|ropero|recep|mostrador|barra/.test(words) && !/instalaci[oó]n|instalad|coloca/.test(words)) add('dato', 'No dice si incluye la instalación.')
  if (/\bled\b|luz|iluminaci/.test(words) && !items.some((i) => /led|luz|iluminaci/i.test(i.name)) && !q.quoter?.recep && !q.quoter?.base) add('aviso', 'Se menciona luz LED pero no hay un renglón que la cobre.')
  if (!/garant[ií]a/.test(words)) add('dato', 'No menciona la garantía.')
  const delivery = q.quoter?.delivery ?? ''
  if (!delivery && !/entrega|d[ií]as h[aá]biles|semanas/.test(words)) add('dato', 'No dice el tiempo de entrega.')
  // La entrega se puso sola por la carga del taller: se avisa cuando lo más pronto que saldría hoy ya pasa de lo prometido.
  const now = o.deliveryNow
  const promised = q.quoter?.deliveryAuto ? q.quoter.deliveryTo : undefined
  if (now && promised && !q.job && (q.status === 'pending' || q.status === 'accepted') && (now.from > promised || promised < today)) add('aviso', `La entrega que dice (${delivery}) ya no sale con tu carga de hoy: sería ${now.text}.`, 'entrega')
  return out
}
