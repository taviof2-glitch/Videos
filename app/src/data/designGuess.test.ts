import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fotoAEntrada, listaParaFotos, type FurnitureGuess } from '../sync/assistant'
import { acomodoDe, altosDe, buildBase, type BaseState } from './bases'
import { leerDiseno, parejas } from './designGuess'
import { aplicarCambios, leerFicha, resolverFicha, type FichaDato, type Unidad } from './ficha'
import { photoCatalog } from './photoCatalog'
import { DEFAULT_CONFIG as cfg, lineOf, quoterSettings, type QuoterForm } from './quoter'
import { revisa } from './toDesign/revisa.testutil'
import type { Business } from './types'

// Claude simulado: cada prueba dice qué contesta. Nunca se llama al de verdad.
type Pedido = { system: string; max_tokens: number; output_config: { format: { schema: { properties: { muebles: { items: { properties: Record<string, unknown> } } } } } } }
const ia = vi.hoisted(() => ({ respuestas: [] as unknown[], pedidos: [] as unknown[] }))
vi.mock('@anthropic-ai/sdk', () => {
  class Falla extends Error {}
  return { default: class { static AuthenticationError = Falla; static RateLimitError = Falla; static APIError = Falla; beta = { messages: { create: async (x: never) => { ia.pedidos.push(x); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ia.respuestas.shift()) }] } } } } } }
})
vi.stubEnv('ANTHROPIC_API_KEY', 'x')

const b = { id: 'b1', name: 'Taller', currency: 'MXN', timezone: 'America/Mexico_City', country: 'MX' } as unknown as Business
const d = (campo: string, valor: number, origen: FichaDato['origen'] = 'dicho', unidad: Unidad = /^(ancho|alto|fondo|patas)$/.test(campo) ? 'cm' : 'pieza', dicho = `${valor} ${campo}`) => ({ campo, valor, unidad, dicho, origen })
const e = (mide: number, lleva: string, cuantos = 0, x: object = {}) => ({ mide, lleva, cuantos, ...x })
const col = (mide: number, ...espacios: object[]) => ({ mide, espacios })
const dis = (partes: object[], x: object = {}) => ({ acomodo: 'columnas', partes, maletero: { mide: 0, puertas: 0 }, frente: { puertas: 0, corredizas: false }, base: { tipo: 'zoclo', mide: 10 }, cubierta: 'no', fondo: 'si', ...x })
const mueble = (clave: string, datos: object[], diseno: unknown, x: object = {}) => ({ clave, cantidad: 1, datos, color: '', material: '', detalles: [], ...(diseno !== undefined && { diseno }), ...x })
const lee = (clave: string, datos: object[], diseno: unknown, x: object = {}, falta: string[] = []) => {
  const { ficha } = leerFicha({ accion: 'nuevo', muebles: [mueble(clave, datos, diseno, x)], falta }), r = resolverFicha(ficha, b, []), it = r.items[0]
  if (it?.kind !== 'form') throw new Error('sin mueble')
  return { r, form: it.form, base: it.form.base as BaseState }
}
const precio = (f: QuoterForm) => { const s = quoterSettings(b); return lineOf(s.cfg, s.types, f, s.mats, s.over).priceCents }
const textos = (r: { avisos: { texto: string }[] }) => r.avisos.map((a) => a.texto).join(' | ')
const L = (x: BaseState) => acomodoDe(x, cfg)

