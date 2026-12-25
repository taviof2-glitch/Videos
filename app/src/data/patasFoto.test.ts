import { beforeEach, describe, expect, it, vi } from 'vitest'
import { altosDe, initialBase, type BaseState } from './bases'
import { DEFAULT_DESIGN } from './design'
import { aplicarCambios, fichaDeForm, leerPatas, resolverFicha, type FichaCambio as Cambio, type Ficha, type FichaDato, type Unidad } from './ficha'
import { photoCatalog, photoIntent } from './photoCatalog'
import { mueblesQueCotizar } from './search'
import { DEFAULT_CONFIG, type QuoterForm } from './quoter'
import { fotoAEntrada, listaParaFotos, type FurnitureGuess } from '../sync/assistant'
import type { Business } from './types'

// Claude simulado: cada prueba dice qué contesta. Nunca se llama al de verdad.
const ia = vi.hoisted(() => ({ respuestas: [] as unknown[], pedidos: [] as { system: string; messages: { content: { text?: string }[] }[] }[] }))
vi.mock('@anthropic-ai/sdk', () => {
  class Falla extends Error {}
  return { default: class { static AuthenticationError = Falla; static RateLimitError = Falla; static APIError = Falla; beta = { messages: { create: async (x: never) => { ia.pedidos.push(x); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ia.respuestas.shift()) }] } } } } } }
})
vi.stubEnv('ANTHROPIC_API_KEY', 'x')

const b = { id: 'b1', name: 'Taller', currency: 'MXN', timezone: 'America/Mexico_City', country: 'MX' } as unknown as Business
const d = (campo: string, valor: number, dicho = '', origen: FichaDato['origen'] = 'dicho', unidad: Unidad = 'sin_unidad'): FichaDato => ({ campo, valor, unidad, dicho, origen })
const ficha = (clave: string, datos: FichaDato[], falta: string[] = []): Ficha => ({ accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos, color: '', material: '', detalles: [] }], cambios: [], falta, cliente: {} })
const lee = (clave: string, datos: FichaDato[], falta: string[] = []) => { const r = resolverFicha(ficha(clave, datos, falta), b, []), it = r.items[0]; if (it?.kind !== 'form') throw new Error('sin mueble'); return { r, form: it.form, base: it.form.base!, origen: it.origen } }
const altos = (x?: BaseState) => (x ? altosDe(x) : undefined)
const pon = (campo: string, valor: number, unidad: Unidad = 'sin_unidad'): Cambio => ({ mueble: 0, campo, op: 'poner', valor, unidad }) as Cambio
const cambia = (form: QuoterForm, ...c: Cambio[]) => aplicarCambios(form, c, b)
const TV = { total: 700, patas: 350, cuerpo: 350 }

