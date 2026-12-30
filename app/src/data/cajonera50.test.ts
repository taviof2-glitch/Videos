// La cajonera del ropero y del clóset corredizo mide 50 cm por fuera, como en sus clósets; lo guardado de antes no cambia.
import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { toDesign } from './toDesign'

const de = (key: string, v: Record<string, number> = {}, o: Partial<BaseState['opts']> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), tv: 5, ...o } } }
/** Ancho del cajón y dónde cae la primera división. */
const mide = (s: BaseState) => { const d = toDesign(s, cfg); if ('no' in d) throw new Error(d.no); const b = acomodoDe(d.base, cfg).boxes, caj = b.filter((x) => x.ref?.part === 'cajon'), div = b.filter((x) => x.ref?.part === 'division').sort((x, y) => x.x - y.x)[0]; return { caj, afuera: div && div.x + div.w } }

describe('cajonera de 50', () => {
  for (const s of [de('ropero'), de('ropero', { ancho: 2000, secciones: 3 }), de('ropero', { corrediza: 1, ancho: 1700, secciones: 3 }), de('ropero', { ancho: 900, secciones: 1 }), de('closet_corredizo'), de('closet_corredizo', { ancho: 2400, divisiones: 2, cajones: 4 }), de('closet_corredizo', { divisiones: 0 })])
    it(`${s.key} de ${s.values.ancho}, ${s.values.secciones ?? s.values.divisiones}`, () => {
      const m = mide(s); expect(m.afuera).toBe(500); expect(m.caj.length).toBeGreaterThan(0); expect(Math.max(...m.caj.map((b) => b.x + b.w))).toBeLessThanOrEqual(486)
      const b = buildBase(s, cfg); expect(b.cajones).toBe(s.values.cajones); expect(b.pieces.every((p) => Math.max(p.l, p.a) <= 2440)).toBe(true)
      // El metro cobra el mueble completo: la cajonera no mueve el precio.
      expect(calcBase(s, cfg).precio).toBe(calcBase({ ...s, opts: { ...s.opts, caj50: undefined } }, cfg).precio)
      const d3 = toDesign(s, cfg); if ('no' in d3) throw new Error(d3.no); expect(calcBase(d3.base, cfg).precio).toBeCloseTo(calcBase(s, cfg).precio!, 1)
    })
  it('lo guardado sin eso, o sin lugar para las otras secciones, sale como antes', () => {
    expect(mide(de('ropero', {}, { caj50: undefined })).afuera).not.toBe(500)
    const chico = de('ropero', { ancho: 700, secciones: 1 }); expect(buildBase(chico, cfg)).toEqual(buildBase({ ...chico, opts: { ...chico.opts, caj50: undefined } }, cfg))
  })
})