const MED = (w: number, h: number, f: number) => [d('ancho', w), d('alto', h), d('fondo', f)]
/** Muebles como los que manda un cliente: qué se lee, y cuántas puertas y cajones tienen que salir. */
const FOTOS: [string, string, object[], object, number, number][] = [
  ['cómoda de 2 columnas con 3 cajones', 'comoda', MED(120, 80, 45), dis([col(49, e(100, 'cajones', 3)), col(51, e(100, 'cajones', 3))]), 0, 6],
  ['cómoda con 2 cajones chicos arriba y 3 anchos', 'comoda', MED(100, 95, 45), dis([col(20, e(50, 'cajones', 1), e(50, 'cajones', 1)), col(80, e(100, 'cajones', 3))], { acomodo: 'niveles', cubierta: 'tablero' }), 0, 5],
  ['buró con cajón y nicho', 'buro', MED(45, 55, 40), dis([col(100, e(40, 'cajones', 1), e(60, 'abierto'))], { cubierta: 'tablero' }), 0, 1],
  ['buró con cajones disparejos', 'buro', MED(50, 60, 40), dis([col(100, e(100, 'cajones', 3, { cajones: [20, 30, 50] }))]), 0, 3],
  ['mueble de TV con patas, puertas a los lados y nicho en medio', 'tv_piso', [...MED(180, 60, 40), d('patas', 15)], dis([col(33, e(100, 'puertas', 1, { adentro: 'no_se_ve' })), col(34, e(100, 'repisas', 1)), col(33, e(100, 'puertas', 1, { adentro: 'no_se_ve' }))], { base: { tipo: 'patas', mide: 25 } }), 2, 0],
  ['TV flotante con cajón ancho', 'tv', MED(160, 35, 38), dis([col(30, e(100, 'puertas', 1, { abre: 'arriba', adentro: 'vacio' })), col(70, e(50, 'abierto'), e(50, 'cajones', 1))], { base: { tipo: 'colgado', mide: 0 } }), 1, 1],
  ['librero con puertas abajo', 'librero', MED(90, 200, 30), dis([col(100, e(65, 'repisas', 3), e(35, 'puertas', 2, { adentro: 'no_se_ve' }))]), 2, 0],
  ['librero de cubos', 'librero', MED(120, 120, 30), dis([33, 34, 33].map((m) => col(m, e(33, 'abierto'), e(33, 'abierto'), e(34, 'abierto'))), { base: { tipo: 'piso', mide: 0 } }), 0, 0],
  ['clóset abierto de 3 columnas con maletero', 'cot_closet', [...MED(240, 240, 60), d('puertas', 0, 'visto')], dis([col(30, e(60, 'tubo', 1), e(40, 'cajones', 4)), col(40, e(100, 'tubo', 2)), col(30, e(100, 'repisas', 5))], { maletero: { mide: 15, puertas: 0 }, base: { tipo: 'zoclo', mide: 4 } }), 0, 4],
  ['clóset con corredizas cerradas', 'cot_closet', MED(200, 240, 60), dis([], { frente: { puertas: 2, corredizas: true }, base: { tipo: 'zoclo', mide: 4 } }), 2, 4],
  ['ropero de 3 puertas y 2 cajones abajo', 'ropero', MED(150, 200, 55), dis([col(80, e(33, 'puertas', 1, { adentro: 'no_se_ve' }), e(67, 'puertas', 2, { adentro: 'tubo', atras: 1 })), col(20, e(50, 'cajones', 1), e(50, 'cajones', 1))], { acomodo: 'niveles' }), 3, 2],
  ['vitrina de vidrio con cajones', 'vitrina', MED(100, 190, 40), dis([col(100, e(60, 'puertas', 2, { vidrio: true, adentro: 'repisas', atras: 3 }), e(15, 'cajones', 1), e(25, 'puertas', 2, { adentro: 'no_se_ve' }))]), 2, 1],
  ['alacena con una puerta que sube', 'alacena', MED(120, 70, 32), dis([col(50, e(100, 'puertas', 2, { adentro: 'repisas', atras: 1 })), col(50, e(50, 'puertas', 1, { abre: 'arriba', adentro: 'vacio' }), e(50, 'abierto'))], { base: { tipo: 'colgado', mide: 0 } }), 3, 0],
  ['cocinero con nicho para el micro', 'cocinero', MED(160, 200, 45), dis([col(35, ...[25, 25, 25, 25].map((m) => e(m, 'puertas', 1, { adentro: 'no_se_ve' }))), col(25, e(60, 'abierto'), e(40, 'cajones', 2)), col(40, e(50, 'puertas', 2, { adentro: 'repisas', atras: 1 }), e(50, 'puertas', 2, { adentro: 'no_se_ve' }))], { acomodo: 'niveles' }), 8, 2],
  ['credenza con cubierta de piedra', 'credenza', MED(160, 80, 45), dis([col(25, e(100, 'cajones', 3)), col(50, e(100, 'puertas', 2, { adentro: 'repisas', atras: 1 })), col(25, e(100, 'cajones', 3))], { cubierta: 'piedra' }), 2, 6],
  ['archivero', 'archivero', MED(47, 130, 60), dis([col(100, e(100, 'cajones', 4, { cajones: [25, 26, 24, 25] }))]), 0, 4],
]

