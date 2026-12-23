// La página de la cotización que ve el cliente (/c/<código>, api/cotizacion.ts), con el servidor simulado.
import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../../api/cotizacion'
import { formatMoney } from '../data/money'
import { quoteLineNet } from '../data/quotes'

const TOKEN = 'tok_pagina_1234567890'
const base = {
  business: { name: 'House Lite', phone: '3781234567', currency: 'MXN', payInfo: { bank: 'BBVA', clabe: '012345678901234567' } },
  number: 7, title: 'Cocina', status: 'pending', validUntil: '2099-12-31', totalCents: 1000000, advanceCents: 500000,
  options: [{ name: 'Básica', priceCents: 1000000, desc: '' }, { name: 'Media', priceCents: 1150000, desc: '' }],
  items: [{ name: 'Cocina integral', quantity: 1, unitPriceCents: 1000000 }],
}

/** Abre la página con la cotización dada. Devuelve el HTML y las funciones del servidor que se llamaron. */
async function open(quote: Record<string, unknown>, method = 'GET', body?: string, after?: Record<string, unknown>) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const fn = url.split('/rpc/')[1]
    calls.push(fn)
    if (fn === 'public_accept_quote' && after) {
      quote = after
      return { ok: true, json: async () => ({ ok: true, business: 'b1' }) }
    }
    return { ok: true, json: async () => (fn === 'public_quote' ? quote : { ok: false }) }
  })
  let html = ''
  const res = { status: () => res, setHeader: () => undefined, send: (b: string) => void (html = b) }
  await handler({ method, query: { t: TOKEN }, body }, res)
  return { html, calls }
}
afterEach(() => vi.unstubAllGlobals())