describe('lo que se dice de las patas', () => {
  it('«mueble de TV de 70 con patas de 35»: 70 en total, 35 de patas y 35 de mueble, sin preguntar', () => {
    for (const clave of ['tv_piso', 'tv', 'cot_tv']) {
      const { r, base, origen } = lee(clave, [d('alto', 70, 'de 70'), d('patas', 35, 'con patas de 35')])
      expect(base.key).toBe('tv_piso'); expect(altos(base)).toEqual(TV); expect(base.opts.apoyo).toBe('madera')
      expect(r.preguntas).toEqual([]); expect(r.avisos).toEqual([])
      expect(r.entendi).toMatch(/alto 70 cm.*patas 35 cm/); expect(origen).toMatchObject({ alto: 'dicho', patas: 'dicho' })
      expect(r.precioCents).toBeGreaterThan(0)
    }
  })
  it('«35 más patas de 35» queda igual, venga como venga', () => {
    for (const datos of [[d('altoSinPatas', 35), d('patas', 35)], [d('alto', 35, '35 más patas de 35'), d('patas', 35, '35 más patas de 35')], [d('alto', 70), d('altoSinPatas', 35)]]) {
      const { r, base } = lee('tv_piso', datos)
      expect(altos(base)).toEqual(TV); expect(base.opts.apoyo).toBe('madera'); expect(r.preguntas).toEqual([])
    }
  })
  it('si no queda claro se pregunta, y cada botón deja lo que dice', () => {
    const { r, form } = lee('tv_piso', [d('alto', 60), d('patas', 20)], ['patas'])
    expect(r.preguntas).toHaveLength(1)
    const p = r.preguntas[0]
    expect(p.texto).toBe('¿Los 60 cm de alto ya incluyen las patas?')
    expect(p.botones.map((x) => x.texto)).toEqual(['Sí: 60 cm en total', 'No: 80 cm en total'])
    expect(altos(cambia(form, ...p.botones[0].cambios).form.base)).toEqual({ total: 600, patas: 200, cuerpo: 400 })
    expect(altos(cambia(form, ...p.botones[1].cambios).form.base)).toEqual({ total: 800, patas: 200, cuerpo: 600 })
  })
  it('patas vistas sin medida: van puestas y se pide revisarlas', () => {
    const { r, base } = lee('tv_piso', [d('ancho', 1.6), d('patas', 20, '', 'calculado', 'cm')])
    expect(altos(base)!.patas).toBe(200); expect(base.opts.apoyo).toBe('madera')
    expect(r.avisos.filter((a) => a.nivel === 'revisar').map((a) => a.texto).join()).toMatch(/no se dijo cuánto miden/)
  })
  it('patas sin medida y con el alto dicho: además se pregunta si ya las incluye', () => {
    expect(lee('tv_piso', [d('alto', 60), d('patas', 20, '', 'visto', 'cm')]).r.preguntas[0].texto).toContain('ya incluyen')
  })
  it('piden patas y no dicen de cuánto: botones con medidas', () => {
    const { r, form } = lee('tv_piso', [d('alto', 60)], ['patas'])
    expect(r.preguntas[0].botones.map((x) => x.texto)).toEqual(['10 cm', '15 cm', '20 cm'])
    expect(altos(cambia(form, ...r.preguntas[0].botones[2].cambios).form.base)).toEqual({ total: 600, patas: 200, cuerpo: 400 })
  })
  it('si con patas no queda mueble, no se inventa callado', () => {
    const { r, base } = lee('tv_piso', [d('alto', 35), d('patas', 35)])
    expect(altos(base)).toEqual(TV)
    expect(r.avisos.map((a) => a.texto).join()).toMatch(/no caben.*70 cm en total/)
  })
  it('el que no se arma con patas de madera lo dice; «sin patas» no molesta', () => {
    expect(lee('escritorio', [d('patas', 70)]).r.avisos.map((a) => a.texto).join()).toMatch(/no le puedo poner patas/)
    expect(lee('escritorio', [d('patas', 0)]).r.avisos).toEqual([])
  })
  it('sin patas dichas, el mueble no trae nada de patas', () => {
    const { base, form } = lee('tv_piso', [d('alto', 60)])
    expect(base.opts.apoyo).not.toBe('madera'); expect(base.opts.patas).toBeUndefined(); expect(base.values.alto).toBe(600)
    expect(JSON.stringify(fichaDeForm(form, b))).not.toMatch(/patas/i)
  })
})

describe('cambiarle a uno que ya está', () => {
  const con = lee('tv_piso', [d('alto', 70), d('patas', 35)]).form, sin = lee('tv_piso', [d('alto', 60)]).form
  it('con patas: se mueve el total y las patas se quedan; se mueven las patas y el total se queda', () => {
    expect(altos(cambia(con, pon('alto', 80)).form.base)).toEqual({ total: 800, patas: 350, cuerpo: 450 })
    expect(altos(cambia(con, pon('patas', 20)).form.base)).toEqual({ total: 700, patas: 200, cuerpo: 500 })
  })
  it('«ponle patas de 20» a uno sin patas pregunta si el alto ya las incluye', () => {
    const r = cambia(sin, pon('patas', 20))
    expect(r.preguntas?.[0].texto).toContain('60 cm'); expect(r.antesDespues.length).toBeGreaterThan(0)
  })
  it('«sin patas» se las quita y deja el alto total, como en la pantalla', () => {
    const r = cambia(con, pon('patas', 0, 'pieza'))
    expect(altos(r.form.base)).toEqual({ total: 700, patas: 0, cuerpo: 700 }); expect(r.form.base!.opts.apoyo).not.toBe('madera')
    expect(r.antesDespues.length).toBeGreaterThan(0)
  })
  it('uno hecho en el diseñador también cambia de alto, con y sin patas', () => {
    const dis: QuoterForm = { ...sin, base: { ...initialBase(DEFAULT_CONFIG), key: 'disenador', values: { ancho: 1600, alto: 500, fondo: 400 }, design: DEFAULT_DESIGN } }
    expect(altos(cambia(dis, pon('alto', 60)).form.base)).toEqual({ total: 600, patas: 0, cuerpo: 600 })
    expect(altos(cambia(dis, pon('alto', 70), pon('patas', 20)).form.base)).toEqual({ total: 700, patas: 200, cuerpo: 500 })
    expect(cambia(dis, pon('cantidad', 2, 'pieza')).form.base!.values).toEqual(dis.base!.values)
  })
  it('cambiar el ancho no toca los altos', () => { expect(altos(cambia(con, pon('ancho', 1.8)).form.base)).toEqual(TV) })
})

