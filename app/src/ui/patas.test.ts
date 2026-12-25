import { describe, expect, it } from 'vitest'
import { altosDe as altosVista, buildBase, conPatas, defaultOpts, defaultValues, medidas, templateOf, type BaseState } from '../data/bases'
import { DEFAULT_CONFIG as cfg } from '../data/quoter'
import { DESIGN_KEY, DESIGN_PRESETS } from '../data/design'
import { altoMinimo, fromDesign, localBoxes, newRoom } from '../data/room'
import { altosLigados, conMedidas, conModelo, conSugerida } from './patas'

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
  it('el ropero infantil de siempre lleva su campo de siempre hasta que se pide cambiar sus patas, y eso no mueve sus piezas', () => {
    const s = inicial('ropero_infantil'), con = conPatas(s, s.values.alto, 200)
    expect([altosLigados(s), altosLigados(con)]).toEqual([false, true])
    expect(buildBase(con, cfg).pieces).toEqual(buildBase(s, cfg).pieces)
  })
  it('una medida sugerida no aplasta el mueble con patas', () => {
    const s = conPatas(tv(), 700, 350), ps = templateOf('tv_piso').presets!
    for (const p of ps) { const x = conSugerida(s, p); expect(altosVista(x)).toEqual({ total: 700, patas: 350, cuerpo: 350 }); expect(x.values.ancho).toBe(p.v.ancho) }
    // La que dice su alto sí lo pone, si queda mueble.
    const b = inicial('buro'), p = templateOf('buro').presets!.find((x) => x.name.startsWith('600×400×400'))!
    expect(altosVista(conSugerida(conPatas(b, 500, 150), p)).total).toBe(600)
    expect(altosVista(conSugerida(conPatas(b, 800, 400), p)).total).toBe(800)
    expect(conSugerida(b, p)).toEqual(conMedidas(b, p.v))
  })
  it('un modelo del diseñador es el total, o el mueble si las patas se lo comen', () => {
    const d = conPatas({ ...inicial(DESIGN_KEY), values: { ancho: 1000, alto: 700, fondo: 400 } }, 700, 350)
    expect(altosVista(conModelo(d, { ancho: 1800, alto: 500, fondo: 400 }))).toEqual({ total: 850, patas: 350, cuerpo: 500 })
    expect(altosVista(conModelo(d, { ancho: 1800, alto: 2400, fondo: 600 })).total).toBe(2400)
  })
  it('un diseño con patas llega al cuarto con su alto total y el cuerpo arriba de ellas', () => {
    const d = inicial(DESIGN_KEY), s = conPatas({ ...d, values: { ancho: 1800, alto: 700, fondo: 400 }, design: DESIGN_PRESETS.find((p) => p.name === 'Mueble de TV')!.make() }, 700, 350)
    const it0 = fromDesign('TV', s, newRoom(), 0)
    expect([it0.h, medidas(s).cuerpo]).toEqual([700, 350])
    const { boxes } = localBoxes(it0, 15)
    expect(Math.max(...boxes.map((b) => b.y + b.h))).toBe(700)
    expect(Math.min(...boxes.filter((b) => b.role === 'casco').map((b) => b.y))).toBe(350)
    // Un alto que no deja mueble (guardado de antes) nunca da cajas al revés, y la pantalla no lo acepta.
    expect([altoMinimo(it0), altoMinimo({})]).toEqual([500, 20])
    expect(Math.min(...localBoxes({ ...it0, h: 300 }, 15).boxes.map((b) => b.h))).toBeGreaterThan(0)
  })
})
