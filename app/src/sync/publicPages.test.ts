// Las páginas públicas (/c, /s, /g, /cotiza) con datos maliciosos guardados en el negocio: nada debe salir del atributo o del script.
import { afterEach, describe, expect, it, vi } from 'vitest'
import cotiza from '../../api/cotiza'
import cotizacion from '../../api/cotizacion'
import galeria from '../../api/galeria'
import seguimiento from '../../api/seguimiento'

const TOKEN = 'tok_pagina_1234567890'
const EVIL_IMG = 'data:image/png;base64,AA" onerror="alert(1)'
const GOOD_IMG = 'data:image/jpeg;base64,AAAA'

type Handler = (req: never, res: never) => Promise<unknown>
/** Abre una página con lo que contesta cada función del servidor. Devuelve el HTML y lo que se le mandó a cada función. */
async function open(handler: Handler, answers: Record<string, unknown>, req: Record<string, unknown> = {}) {
  const sent: Record<string, Record<string, unknown>[]> = {}
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const fn = url.split('/rpc/')[1]
    ;(sent[fn] ??= []).push(JSON.parse(init.body) as Record<string, unknown>)
    const answer = typeof answers[fn] === 'function' ? (answers[fn] as (n: number) => unknown)(sent[fn].length) : answers[fn]
    return answer === undefined ? { ok: false, status: 404, json: async () => null } : { ok: true, status: 200, json: async () => answer }
  })
  let html = ''
  let code = 0
  const res = { status: (n: number) => ((code = n), res), setHeader: () => undefined, send: (b: string) => void (html = b) }
  await handler({ method: 'GET', query: { t: TOKEN }, ...req } as never, res as never)
  return { html, code, sent }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('páginas públicas: datos del negocio sin escapar', () => {
  const quote = {
    business: { name: 'House Lite', phone: '3781234567', currency: 'MXN', logo: EVIL_IMG, payInfo: { bank: 'BBVA', clabe: "1');alert(1);('", link: 'javascript:alert(1)' } },
    number: 7, title: 'Cocina', status: 'pending', validUntil: '2099-12-31', totalCents: 1000000, items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 1000000 }],
  }

  it('cotización: un logo con comillas no entra, la CLABE solo lleva números y no va dentro de código, el enlace solo https', async () => {
    const { html } = await open(cotizacion as Handler, { public_quote: quote })
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('onclick')
    expect(html).not.toContain('alert(1)')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<code id="clabe">11</code>')
    expect(html).toContain('id="copiar"')
  })

  it('cotización: CLABE y enlace buenos se muestran, y una moneda rara no tira la página', async () => {
    const ok = { ...quote, business: { ...quote.business, currency: 'pesos', logo: GOOD_IMG, payInfo: { clabe: '012 345 678 901 234 567', link: 'https://pago.example.com/x?a=1&b=2' } } }
    const { html, code } = await open(cotizacion as Handler, { public_quote: ok })
    expect(code).toBe(200)
    expect(html).toContain(`<img src="${GOOD_IMG}" alt="">`)
    expect(html).toContain('<code id="clabe">012345678901234567</code>')
    expect(html).toContain('href="https://pago.example.com/x?a=1&amp;b=2"')
    expect(html).toContain('$10,000.00')
  })

  it('seguimiento: logo y fotos malos se descartan; moneda rara no tira la página', async () => {
    const status = { business: { name: 'House Lite', currency: 'x', logo: EVIL_IMG }, title: 'Clóset', stage: 'corte', photos: [GOOD_IMG, 'data:image/jpeg;base64,AA"><script>alert(1)</script>', 5], totalCents: 500000, paidCents: 100000 }
    const { html, code } = await open(seguimiento as Handler, { public_job_status: status, public_job_extra: {} })
    expect(code).toBe(200)
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('<script>alert(1)')
    expect(html.match(/alt="Foto del avance"/g)).toHaveLength(1)
    expect(html).toContain('$5,000.00')
  })

  it('galería: fotos y «antes» malos se descartan sin romper el resto', async () => {
    const data = { business: { name: 'House Lite', logo: EVIL_IMG }, items: [
      { title: 'Cocina blanca', photos: [GOOD_IMG], before: 'data:image/jpeg;base64,AA" onload="alert(1)' },
      { title: 'Clóset', photos: ['data:image/jpeg;base64,AA"><script>alert(1)</script>'] },
    ] }
    const { html, code } = await open(galeria as Handler, { public_gallery: data })
    expect(code).toBe(200)
    expect(html).not.toMatch(/onerror|onload|<script/)
    expect(html).toContain(`<img src="${GOOD_IMG}" alt="Cocina blanca"`)
    expect(html).not.toContain('Antes')
    expect(html).not.toContain('Clóset')
  })

  it('cotizador en línea: precios que no son números y moneda rara no llegan al código de la página', async () => {
    const est = { name: 'House Lite', currency: `MXN'}).x;alert(1);//`, logo: EVIL_IMG, prices: { closet: '</script><script>alert(1)</script>', cocina: 950000 }, galleryToken: '"><script>alert(2)</script>' }
    const { html, code } = await open(cotiza as Handler, { public_estimator: est })
    expect(code).toBe(200)
    expect(html).not.toContain('alert(')
    expect(html).not.toContain('onerror')
    expect(html).toContain('"closet":650000') // el precio malo usa el de fábrica
    expect(html).toContain('"cocina":950000')
    expect(html).toContain("currency:'MXN'")
  })
})

describe('cotizador en línea: el pedido entra con la clave del servidor', () => {
  const est = { name: 'House Lite', currency: 'MXN' }
  const body = 'tipo=closet&metros=2&nombre=Olga+Ruiz&telefono=3781234567'
  const post = { method: 'POST', body, headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' } }

  it('manda la clave y la IP del cliente', async () => {
    vi.stubEnv('DIGEST_KEY', 'clave')
    const { html, sent } = await open(cotiza as Handler, { public_estimator: est, public_lead: { ok: true } }, post)
    expect(sent.public_lead).toHaveLength(1)
    expect(sent.public_lead[0]).toMatchObject({ p_key: 'clave', p_ip: '9.9.9.9', p_name: 'Olga Ruiz', p_phone: '3781234567' })
    expect(html).toContain('¡Gracias, Olga!')
  })

  it('mientras la migración no esté aplicada (404) usa la función de antes; sin clave, también', async () => {
    vi.stubEnv('DIGEST_KEY', 'clave')
    const a = await open(cotiza as Handler, { public_estimator: est, public_lead: (n: number) => (n === 1 ? undefined : { ok: true }) }, post)
    expect(a.sent.public_lead).toHaveLength(2)
    expect(a.sent.public_lead[1]).not.toHaveProperty('p_key')
    expect(a.html).toContain('¡Gracias, Olga!')
    vi.stubEnv('DIGEST_KEY', '')
    const b = await open(cotiza as Handler, { public_estimator: est, public_lead: { ok: true } }, post)
    expect(b.sent.public_lead).toHaveLength(1)
    expect(b.sent.public_lead[0]).not.toHaveProperty('p_key')
  })
})