describe('de porcentajes a medidas', () => {
  it('lo que casi mide igual es igual; lo demás guarda su proporción', () => {
    expect(parejas([32, 35, 33], 1000)).toEqual([null, null, null])
    expect(parejas([25, 50, 25], 1000)).toEqual([null, 500, null])
    expect(parejas([24, 26, 50], 1000)).toEqual([null, null, 500])
    expect(parejas([30, 70], 1000)).toEqual([300, null])
    expect(parejas([0, 100], 1000)).toEqual([null, null]); expect(parejas([100], 1000)).toEqual([null])
  })
  it('lo que no se entiende no truena', () => {
    for (const x of [undefined, null, 'x', [], {}, { partes: 'x' }, { partes: [{ espacios: [] }] }, { partes: [3] }]) expect(leerDiseno(x)).toBeUndefined()
    const r = leerDiseno({ partes: [{ mide: -5, espacios: [{ mide: NaN, lleva: 'nave', cuantos: 1e9, cajones: 'x', duda: 3 }] }], base: 4 })!
    expect(r.partes[0]).toMatchObject({ mide: 0, espacios: [{ mide: 0, lleva: 'abierto', cuantos: 12, cajones: [], duda: '' }] })
    expect(leerDiseno(r)).toEqual(r)
  })
})

describe('muebles de foto', () => {
  it.each(FOTOS)('%s', (nombre, clave, datos, diseno, puertas, cajones) => {
    const { r, base, form } = lee(clave, datos, diseno)
    expect(base.key, textos(r)).toBe('disenador'); expect(base.design!.origen!.key).toBe(clave)
    const l = revisa(base, nombre), m = (k: string) => (datos as FichaDato[]).find((x) => x.campo === k)!.valor * 10
    expect([l.puertas, l.cajones]).toEqual([puertas, cajones])
    // Las medidas son las que se dijeron, no las del modelo.
    expect([base.values.ancho, altosDe(base).total, base.values.fondo]).toEqual([m('ancho'), m('alto'), m('fondo')])
    expect(r.precioCents).toBe(precio(form)); expect(r.precioCents).toBeGreaterThan(0)
    // Cada botón de cada pregunta deja un mueble que se puede armar.
    for (const p of r.preguntas) for (const x of p.botones) { const y = aplicarCambios(form, x.cambios, b); expect(y.avisos.filter((a) => a.nivel === 'error')).toEqual([]); revisa(y.form.base!, `${nombre}: ${p.texto} ${x.texto}`) }
  })
  it('guarda las proporciones que se vieron', () => {
    const { base } = lee('credenza', FOTOS[14][2], FOTOS[14][3]), s = base.design!.root
    if (s.kind !== 'split') throw new Error('sin columnas')
    const [x, y, z] = L(base).splits[s.id]
    expect(x).toBeCloseTo(z, 1); expect(y / (x + y + z)).toBeCloseTo(0.5, 2)
    const altos = L(lee('buro', FOTOS[3][2], FOTOS[3][3]).base).boxes.filter((q) => q.ref?.part === 'cajon').map((q) => q.h)
    expect(altos[0]).toBeGreaterThan(altos[1]); expect(altos[1]).toBeGreaterThan(altos[2])
  })
  it('con patas: el alto dicho es el total y no lleva zoclo; si solo se ven, van en proporción y se avisa', () => {
    const { base } = lee('tv_piso', FOTOS[4][2], FOTOS[4][3])
    expect(altosDe(base)).toEqual({ total: 600, patas: 150, cuerpo: 450 }); expect(L(base).boxes.some((x) => x.role === 'zoclo')).toBe(false)
    const v = lee('tv_piso', MED(180, 60, 40), FOTOS[4][3])
    expect(altosDe(v.base)).toEqual({ total: 600, patas: 150, cuerpo: 450 }); expect(textos(v.r)).toMatch(/Patas: puse 15 cm/); revisa(v.base)
    const no = lee('tv_piso', [...MED(180, 60, 40), d('patas', 0)], FOTOS[4][3])
    expect(altosDe(no.base).patas).toBe(0); revisa(no.base)
  })
})

