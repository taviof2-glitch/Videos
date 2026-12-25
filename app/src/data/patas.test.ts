import { describe, expect, it } from 'vitest'
import { CON_PATAS, altosDe, baseTitle, buildBase, calcBase, conApoyo, conPatas, cuerpoMin, defaultOpts, defaultValues, faltaPatas, fieldIssues, hardwareList, medidas, patasDe, templateOf, TEMPLATES, tipsDe, type BaseOpts, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { DEFAULT_DESIGN, DESIGN_KEY, DESIGN_PRESETS, layoutDesign, leaf } from './design'
import { toeOf } from './front'
import { dimsText } from './library'
import { baseCm, DEFAULT_CONFIG as cfg } from './quoter'

const st = (key: string, v: Record<string, number> = {}, o: Partial<BaseOpts> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), ...o } } }
/** El alto del lateral (el despiece pone primero el lado mayor, que en un cuerpo bajo es el fondo). */
const lateral = (s: BaseState) => { const p = buildBase(s, cfg).pieces.find((x) => x.n === 'Lateral')!; return p.l === s.values.fondo ? p.a : p.l }
const errores = (s: BaseState) => Object.values(fieldIssues(s)).filter((x) => x.level === 'error').map((x) => x.text)

describe('patas de madera con su alto', () => {
  it('TV de piso de 70 con patas de 35: el cuerpo es de 35 y se corta de 335', () => {
    const s = conPatas(st('tv_piso', { alto: 700 }), 700, 350), r = calcBase(s, cfg)
    expect(s.values.alto).toBe(350)
    expect(medidas(s)).toEqual({ W: 1500, cuerpo: 350, patas: 350, total: 700, D: 400 })
    expect(lateral(s)).toBe(335)
    expect(baseTitle(s)).toContain('150×70×40')
    expect([baseCm(s), dimsText(s)]).toEqual(['150 × 70 × 40 cm', '150 × 70 × 40 cm'])
    expect(r.apoyo).toEqual({ tipo: 'madera', n: 4, alto: 350 })
    expect(hardwareList(r.built.hw, r.tornillos, true, r)).toContain('4 patas de madera de 35 cm')
    expect(r.built.patas).toBe(350)
    // Sin zoclo: la base va hasta abajo, el hueco crece y el fondo tapa todo el cuerpo. El amarre de atrás se queda.
    const n = (re: RegExp) => r.built.pieces.filter((p) => re.test(p.n))
    expect(n(/^Zoclo/)).toEqual([])
    expect(n(/^Amarre/)).toMatchObject([{ l: 1470, a: 60, q: 1 }])
    expect(n(/^División/)[0].a).toBe(320)
    expect(n(/^Fondo/)[0].a).toBe(350)
    expect(errores(s)).toEqual([])
  })
  it('el diseño libre: laterales del cuerpo, todo arriba de las patas y sin zoclo', () => {
    const sin = layoutDesign(DEFAULT_DESIGN, 1500, 350, 400, 15), con = layoutDesign(DEFAULT_DESIGN, 1500, 350, 400, 15, 20, 350)
    expect(con.pieces).toEqual(sin.pieces)
    const patas = con.boxes.filter((b) => b.role === 'madera'), cuerpo = con.boxes.filter((b) => b.role !== 'madera')
    expect(patas).toHaveLength(4)
    expect(patas.every((b) => b.y === 0 && b.h === 350 && b.x >= 0 && b.x + b.w <= 1500 && b.z >= 0 && b.z + b.d <= 400)).toBe(true)
    expect(cuerpo).toEqual(sin.boxes.map((b) => ({ ...b, y: b.y + 350 })))
    expect(con.regions).toEqual(sin.regions.map((b) => ({ ...b, y: b.y + 350 })))
    expect(Math.max(...con.boxes.map((b) => b.y + b.h))).toBe(700)
    const z = { ...DEFAULT_DESIGN, zoclo: 80 }
    expect(layoutDesign(z, 1500, 350, 400, 15, 20, 350).pieces).toEqual(sin.pieces)
    const s = conPatas({ ...st(DESIGN_KEY, { ancho: 1500, fondo: 400 }), design: { ...z, root: leaf('repisas', 1) } }, 700, 350)
    expect(lateral(s)).toBe(350)
    expect(buildBase(s, cfg).pieces.some((p) => /^Zoclo/.test(p.n))).toBe(false)
  })
  it('el ropero infantil guarda el total: sin alto dicho resta 20 cm y con alto, el suyo', () => {
    const s = st('ropero_infantil')
    expect(lateral(s)).toBe(1235)
    expect([medidas(s).total, faltaPatas(s)]).toEqual([1450, false])
    expect(lateral(conPatas(s, 1450, 200))).toBe(1235)
    const alto = conPatas(s, 1500, 350)
    expect(alto.values.alto).toBe(1500)
    expect(altosDe(alto)).toEqual({ total: 1500, patas: 350, cuerpo: 1150 })
    expect(lateral(alto)).toBe(1135)
    const b = buildBase(alto, cfg)
    expect(Math.max(...b.front!.map((p) => p.y + p.h))).toBeLessThanOrEqual(1150)
    // Al quitarlas se queda en 150, y de regreso no se encoge.
    expect(conApoyo(alto, 'normal').values.alto).toBe(1500)
    expect(lateral(conApoyo(conApoyo(conPatas(s, 1450, 200), 'normal'), 'madera'))).toBe(1235)
  })
  it('solo cuenta con patas de madera y en los muebles que las llevan', () => {
    for (const t of TEMPLATES) for (const apoyo of ['normal', 'ruedas', 'madera'] as const) {
      if (apoyo === 'madera' && CON_PATAS.includes(t.key)) continue
      const s = st(t.key, {}, { apoyo }), con = { ...s, opts: { ...s.opts, patas: 350 } }
      expect(patasDe(con)).toBe(0)
      expect(calcBase(con, cfg), `${t.key} ${apoyo}`).toEqual(calcBase(s, cfg))
      expect(baseTitle(con)).toBe(baseTitle(s))
    }
    expect(conPatas(st('mesa_libre'), 750, 200)).toEqual(st('mesa_libre'))
    expect(conApoyo(conPatas(st('buro'), 500, 150), 'ruedas').opts).toEqual({ ...st('buro').opts, apoyo: 'ruedas' })
  })
  it('al quitar las patas se queda el alto total: ningún mueble se queda demasiado chico', () => {
    for (const key of CON_PATAS) for (const apoyo of ['normal', 'ruedas'] as const) {
      const s = key === DESIGN_KEY ? { ...st(key), design: DEFAULT_DESIGN } : st(key), alto = s.values.alto, x = conApoyo(conPatas(s, alto, 200), apoyo)
      expect(x.values.alto, key).toBe(alto)
      expect(x.opts.patas).toBeUndefined()
      expect(errores(x), key).toEqual([])
    }
  })
  it('la vitrina no pierde sus puertas de abajo sin decirlo', () => {
    expect(errores(conPatas(st('vitrina'), 1200, 700))[0]).toContain('lo menos es 65 cm')
    expect(errores(conPatas(st('vitrina', { bajo: 0 }), 1200, 700))).toEqual([])
    for (let patas = 50; patas <= 700; patas += 50) { const s = conPatas(st('vitrina'), 1200, patas); if (!errores(s).length) expect(buildBase(s, cfg).puertas).toBe(2) }
  })
  it('los consejos no hablan de zoclo ni de colgarlo cuando lleva patas', () => {
    for (const key of CON_PATAS) { expect(tipsDe(st(key))).toEqual(templateOf(key).tips); expect(tipsDe(conPatas(st(key), 1000, 200)).join(' ')).not.toMatch(/zoclo|^Va atornillado/) }
  })
  it('pregunta solo si lleva patas de madera y no se sabe su alto', () => {
    const s = st('tv_piso')
    expect([faltaPatas(s), faltaPatas(conApoyo(s, 'madera')), faltaPatas(conPatas(s, 700, 350)), faltaPatas(st('mesa_libre', {}, { apoyo: 'madera' }))]).toEqual([false, true, false, false])
  })
  it('lo normal del alto se revisa con las patas; al cuerpo le tiene que quedar alto', () => {
    // 45 de cuerpo está bajo su mínimo de 50, pero el mueble mide 60.
    expect(errores(conPatas(st('comoda'), 600, 150))).toEqual([])
    expect(errores(st('comoda', { alto: 450 }))).toHaveLength(1)
    expect(errores(conPatas(st('tv_piso'), 450, 350))).toEqual(['El mueble queda de 10 cm sin las patas: lo menos es 15 cm.'])
    expect(errores(conPatas(st('tv_piso'), 300, 350))[0]).toContain('Muy chico')
    expect(errores(conPatas(st('comoda', { porColumna: 8 }), 700, 350))[0]).toContain('El mueble queda de 35 cm')
    expect(fieldIssues(conPatas(st('tv_piso'), 900, 350)).alto?.level).toBe('warn')
    expect(fieldIssues(conPatas(st('tv_piso'), 700, 350), { alto: '70', patas: '' }).patas).toEqual({ level: 'error', text: 'Falta: Patas' })
    const d = conPatas({ ...st(DESIGN_KEY), design: DESIGN_PRESETS[2].make() }, 700, 350)
    expect(errores(d)[0]).toContain('no cabe lo que lleva')
  })
  it('en todos: el cuerpo mide total menos patas, sin zoclo, sin piezas en cero y con el dibujo adentro', () => {
    const mal: string[] = []
    let n = 0
    for (const key of CON_PATAS) {
      const t = templateOf(key), alto = t.fields.find((f) => f.k === 'alto')!
      for (const p of [{ name: 'inicio', v: {} }, ...(t.presets ?? []), { name: 'lleno', v: Object.fromEntries(t.fields.filter((f) => f.k !== 'alto' && f.max !== undefined).map((f) => [f.k, f.max!])) }]) for (const patas of [50, 100, 200, 350, 600]) for (const nuevo of [false, true]) {
        for (let total = alto.min!; total <= alto.max!; total += 50) {
          const s0 = conPatas(st(key, p.v), total, patas), s = nuevo ? sellarBase(s0, 3) : s0
          const tag = `${key} ${p.name} ${total}/${patas}`
          if (altosDe(s).total !== total || altosDe(s).cuerpo !== total - patas) mal.push(`${tag}: altos`)
          if (errores(s).length) continue
          n++
          if (altosDe(s).cuerpo < cuerpoMin(s)) mal.push(`${tag}: cuerpo`)
          // Directo de la plantilla: `buildBase` ya quita las piezas en cero.
          for (const x of t.build({ ...s.values, __holg: cfg.holgCajon }, s.opts).pieces) if (!(x.l > 0 && x.a > 0 && x.q > 0)) mal.push(`${tag}: ${x.n} ${x.l} × ${x.a}`)
            else if (/^(Lateral|Puerta|Puerta de abajo)$/.test(x.n) && x.l > altosDe(s).cuerpo) mal.push(`${tag}: ${x.n} de ${x.l}, más alto que el cuerpo`)
          const b = buildBase(s, cfg), m = medidas(s)
          if (toeOf(b.pieces)) mal.push(`${tag}: zoclo`)
          for (const x of b.front ?? []) if (x.x < -1 || x.y < -1 || x.x + x.w > m.W + 1 || x.y + x.h > m.cuerpo + 1) mal.push(`${tag}: dibujo`)
        }
      }
    }
    expect(n).toBeGreaterThan(1000)
    expect(mal.slice(0, 20)).toEqual([])
  })
})
