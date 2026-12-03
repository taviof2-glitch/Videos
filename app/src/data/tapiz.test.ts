import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, quoteMessage, TAPIZ_KEY } from './quoter'
import { DEFAULT_TAPIZ, tapiz, TAPIZ_KINDS, tapizOf, type TapizKind } from './tapiz'

const form = (t = DEFAULT_TAPIZ, q = 1) => ({ type: TAPIZ_KEY, q, km: 5, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tapiz: t })

describe('muebles tapizados', () => {
  it('cada tipo sale con su medida estándar y un precio', () => {
    for (const k of Object.keys(TAPIZ_KINDS) as TapizKind[]) {
      const r = tapiz(tapizOf(k), DEFAULT_CONFIG)
      expect('error' in r, k).toBe(false)
      const p = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(tapizOf(k)))
      expect(p.priceCents, k).toBeGreaterThan(100000)
    }
  })
  it('el precio cambia con medidas, capitonado y cantidad', () => {
    const base = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form()).priceCents
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form({ ...DEFAULT_TAPIZ, capitonado: false })).priceCents).toBeLessThan(base)
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form({ ...DEFAULT_TAPIZ, ancho: 70 })).priceCents).toBeGreaterThan(base)
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(DEFAULT_TAPIZ, 4)).priceCents).toBeGreaterThan(base * 3)
    const lov = tapiz(tapizOf('loveseat'), DEFAULT_CONFIG)
    const sil = tapiz(tapizOf('sillon'), DEFAULT_CONFIG)
    if ('error' in lov || 'error' in sil) throw new Error('no')
    expect(lov.materialPesos).toBeGreaterThan(sil.materialPesos)
  })
  it('cambiar de tipo pone la medida estándar y conserva los precios', () => {
    const t = tapizOf('banca', { ...DEFAULT_TAPIZ, telaM: 300, ancho: 99 })
    expect(t.ancho).toBe(120)
    expect(t.telaM).toBe(300)
  })
  it('avisa si las medidas no sirven', () => {
    expect('error' in tapiz({ ...DEFAULT_TAPIZ, asiento: 100 }, DEFAULT_CONFIG)).toBe(true)
  })
  it('el mensaje dice qué mueble y sus medidas', () => {
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(tapizOf('banca'), 2))
    const m = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, form(tapizOf('banca'), 2), r, { customer: '', description: '', delivery: '', iva: false, ivaRate: 16 })
    expect(m).toContain('Banca capitonada')
    expect(m).toContain('120 × 40 × 46')
  })
})