describe('lo que se dijo manda', () => {
  const cajonera = dis([col(100, e(100, 'cajones', 3))])
  it('un conteo dicho corrige al de la foto', () => {
    expect(L(lee('buro', [...MED(50, 70, 40), d('cajones', 4)], cajonera).base).cajones).toBe(4)
    const { r, base } = lee('comoda', [...MED(160, 100, 45), d('cajones', 8)], dis([col(50, e(100, 'cajones', 3)), col(50, e(100, 'cajones', 3))]))
    expect(L(base).cajones).toBe(8); expect(textos(r)).not.toMatch(/cajones/)
  })
  it('si no hay forma de cumplirlo, queda el mueble del catálogo con lo que se dijo', () => {
    const { r, base } = lee('comoda', [...MED(160, 100, 45), d('cajones', 7)], dis([col(50, e(100, 'cajones', 3)), col(50, e(100, 'cajones', 3))]))
    expect(base.key).toBe('comoda'); expect(r.precioCents).toBe(lee('comoda', [...MED(160, 100, 45), d('cajones', 7)], undefined).r.precioCents)
    expect(lee('comoda', [...MED(160, 100, 45), d('columnas', 3)], dis([col(50, e(100, 'cajones', 3)), col(50, e(100, 'cajones', 3))])).base.key).toBe('comoda')
  })
  it('lo contado en la foto que no cuadra se avisa', () => { expect(textos(lee('buro', [...MED(50, 70, 40), d('cajones', 2, 'visto')], cajonera).r)).toMatch(/conté 2 cajones y en el 3D quedaron 3/) })
  it('lo que no cabe no se inventa: con lo visto no, parejo sí; y si ni así, el del catálogo', () => {
    const chueco = lee('buro', MED(45, 60, 40), dis([col(100, e(8, 'cajones', 1), e(92, 'repisas', 1))]))
    expect(textos(chueco.r)).toMatch(/repartí los espacios parejos/); revisa(chueco.base)
    expect(lee('buro', MED(45, 40, 40), dis([col(100, e(100, 'cajones', 9))])).base.key).toBe('buro')
  })
  it('una mesa o un reparto vacío se quedan con su plantilla', () => {
    expect(lee('escritorio', MED(120, 75, 60), dis([col(100, e(100, 'cajones', 2))])).base.key).toBe('escritorio')
    expect(lee('buro', MED(45, 50, 40), dis([])).base.key).toBe('buro')
  })
  it('sin reparto todo sale como siempre', () => {
    for (const [, clave, datos] of FOTOS) { const { r, form } = lee(clave, datos, undefined); expect(form.base?.key).not.toBe('disenador'); expect(r.preguntas.some((p) => /adentro/.test(p.texto))).toBe(false) }
  })
})

describe('dudas y preguntas', () => {
  const tele = dis([col(30, e(100, 'puertas', 1, { adentro: 'no_se_ve', duda: 'No se ve si es puerta o cajón' })), col(70, e(100, 'repisas', 1))])
  it('la duda apunta a su pieza y se dice dónde está', () => {
    const { r, base } = lee('tv_piso', MED(150, 60, 40), tele), x = base.design!.revisa!
    expect(x.map((q) => q.que)).toEqual(['No se ve si es puerta o cajón', 'No se ve adentro: puse lo normal.'])
    expect(L(base).boxes.some((q) => q.ref?.node === x[0].id && q.ref.part === 'puerta')).toBe(true)
    expect(textos(r)).toMatch(/Columna 1: No se ve si es puerta o cajón/)
  })
  it('«No se ve adentro: ¿cuántas repisas?» las pone y quita la duda', () => {
    const { r, form } = lee('tv_piso', MED(150, 60, 40), tele), p = r.preguntas.find((q) => q.texto === 'No se ve adentro: ¿cuántas repisas?')!
    expect(p.botones.map((x) => x.texto)).toEqual(['Ninguna', '1', '2', '3'])
    const y = aplicarCambios(form, p.botones[2].cambios, b), hay = (x: BaseState) => L(x).boxes.filter((q) => q.role === 'repisa').length
    expect(hay(y.form.base!)).toBe(3); expect(y.antesDespues.join()).toMatch(/Repisas adentro: .* → 2/)
    expect(y.form.base!.design!.revisa!.map((q) => q.que)).toEqual(['No se ve si es puerta o cajón'])
    expect(hay(aplicarCambios(form, p.botones[0].cambios, b).form.base!)).toBe(1)
    // Si ya se dijo, no se pregunta.
    expect(lee('tv_piso', [...MED(150, 60, 40), d('repisas', 1)], tele).r.preguntas).toEqual([])
  })
  it('sin ancho se pregunta con botones, y al contestar las columnas guardan su proporción', () => {
    const { r, form, base } = lee('tv_piso', [d('alto', 60), d('fondo', 40)], tele, {}, ['ancho']), p = r.preguntas[0]
    expect(p.texto).toBe('¿Cuánto mide de ancho? Puse 1.50 m.'); expect(p.botones.map((x) => x.texto)).toEqual(['1.20 m', '1.50 m', '1.80 m'])
    expect(r.preguntas.filter((q) => /ancho/.test(q.texto))).toHaveLength(1)
    const y = aplicarCambios(form, p.botones[2].cambios, b).form.base!, parte = (x: BaseState) => { const s = L(x).splits[x.design!.root.id]; return s[0] / (s[0] + s[1]) }
    expect(y.values.ancho).toBe(1800); expect(parte(y)).toBeCloseTo(parte(base), 2); revisa(y)
    expect(y.design!.revisa!.some((q) => /ancho/.test(q.que))).toBe(false)
  })
})

