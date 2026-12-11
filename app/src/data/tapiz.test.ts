import { describe, expect, it } from 'vitest'
import { tapizItems } from './materialNeeds'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, quoteMessage, TAPIZ_KEY } from './quoter'
import { DEFAULT_TAPIZ, tapiz, TAPIZ_KINDS, tapizOf, tapizSketch, type TapizKind } from './tapiz'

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

describe('material de tapizados para «Qué comprar»', () => {
  it('saca madera, tela, espuma, triplay y botones por las piezas', () => {
    const one = tapizItems(tapizOf('silla_brazos'), DEFAULT_CONFIG, 1)
    const four = tapizItems(tapizOf('silla_brazos'), DEFAULT_CONFIG, 4)
    expect(one.map((x) => x.name)).toEqual(expect.arrayContaining(['Madera sólida (pies tablares)', 'Tela de tapicería (1.40 m de ancho)', 'Hule espuma de 8 cm', 'Hule espuma de 5 cm', 'Triplay de 12 mm', 'Botones forrados']))
    const tela = (l: typeof one) => l.find((x) => x.name.startsWith('Tela'))!.qty
    expect(tela(four)).toBeCloseTo(tela(one) * 4, 1)
  })
})

describe('boceto de frente para el PDF', () => {
  it('trae madera, tela, capitonado y las medidas', () => {
    const sk = tapizSketch(tapizOf('silla_brazos'))
    expect(sk.w).toBe(55)
    expect(sk.shapes.some((x) => x.t === 'rect' && x.role === 'drawer')).toBe(true)
    expect(sk.shapes.filter((x) => x.t === 'line').length).toBeGreaterThan(3)
    expect(sk.shapes.filter((x) => x.t === 'text').map((x) => x.t === 'text' && x.text)).toEqual(['55 cm', '88 cm'])
    expect(tapizSketch({ ...tapizOf('cabecera'), capitonado: false }).shapes.some((x) => x.t === 'line')).toBe(false)
  })
})
