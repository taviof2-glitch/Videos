// Lo que tiene precio de lista (el carrito de $1,299, la tele, la barra…) no brinca de precio por pasarlo al 3D.
import { describe, expect, it } from 'vitest'
import { calcBase, defaultValues, medidas, precioRef, templateOf, TEMPLATES, type BaseState } from '../bases'
import { sellarBase } from '../carpentry'
import { cambiaMedidas } from '../designEdit'
import { formDeBase, leerFicha, resolverFicha } from '../ficha'
import { calcQuote, DEFAULT_CONFIG as cfg, quoterSettings } from '../quoter'
import type { Business } from '../types'
import { comoEstaba, toDesign } from '../toDesign'
import { azar, de, pasa } from './revisa.testutil'

const b = { id: 'b1' } as Business, LISTA = TEMPLATES.filter((t) => t.lista || t.ref)
const cobra = (s: BaseState, bus = b, tv: 2 | 3 = 3, km = 0) => { const { cfg: c, types, mats, over } = quoterSettings(bus); return calcQuote(c, types, { ...formDeBase(sellarBase(s, tv), bus), km }, mats, over).priceCents }
/** Como lo guardó la versión de antes: sin contra qué compararse. */
const deAntes = (s: BaseState): BaseState => { const { lista: _l, ...origen } = s.design!.origen!; return { ...s, design: { ...s.design!, origen } } }

describe('precio de lista en 3D', () => {
  it('son estos, y el carrito sale en $1,299 sin flete', () => {
    expect(LISTA.map((t) => t.key).sort()).toEqual(['barra', 'carrito', 'multiusos8', 'tv'])
    const { base } = pasa(de('carrito'))
    expect(cobra(base)).toBe(129900)
    expect(precioRef(base)?.pesos).toBe(1299)
    expect(formDeBase(base, b).km).toBe(0)
  })
  it('recién pasado vale lo mismo, a cualquier medida, con varios iguales, otras reglas u otros costos', () => {
    const r = azar(5), caro = { ...b, quoter: { cfg: { m2Precio: cfg.m2Precio * 1.3, hoja: cfg.hoja * 2 } } } as Business
    for (const t of LISTA) {
      let n = 0
      for (let q = 0; q < 40; q++) {
        const v = q ? Object.fromEntries(t.fields.filter((f) => !f.choices).map((f) => [f.k, Math.round((f.min ?? 0) + r() * ((f.max ?? 4) - (f.min ?? 0)))])) : {}
        const s = de(t.key, v, { iguales: q % 3 ? 1 : 3, ...(q % 5 === 1 && { esp: 18 }) }), d = toDesign(s, cfg)
        if ('no' in d) continue
        n++
        const que = `${t.key} ${JSON.stringify(v)}`
        for (const x of [b, caro]) for (const tv of [2, 3] as const) expect(cobra(d.base, x, tv), que).toBe(cobra(s, x, tv))
        expect(comoEstaba(d.base)).toEqual(s)
        // Guardado y vuelto a leer también.
        expect(cobra(JSON.parse(JSON.stringify(d.base)))).toBe(cobra(s))
      }
      expect(n, t.key).toBeGreaterThan(5)
    }
  })
  it('más chico cuesta igual o menos y más grande igual o más', () => {
    for (const t of LISTA) {
      const { base } = pasa(de(t.key)), hoy = cobra(base)
      for (const [k, hoyMide] of [['ancho', base.values.ancho], ['total', medidas(base).total], ['fondo', base.values.fondo]] as const) {
        const a = [-200, -100, -50, -10, 0, 10, 50, 100, 200].flatMap((x) => { const g = cambiaMedidas(base, { [k]: hoyMide + x }, cfg); return g.ok ? [{ x, c: cobra(g.base) }] : [] })
        expect(a.length, `${t.key} ${k}`).toBeGreaterThan(4)
        for (const { x, c } of a) if (x < 0) expect(c, `${t.key} ${k} ${x}`).toBeLessThanOrEqual(hoy); else expect(c, `${t.key} ${k} ${x}`).toBeGreaterThanOrEqual(hoy)
        a.slice(1).forEach((y, i) => expect(y.c, `${t.key} ${k} ${y.x}`).toBeGreaterThanOrEqual(a[i].c))
        expect(a.at(-1)!.c, `${t.key} ${k}`).toBeGreaterThan(a[0].c)
      }
    }
  })
  it('un diseño guardado antes, sin su precio de lista, sigue por material', () => {
    for (const t of LISTA) {
      const s = deAntes(pasa(de(t.key)).base), { origen: _o, ...solo } = s.design!
      expect(calcBase(sellarBase(s, 3), cfg).precio, t.key).toBe(calcBase(sellarBase({ ...s, design: solo }, 3), cfg).precio)
      expect(precioRef(s)).toBeUndefined()
      // Abrirlo otra vez no se lo pone.
      expect(pasa(s).base).toBe(s)
    }
  })
  it('sin precio por m² sale a costo más ganancia, como en el catálogo', () => {
    const sin = { ...b, quoter: { cfg: { m2Precio: 0 } } } as Business, { base } = pasa(de('tv'))
    expect(calcBase(sellarBase(base, 3), quoterSettings(sin).cfg).precio).toBeUndefined()
  })
  it('el de una foto parte de su precio de lista y lo dice', () => {
    const datos = ['ancho', 'alto', 'fondo'].map((campo) => ({ campo, valor: defaultValues(templateOf('multiusos8'))[campo], unidad: 'mm', dicho: campo, origen: 'dicho' }))
    const col = { mide: 50, espacios: [25, 25, 25, 25].map((mide) => ({ mide, lleva: 'abierto', cuantos: 0 })) }
    const diseno = { acomodo: 'columnas', partes: [col, col], maletero: { mide: 0, puertas: 0 }, frente: { puertas: 0, corredizas: false }, base: { tipo: 'piso', mide: 0 }, cubierta: 'no', fondo: 'si' }
    const { ficha } = leerFicha({ accion: 'nuevo', muebles: [{ clave: 'multiusos8', cantidad: 1, datos, color: '', material: '', detalles: [], diseno }], falta: [] })
    const r = resolverFicha(ficha, b, []), i = r.items[0], base = i.kind === 'form' ? i.form.base! : undefined
    expect(base?.design?.origen?.lista).toBeDefined()
    const hoy = cobra(base!) / cobra(de('multiusos8'))
    expect(hoy).toBeGreaterThan(0.7)
    expect(hoy).toBeLessThan(1.15)
    expect(r.avisos.map((a) => a.texto).join()).toContain('Parte de tu precio de lista')
  })
})
