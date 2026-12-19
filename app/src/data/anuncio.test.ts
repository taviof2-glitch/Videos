import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, jobOf, jobSummary, ANUNCIO_KEY, type QuoterForm } from './quoter'
import { ANUNCIO_KINDS, DEFAULT_ANUNCIO, anuncio, anuncioItems, anuncioSummary, letterCount, textWidth, type AnuncioKind, type AnuncioSpec } from './anuncio'

const ref: AnuncioSpec = { ...DEFAULT_ANUNCIO, ancho: 150, alto: 100, texto: 'NOVATERRA', letraAlto: 18, texto2: 'FRACCIONAMIENTO', letra2Alto: 5, logo: true, logoAncho: 45, logoAlto: 45 }
const form = (a: AnuncioSpec, q = 1) => ({ type: ANUNCIO_KEY, q, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, anuncio: a }) as unknown as QuoterForm
const ok = (s: AnuncioSpec) => { const r = anuncio(s); if ('error' in r) throw new Error(r.error); return r }

describe('anuncios y logos con LED', () => {
  it('cuenta letras sin espacios y estima el largo del renglón', () => {
    expect(letterCount('CASA  LINDA')).toBe(9)
    expect(textWidth('NOVATERRA', 18)).toBe(117)
  })
  it('todos los tipos salen con material y horas', () => {
    for (const kind of Object.keys(ANUNCIO_KINDS) as AnuncioKind[]) {
      const r = ok({ ...ref, kind })
      expect(r.materialPesos).toBeGreaterThan(0)
      expect(r.horas).toBeGreaterThan(1)
      expect(r.partes.every((p) => p.qty > 0 && p.pesos >= 0)).toBe(true)
    }
  })
  it('la placa con luz de la referencia: LED por la orilla, fuentes y separadores', () => {
    const r = ok(ref)
    expect(r.letras).toBe(24)
    expect(r.ledM).toBe(4.3)
    expect(r.fuentes).toBe(2)
    expect(r.partes.some((p) => /Separadores/.test(p.n))).toBe(true)
    expect(r.partes.some((p) => /PVC del cuerpo/.test(p.n))).toBe(true)
    expect(r.materialPesos).toBeGreaterThan(3000)
    expect(r.materialPesos).toBeLessThan(8000)
  })
  it('las letras sin luz no llevan LED ni fuente, y la medida sale del texto', () => {
    const r = ok({ ...ref, kind: 'letras' })
    expect(r.ledM).toBe(0)
    expect(r.fuentes).toBe(0)
    expect(r.ancho).toBe(117)
    expect(r.partes.some((p) => /LED|Fuente/.test(p.n))).toBe(false)
  })
  it('el neón no lleva letras cortadas y cobra el tubo por metro', () => {
    const r = ok({ ...ref, kind: 'neon' })
    expect(r.partes.some((p) => /Neón LED/.test(p.n))).toBe(true)
    expect(r.partes.some((p) => /letras/.test(p.n))).toBe(false)
  })
  it('avisa cuando el texto no cabe o falta', () => {
    expect(anuncio({ ...ref, ancho: 80 })).toHaveProperty('error')
    expect(anuncio({ ...ref, alto: 40 })).toHaveProperty('error')
    expect(anuncio({ ...DEFAULT_ANUNCIO })).toHaveProperty('error')
  })
  it('más letra, más precio; sin instalar, menos horas', () => {
    expect(ok({ ...ref, letraAlto: 20 }).materialPesos).toBeGreaterThan(ok(ref).materialPesos)
    expect(ok({ ...ref, instalar: false }).horas).toBeLessThan(ok(ref).horas)
  })
  it('se cotiza dentro del Cotizador por la cantidad', () => {
    const one = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(ref), [])
    const two = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(ref, 2), [])
    expect(one.priceCents).toBeGreaterThan(ok(ref).materialPesos * 100)
    expect(two.priceCents).toBeGreaterThan(one.priceCents * 1.6)
    expect(jobOf(DEFAULT_TYPES, form(ref))?.n).toContain('placa con luz')
    expect(jobSummary(DEFAULT_TYPES, form(ref))).toContain('«NOVATERRA / FRACCIONAMIENTO»')
    expect(anuncioSummary(ref)).toContain('150 × 100 cm')
  })
  it('lista de compra sin el corte', () => {
    const items = anuncioItems(ref, 2)
    expect(items.some((i) => /Corte/.test(i.name))).toBe(false)
    expect(items.find((i) => /Fuente/.test(i.name))?.qty).toBe(4)
  })
})
