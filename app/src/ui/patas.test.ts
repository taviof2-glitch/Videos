import { describe, expect, it } from 'vitest'
import { buildBase, conPatas, defaultOpts, defaultValues, medidas, templateOf, type BaseState } from '../data/bases'
import { DEFAULT_CONFIG as cfg } from '../data/quoter'
import { DESIGN_KEY, DESIGN_PRESETS } from '../data/design'
import { fromDesign, localBoxes, newRoom } from '../data/room'
import { altosLigados, altosVista, conMedidas } from './patas'

const inicial = (key: string): BaseState => ({ key, values: defaultValues(templateOf(key)), opts: defaultOpts(cfg, templateOf(key)) })
const tv = (): BaseState => { const s = inicial('tv_piso'); return { ...s, values: { ...s.values, ancho: 1500, alto: 700, fondo: 400 } } }

describe('los altos con patas en pantalla', () => {
  it('sin patas dichas no hay altos ligados y las medidas se cambian como siempre', () => {
    const s = tv(), pide: BaseState = { ...s, opts: { ...s.opts, apoyo: 'madera' } }
    expect(altosLigados(s)).toBe(false)
    expect(altosLigados(pide)).toBe(false) // primero se pregunta
    expect(conMedidas(pide, { alto: 500 })).toEqual({ ...pide, values: { ...pide.values, alto: 500 } })
  })
  it('con patas, una medida sugerida es el alto total y las patas se quedan', () => {
    const s = conPatas(tv(), 700, 350)
    expect(altosVista(s)).toEqual({ total: 700, patas: 350, cuerpo: 350 })
    expect(altosVista(conMedidas(s, { ancho: 1200, alto: 800 }))).toEqual({ total: 800, patas: 350, cuerpo: 450 })
    expect(conMedidas(s, { ancho: 1200 }).values.alto).toBe(350)
  })
  it('el ropero infantil de siempre enseña sus patas de 20 sin cambiar sus piezas', () => {
    const s = inicial('ropero_infantil'), a = altosVista(s)
    expect(altosLigados(s)).toBe(true)
    expect([a.patas, a.cuerpo]).toEqual([200, a.total - 200])
    expect(buildBase(conMedidas(s, { alto: a.total }), cfg).pieces).toEqual(buildBase(s, cfg).pieces)
  })
  it('un diseño con patas llega al cuarto con su alto total y el cuerpo arriba de ellas', () => {
    const d = inicial(DESIGN_KEY), s = conPatas({ ...d, values: { ancho: 1800, alto: 700, fondo: 400 }, design: DESIGN_PRESETS.find((p) => p.name === 'Mueble de TV')!.make() }, 700, 350)
    const it0 = fromDesign('TV', s, newRoom(), 0)
    expect([it0.h, medidas(s).cuerpo]).toEqual([700, 350])
    const { boxes } = localBoxes(it0, 15)
    expect(Math.max(...boxes.map((b) => b.y + b.h))).toBe(700)
    expect(Math.min(...boxes.filter((b) => b.role === 'casco').map((b) => b.y))).toBe(350)
  })
})