describe('la foto y el texto', () => {
  beforeEach(() => { ia.respuestas = []; ia.pedidos = [] })
  const salida = (datos: object[], x: object = {}) => ({ clase: 'mueble', muebles: [{ clave: 'tv_piso', cantidad: 1, datos, color: '', material: '', detalles: [] }], tablas: [], falta: [], supuestos: [], explicacion: 'Un mueble de TV.', confianza: 'alta', cliente: { nombre: '', telefono: '', cuando: '', fecha: '', direccion: '', resumen: '' }, ...x })
  const pide = async (x: object) => { const { analyze } = await import('../../api/furniture'); const r = await analyze({ catalog: await listaParaFotos(b, []), ficha: 1, ...x } as never); return (await r.json()) as FurnitureGuess }
  const entra = async (g: FurnitureGuess) => { const e = (await fotoAEntrada(g, b, [], 'foto'))!, it = e.items[0]; if (it.kind !== 'form') throw new Error('sin mueble'); return { e, base: it.form.base! } }
  it('de 70 con patas de 35: llega 70, 35 y 35 con sus patas', async () => {
    ia.respuestas = [salida([d('ancho', 160, '160', 'dicho', 'cm'), d('alto', 70, '70', 'dicho', 'cm'), d('patas', 35, 'patas de 35', 'dicho', 'cm')])]
    const g = await pide({ text: 'mueble de TV de 70 con patas de 35' })
    expect(ia.pedidos[0].system).toContain('Patas de madera')
    expect(g.values).toMatchObject({ alto: 700, patas: 350 })
    const { e, base } = await entra(g)
    expect(altos(base)).toEqual(TV); expect(base.opts.apoyo).toBe('madera'); expect(e.preguntas ?? []).toEqual([])
  })
  it('patas que solo se ven: puestas y marcadas para revisar', async () => {
    ia.respuestas = [salida([d('ancho', 160, '160', 'dicho', 'cm'), d('patas', 18, 'se ven', 'calculado', 'cm')])]
    const { e, base } = await entra(await pide({ image: 'AAAA', text: '' }))
    expect(altos(base)!.patas).toBe(180); expect(e.avisos!.some((a) => a.nivel === 'revisar' && /patas/.test(a.texto))).toBe(true)
  })
  it('la duda del modelo llega como pregunta con botones', async () => {
    ia.respuestas = [salida([d('ancho', 160, '160', 'dicho', 'cm'), d('alto', 60, '60', 'dicho', 'cm'), d('patas', 20, '20', 'dicho', 'cm')], { falta: ['patas'] })]
    const { e } = await entra(await pide({ text: 'mueble de tele 60, patas 20' }))
    expect(e.preguntas![0].botones).toHaveLength(2)
  })
  it('una app sin actualizar (lista sin «patas») recibe las instrucciones de siempre', async () => {
    ia.respuestas = [salida([])]
    await pide({ text: 'x', catalog: photoCatalog(b).map((c) => ({ ...c, fields: c.fields.filter((f) => !/patas/i.test(f.k)) })) })
    expect(ia.pedidos[0].system).not.toContain('Patas de madera')
  })
  it('un servidor viejo, solo con valores, también las pone', () => {
    const de = (values: Record<string, number>) => { const i = photoIntent({ key: 'tv_piso', values } as never, b, []); return i?.kind === 'base' ? i.state : undefined }
    expect(altos(de({ alto: 700, patas: 350 }))).toEqual(TV); expect(altos(de({ altoSinPatas: 350, patas: 350 }))).toEqual(TV)
    expect(de({ alto: 600, patas: 0 })!.opts.apoyo).not.toBe('madera'); expect(de({ alto: 600 })!.values).not.toHaveProperty('patas')
  })
})

describe('el texto que se lee sin IA', () => {
  const v = (t: string) => Object.fromEntries(leerPatas(t).datos.map((x) => [x.campo, x.valor]))
  it('lee total, mueble y patas', () => {
    expect(v('mueble de tv de 70 con patas de 35')).toEqual({ alto: 70, patas: 35 })
    expect(v('35 más patas de 35')).toEqual({ altoSinPatas: 35, patas: 35 })
    expect(v('tele de 1.60 con patas de 20')).toEqual({ patas: 20 })
    expect(v('buró sin patas')).toEqual({ patas: 0 })
    expect(leerPatas('buró con patas').datos[0]).toMatchObject({ campo: 'patas', origen: 'calculado' })
    for (const t of ['closet de 2.40', 'cocina con patas niveladoras', 'mesa con patas de metal']) expect(v(t)).toEqual({})
  })
  it('el buscador lo cotiza con sus patas', async () => {
    const h = await mueblesQueCotizar(b, 'mueble de tv de 70 con patas de 35')
    const it = h[0]?.entrada?.items[0]
    expect(it?.kind === 'form' && altos(it.form.base)).toEqual(TV); expect(h[0].detail).toContain('70 cm de alto con patas de 35 cm')
  })
})