describe('clósets: por metro', () => {
  const datos = MED(240, 240, 60), abierto = FOTOS[8][3], cerrado = dis([], { frente: { puertas: 4, corredizas: false } })
  it('el mismo clóset vale lo mismo por medidas que armado de la foto', () => {
    const v = lee('cot_closet', [...datos, d('puertas', 4), d('cajones', 4)], undefined), f = lee('cot_closet', [...datos, d('puertas', 4), d('cajones', 4)], cerrado)
    expect(v.form.med).toBeTruthy(); expect(f.base.key).toBe('disenador')
    // El de la foto lleva paredes ($7,000 el metro) y el de por medidas va empotrado ($6,250).
    expect(Math.abs(f.r.precioCents - (v.r.precioCents * 7000) / 6250) / v.r.precioCents).toBeLessThan(0.01)
  })
  it('con menos cajones baja y con más sube', () => {
    const p = (n: number) => lee('cot_closet', [...datos, d('puertas', 4), d('cajones', n)], cerrado).r.precioCents
    expect(p(2)).toBeLessThan(p(4)); expect(p(6)).toBeGreaterThan(p(4))
  })
  it('del que no se dijo si lleva puertas va completo y se ofrece abrirlo', () => {
    const { r, form, base } = lee('cot_closet', datos, abierto)
    expect(L(base).puertas).toBeGreaterThan(0); revisa(base)
    const p = r.preguntas.find((q) => /abierto/.test(q.texto))!, y = aplicarCambios(form, p.botones[0].cambios, b)
    expect(L(y.form.base!).puertas).toBe(0); expect(L(y.form.base!).cajones).toBe(4); revisa(y.form.base!); expect(precio(y.form)).toBeLessThan(r.precioCents)
  })
  it('pidió corredizas o abierto aunque la foto sea otra', () => {
    const c = lee('cot_closet', [...datos, d('corredizas', 1, 'dicho', 'sin_unidad'), d('puertas', 3)], abierto).base
    expect(L(c).boxes.filter((x) => x.corre != null)).toHaveLength(3); revisa(c)
    const a = lee('cot_closet', [...datos, d('puertas', 0)], cerrado).base
    expect(L(a).puertas).toBe(0); expect(L(a).boxes.some((x) => x.role === 'tubo')).toBe(true); revisa(a)
  })
  it('sin reparto que sirva va con lo normal adentro', () => {
    for (const k of ['cot_closet', 'ropero', 'closet_corredizo', 'closet']) { const { base } = lee(k, k === 'closet' ? [d('torres', 3)] : MED(180, 220, 60), dis([])); expect(base.key, k).toBe('disenador'); expect(L(base).puertas, k).toBeGreaterThan(0); revisa(base, k) }
  })
  it('dos iguales cuestan el doble', () => {
    const uno = lee('cot_closet', datos, cerrado), dos = lee('cot_closet', datos, cerrado, { cantidad: 2 })
    expect(buildBase(dos.base, cfg).pieces.reduce((a, p) => a + p.q, 0)).toBe(2 * buildBase(uno.base, cfg).pieces.reduce((a, p) => a + p.q, 0))
    expect(dos.r.precioCents).toBeGreaterThan(uno.r.precioCents * 1.8)
  })
})