describe('página de la cotización para el cliente', () => {
  it('pendiente y vigente: deja aceptar, sin ninguna opción marcada de antemano', async () => {
    const { html } = await open(base)
    expect(html).toContain('Acepto la cotización')
    expect(html).toContain('Vigente hasta el 31 de diciembre')
    expect(html).not.toContain('checked')
    expect(html.match(/type="radio" name="o" value="\d" required/g)).toHaveLength(2)
  })

  it('vencida: ya no se puede aceptar (ni mandando el formulario) y ofrece pedir una actualizada', async () => {
    const old = { ...base, validUntil: '2020-01-31' }
    const { html, calls } = await open(old, 'POST', 'o=1')
    expect(calls).not.toContain('public_accept_quote')
    expect(html).toContain('Esta cotización venció el 31 de enero')
    expect(html).not.toContain('Acepto la cotización')
    expect(html).toContain(encodeURIComponent('Hola, quiero actualizar la cotización #7.'))
  })

  it('aceptada con la opción Media sin aplicar: el total y el anticipo son los de esa opción', async () => {
    const { html } = await open({ ...base, status: 'accepted', acceptedOnline: '2026-12-01T10:00:00.000Z', chosenOption: 1 })
    expect(html).toContain('opción Media')
    expect(html).toContain('<span class="total">$11,500.00</span>')
    expect(html).toContain('<span>Anticipo</span><span>$5,750.00</span>')
    expect(html).toContain('<span>Opción Media</span><span>+$1,500.00</span>')
    expect(html).not.toContain('Acepto la cotización')
  })

  it.each([[1508000, '+$3,000.00', '$2,080.00', '$15,080.00'], [928000, '−$2,000.00', '$1,280.00', '$9,280.00']])('opción elegida sin aplicar y con IVA (%i): los renglones suman el total', async (priceCents, dif, iva, suma) => {
    const { html } = await open({ ...base, status: 'accepted', acceptedOnline: '2026-12-01T10:00:00.000Z', totalCents: 1160000, taxCents: 160000, taxRate: 16, options: [{ name: 'Básica', priceCents: 1160000, desc: '' }, { name: 'Media', priceCents, desc: '' }], chosenOption: 1, optionApplied: false })
    expect(html).toContain('$10,000.00')
    expect(html).toContain(`<span>Opción Media</span><span>${dif}</span>`)
    expect(html).toContain(`<span>IVA 16%</span><span>${iva}</span>`)
    expect(html).toContain(`<span class="total">${suma}</span>`)
  })

  it('cuando el taller ya puso ese precio, se muestra tal cual la cotización', async () => {
    const { html } = await open({ ...base, status: 'accepted', acceptedOnline: '2026-12-01T10:00:00.000Z', chosenOption: 1, optionApplied: true, totalCents: 1150001, advanceCents: 575000 })
    expect(html).toContain('<span class="total">$11,500.01</span>')
    expect(html).not.toContain('<span>Opción Media</span>')
  })

  const online = { status: 'accepted', acceptedOnline: '2026-12-01T10:00:00.000Z' }
  const total = (html: string) => [html.match(/class="total">([^<]+)</)?.[1], html.match(/<span>Anticipo<\/span><span>([^<]+)</)?.[1]]

  // Opción Media ya aplicada ($11,500) y luego se le sumó un cambio de $1,000.
  const edited = {
    ...base, ...online, chosenOption: 1, totalCents: 1250000, advanceCents: 600000,
    items: [...base.items, { name: 'Opción Media: Bisagras de cierre suave', quantity: 1, unitPriceCents: 150000 }, { name: 'Cambio: Cajón extra', quantity: 1, unitPriceCents: 100000 }],
  }
  it.each([['sin la migración 0020', {}], ['con la migración 0020', { optionApplied: true }]])('opción aplicada y luego editada, %s: el total y el anticipo guardados', async (_n, flag) => {
    const { html } = await open({ ...edited, ...flag })
    expect(total(html)).toEqual(['$12,500.00', '$6,000.00'])
    expect(html).not.toContain('<span>Opción Media</span>')
  })

  it('sin la migración 0020 y sin poder saberlo (opción más barata, o un total que no es el de ninguna opción): el total guardado', async () => {
    const cheap = { ...base, ...online, chosenOption: 0, totalCents: 1100000, options: [{ name: 'Básica', priceCents: 900000, desc: '' }, { name: 'Media', priceCents: 1100000, desc: '' }] }
    expect(total((await open(cheap)).html)).toEqual(['$11,000.00', '$5,000.00'])
    expect(total((await open({ ...base, ...online, chosenOption: 1, totalCents: 1050000 })).html)).toEqual(['$10,500.00', '$5,000.00'])
  })

  it('con la migración 0020 y la opción más barata sin aplicar: el precio de esa opción', async () => {
    const cheap = { ...base, ...online, chosenOption: 0, optionApplied: false, totalCents: 1100000, advanceCents: 550000, options: [{ name: 'Básica', priceCents: 900000, desc: '' }, { name: 'Media', priceCents: 1100000, desc: '' }] }
    expect(total((await open(cheap)).html)).toEqual(['$9,000.00', '$4,500.00'])
  })

  it('al aceptar en este momento, el total es el de la opción que acaba de elegir, con el servidor anterior o el nuevo', async () => {
    const quote = { ...base, totalCents: 1050000, advanceCents: 525000 }
    for (const flag of [{}, { optionApplied: false }]) {
      const { html } = await open(quote, 'POST', 'o=1', { ...quote, ...online, chosenOption: 1, ...flag })
      expect(total(html)).toEqual(['$11,500.00', '$5,750.00'])
    }
  })

  it('ya convertida en venta: el total guardado, que es el que se cobró', async () => {
    expect(total((await open({ ...base, ...online, status: 'converted', chosenOption: 1, optionApplied: false })).html)).toEqual(['$10,000.00', '$5,000.00'])
  })

  // Las mismas cuentas que hace la app, para que los renglones siempre sumen el total que ve el cliente.
  const closet = { name: 'Clóset', quantity: 1, unitPriceCents: 1000000, discountType: 'percent', discountValue: 10 }, buros = { name: 'Buró', quantity: 2, unitPriceCents: 205000 }
  const cubierta = { name: 'Cubierta', quantity: 2, unitPriceCents: 180000, width: 2.4, height: 0.6 }
  const sinOpciones = { ...base, options: undefined }
  it('con descuento: el renglón ya lo trae y se dice de cuánto es', async () => {
    const { html } = await open({ ...sinOpciones, totalCents: 1310000, items: [closet, buros] })
    expect(html).toContain('10% de descuento: −$1,000.00')
    expect(html).toContain('<span>$9,000.00</span>')
    expect(html).toContain('<span>$4,100.00</span>')
    expect(html).not.toContain('<span>$10,000.00</span>')
  })
  it('por metro cuadrado y con IVA: cada renglón vale lo que se cobra', async () => {
    const { html } = await open({ ...sinOpciones, taxRate: 16, taxCents: 82944, totalCents: 601344, items: [cubierta] })
    expect(html).toContain('2.88 m² de Cubierta')
    expect(html).toContain('2 pza de 2.4 × 0.6 m')
    expect(html).toContain('<span>$5,184.00</span>')
    expect(html).toContain('<span>IVA 16%</span><span>$829.44</span>')
  })
  it('los renglones de la página dan lo mismo que la app', async () => {
    for (const x of [closet, cubierta, { ...cubierta, width: 1.333, height: 0.777, quantity: 3, discountType: 'percent', discountValue: 12.5 }, { ...buros, discountType: 'amount', discountValue: 5050 }]) {
      const cents = quoteLineNet(x as Parameters<typeof quoteLineNet>[0])
      expect((await open({ ...sinOpciones, totalCents: cents, items: [x] })).html).toContain(`<span>${formatMoney(cents, 'MXN')}</span>`)
    }
  })
  it('sin la migración 0022 (no llegan descuentos ni medidas): solo nombres y el total, nunca números que no suman', async () => {
    const { discountType: _t, discountValue: _v, ...viejo } = closet
    const { html } = await open({ ...sinOpciones, totalCents: 1310000, items: [viejo, buros] })
    expect(html).toContain('1 × Clóset')
    expect(html).toContain('<span class="total">$13,100.00</span>')
    expect(html).not.toContain('$10,000.00')
    expect(html).not.toContain('$4,100.00')
  })
})