describe('el servidor', () => {
  beforeEach(() => { ia.respuestas = []; ia.pedidos = [] })
  const salida = (muebles: object[]) => ({ clase: 'mueble', muebles, tablas: [], falta: [], supuestos: [], explicacion: 'Un mueble.', confianza: 'alta', cliente: { nombre: '', telefono: '', cuando: '', fecha: '', direccion: '', resumen: '' } })
  const pide = async (x: object) => { const { analyze } = await import('../../api/furniture'); const r = await analyze({ catalog: await listaParaFotos(b, []), ficha: 1, ...x } as never); return (await r.json()) as FurnitureGuess }
  const [, clave, datos, diseno] = FOTOS[6]
  it('una app vieja no lo pide y no lo recibe, aunque el modelo lo mande', async () => {
    ia.respuestas = [salida([mueble(clave, datos, diseno)]), salida([mueble(clave, datos, diseno)])]
    const g = await pide({ image: 'AAAA' }), p = ia.pedidos[0] as Pedido
    expect(p.system).not.toContain('"diseno"'); expect(p.max_tokens).toBe(6000)
    expect(Object.keys(p.output_config.format.schema.properties.muebles.items.properties)).toEqual(['clave', 'cantidad', 'datos', 'color', 'material', 'detalles'])
    expect(JSON.stringify(g)).not.toContain('diseno')
    // Lo nuevo solo se agrega al final: lo demás del pedido es idéntico.
    await pide({ image: 'AAAA', diseno: 1 })
    const q = ia.pedidos[1] as Pedido
    expect(q.system.startsWith(p.system)).toBe(true); expect(q.system).toContain('"diseno"'); expect({ ...q, system: '', max_tokens: 0, output_config: 0 }).toEqual({ ...p, system: '', max_tokens: 0, output_config: 0 })
  })
  it('de la foto, el texto o el dictado al 3D del Cotizador', async () => {
    for (const x of [{ image: 'AAAA' }, { text: 'librero de 90 por 2 metros con puertas abajo' }]) {
      ia.respuestas = [salida([mueble(clave, datos, diseno)])]
      const en = (await fotoAEntrada(await pide({ ...x, diseno: 1 }), b, [], 'foto'))!, it = en.items[0]
      if (it.kind !== 'form') throw new Error('sin mueble')
      expect(it.form.base!.key).toBe('disenador'); expect(it.label).toMatch(/librero/i); expect(en.precioVistoCents).toBe(precio(it.form)); revisa(it.form.base!)
      expect(en.preguntas!.some((p) => /No se ve adentro/.test(p.texto))).toBe(true)
    }
  })
  it('un reparto mal formado no tira la respuesta', async () => {
    for (const malo of ['x', [], { partes: 'x' }, { partes: Array(3000).fill({ mide: 1 }) }]) {
      ia.respuestas = [salida([mueble(clave, datos, malo)])]
      const it = (await fotoAEntrada(await pide({ image: 'AAAA', diseno: 1 }), b, [], 'foto'))!.items[0]
      expect(it.kind === 'form' && it.form.base!.key).toBe('librero')
    }
  })
  it('el esquema es cerrado y sin palabras que la API no acepta', async () => {
    ia.respuestas = [salida([mueble(clave, datos, diseno)])]
    await pide({ image: 'AAAA', diseno: 1 })
    let opcionales = 0
    const ve = (x: unknown): void => { if (!x || typeof x !== 'object') return; const o = x as Record<string, unknown>; if (o.type === 'object') { expect(o.additionalProperties).toBe(false); opcionales += Object.keys(o.properties as object).length - (o.required as string[]).length } for (const k of ['nullable', 'minimum', 'maximum', 'maxItems', 'maxLength']) expect(Array.isArray(x) || !(k in o)).toBe(true); Object.values(o).forEach(ve) }
    ve((ia.pedidos[0] as Pedido).output_config.format.schema)
    expect(opcionales).toBeLessThanOrEqual(24)
    expect(photoCatalog(b).some((c) => c.key === 'disenador')).toBe(false)
  })
})
